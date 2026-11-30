import { and, asc, desc, eq, gte, inArray, lte, ne, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import {
  absences,
  busyEvenings,
  comments,
  dishes,
  meals,
  members,
  votes,
  weekNotes,
  weeks,
  type Dish,
  type Meal,
  type Member,
  type Week,
} from '@/db/schema';
import type { Ai } from '@/ai';
import { fitsSlot, type CatalogDish } from '@/domain/planner';
import { buildSlots, slotKindFor, type PlannedSlot } from '@/domain/slots';
import { remainingToReview } from '@/domain/progress';
import { countsForDish, votableAfterLock } from '@/domain/votes';
import { normalizeForMatch } from '@/domain/text';
import { addDays, occurrenceInWeek, utcToBrusselsDate, weekdayOf } from '@/domain/time';
import type { Slot } from '@/domain/types';
import { addDishesByName, loadCatalog } from './catalogue';
import { getSettings } from './settings';
import { addNote, consumePendingNotes, loadGuidance } from './guidance';
import { recordActivity } from './activity';

export class WeekLockedError extends Error {
  constructor() {
    super('Le menu est déjà validé');
  }
}

export const NOBODY_HOME = 'Personne à la maison';
const SLOT_ORDER: Record<Slot, number> = { lunch: 0, dinner: 1 };

function seedFrom(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

async function weekRangeFacts(db: Db, weekStart: string) {
  const end = addDays(weekStart, 6);
  const [settings, memberRows, absenceRows, busyRows] = await Promise.all([
    getSettings(db),
    db.select().from(members).orderBy(asc(members.createdAt)),
    db.select().from(absences).where(and(gte(absences.date, weekStart), lte(absences.date, end))),
    db.select().from(busyEvenings).where(and(gte(busyEvenings.date, weekStart), lte(busyEvenings.date, end))),
  ]);
  const slots = buildSlots({
    weekStart,
    settings,
    memberIds: memberRows.map((m) => m.id),
    absences: absenceRows.map((a) => ({ memberId: a.memberId, date: a.date, slot: a.slot })),
    busyDates: busyRows.map((b) => b.date),
  });
  return { settings, memberRows, absenceRows, slots };
}

// ---------------------------------------------------------------------------
// Draft

export async function createDraft(db: Db, ai: Ai, weekStart: string, now: Date): Promise<Week> {
  const [existing] = await db.select().from(weeks).where(eq(weeks.startDate, weekStart));
  if (existing) {
    // A week left without meals (failed insert) gets planned again instead of staying broken.
    const [anyMeal] = await db.select({ id: meals.id }).from(meals).where(eq(meals.weekId, existing.id)).limit(1);
    if (anyMeal) return existing;
  }

  const { settings, slots } = await weekRangeFacts(db, weekStart);
  const catalog = await loadCatalog(db, { forDate: weekStart });
  const guidance = await loadGuidance(db, existing?.id ?? null);
  const { plan } = await ai.planWeek({ slots, catalog, settings, seed: seedFrom(weekStart), guidance });

  let deadlineAt = occurrenceInWeek(weekStart, settings.deadlineAt.day, settings.deadlineAt.time, 'before');
  if (deadlineAt <= now) deadlineAt = new Date(now.getTime() + 24 * 3600 * 1000);

  let week: Week | undefined = existing;
  if (!week) {
    [week] = await db
      .insert(weeks)
      .values({ startDate: weekStart, status: settings.bossPreview ? 'preview' : 'open', deadlineAt })
      .onConflictDoNothing()
      .returning();
  }
  if (!week) {
    // Another tick created it concurrently.
    const [other] = await db.select().from(weeks).where(eq(weeks.startDate, weekStart));
    return other;
  }

  const kindOf = new Map(slots.map((s) => [`${s.date}|${s.slot}`, s.kind]));
  if (plan.length > 0) {
    await db
      .insert(meals)
      .values(
        plan.map((p) => ({
          weekId: week.id,
          date: p.date,
          slot: p.slot,
          kind: kindOf.get(`${p.date}|${p.slot}`) ?? 'normal',
          dishId: p.dishId,
          emptyReason: p.dishId ? null : (p.emptyReason ?? null),
        })),
      )
      .onConflictDoNothing();
  }
  await consumePendingNotes(db, week.id);
  return week;
}

/** Preview -> open. A deadline already passed moves to 24h from now so the family can react. Returns whether it changed. */
/** "Refaire le menu": drops the meals (and their reactions) of a week not yet locked and plans it again. */
export async function regenerateWeek(
  db: Db,
  ai: Ai,
  weekId: string,
  now: Date,
  extra?: { text?: string; authorId: string },
): Promise<Week> {
  const [w] = await db.select().from(weeks).where(eq(weeks.id, weekId));
  if (!w) throw new Error('Semaine introuvable');
  if (w.status === 'locked') throw new WeekLockedError();
  if (extra?.text?.trim()) {
    const note = await addNote(db, extra.authorId, extra.text);
    await db.update(weekNotes).set({ weekId }).where(eq(weekNotes.id, note.id));
  }
  await db.delete(meals).where(eq(meals.weekId, weekId));
  const week = await createDraft(db, ai, w.startDate, now);
  if (extra?.authorId) {
    await recordActivity(db, { actorId: extra.authorId, kind: 'menu_redone', weekId, payload: { preview: w.status === 'preview' } });
  }
  return week;
}

export async function releaseWeek(db: Db, weekId: string, now: Date = new Date()): Promise<boolean> {
  const [w] = await db.select().from(weeks).where(eq(weeks.id, weekId));
  if (!w || w.status !== 'preview') return false;
  const deadlineAt = w.deadlineAt <= now ? new Date(now.getTime() + 24 * 3600 * 1000) : w.deadlineAt;
  const rows = await db
    .update(weeks)
    .set({ status: 'open', deadlineAt })
    .where(and(eq(weeks.id, weekId), eq(weeks.status, 'preview')))
    .returning();
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Reactions

async function weekOfMeal(db: Db, mealId: string): Promise<{ meal: Meal; week: Week }> {
  const [row] = await db.select().from(meals).innerJoin(weeks, eq(meals.weekId, weeks.id)).where(eq(meals.id, mealId));
  if (!row) throw new Error('Repas introuvable');
  return { meal: row.meals, week: row.weeks };
}

/** Reactions are closed once the week is locked or its deadline has passed. */
async function assertNotLocked(db: Db, mealId: string, now: Date): Promise<Week> {
  const { week } = await weekOfMeal(db, mealId);
  if (week.status === 'locked' || now >= week.deadlineAt) throw new WeekLockedError();
  return week;
}

export async function vote(
  db: Db,
  mealId: string,
  memberId: string,
  value: 'up' | 'down' | null,
  now: Date = new Date(),
): Promise<void> {
  // A meal a parent changed after the lock still takes 👍/👎, for information only.
  const { meal, week } = await weekOfMeal(db, mealId);
  const closed = week.status === 'locked' || now >= week.deadlineAt;
  if (closed && !votableAfterLock(meal, week)) throw new WeekLockedError();
  if (value === null) {
    await db.delete(votes).where(and(eq(votes.mealId, mealId), eq(votes.memberId, memberId)));
  } else {
    const updatedAt = new Date();
    await db
      .insert(votes)
      .values({ mealId, memberId, value, updatedAt })
      .onConflictDoUpdate({ target: [votes.mealId, votes.memberId], set: { value, updatedAt } });
  }
  await recordActivity(db, { actorId: memberId, kind: 'vote', weekId: week.id, mealId, payload: { value }, at: now });
}

export async function addComment(
  db: Db,
  mealId: string,
  memberId: string,
  kind: 'comment' | 'suggestion',
  text: string,
  now: Date = new Date(),
): Promise<void> {
  const week = await assertNotLocked(db, mealId, now);
  const clean = text.trim().slice(0, 500);
  if (!clean) return;
  await db.insert(comments).values({ mealId, memberId, kind, text: clean });
  await recordActivity(db, { actorId: memberId, kind, weekId: week.id, mealId, payload: { text: clean }, at: now });
}

/** Declares an absence; returns the ids of planned meals it affects (to refresh their alternatives). */
export async function declareAbsence(
  db: Db,
  memberId: string,
  date: string,
  slot: Slot | null,
  note?: string,
): Promise<string[]> {
  await db
    .insert(absences)
    .values({ memberId, date, slot, note: note?.trim() || null })
    .onConflictDoUpdate({ target: [absences.memberId, absences.date, absences.slot], set: { note: note?.trim() || null } });
  await recordActivity(db, { actorId: memberId, kind: 'absence', payload: { date, slot, absent: true } });
  return affectedMealIds(db, date, slot);
}

export async function removeAbsence(db: Db, memberId: string, date: string, slot: Slot | null): Promise<string[]> {
  const cond = slot === null ? and(eq(absences.memberId, memberId), eq(absences.date, date))
    : and(eq(absences.memberId, memberId), eq(absences.date, date), eq(absences.slot, slot));
  const removed = await db.delete(absences).where(cond).returning();
  if (removed.length > 0) await recordActivity(db, { actorId: memberId, kind: 'absence', payload: { date, slot, absent: false } });
  return affectedMealIds(db, date, slot);
}

async function affectedMealIds(db: Db, date: string, slot: Slot | null): Promise<string[]> {
  const rows = await db
    .select({ id: meals.id })
    .from(meals)
    .where(slot === null ? eq(meals.date, date) : and(eq(meals.date, date), eq(meals.slot, slot)));
  return rows.map((r) => r.id);
}

/** Re-derives the kind of that date's dinner in weeks not yet locked; returns the meals changed. */
async function applyBusy(db: Db, date: string, busy: boolean): Promise<string[]> {
  const rows = await db
    .select({ id: meals.id })
    .from(meals)
    .innerJoin(weeks, eq(meals.weekId, weeks.id))
    .where(and(eq(meals.date, date), eq(meals.slot, 'dinner'), inArray(weeks.status, ['preview', 'open'])));
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await db.update(meals).set({ kind: slotKindFor(weekdayOf(date), 'dinner', busy) }).where(inArray(meals.id, ids));
  }
  return ids;
}

export async function setBusyEvening(db: Db, date: string, note: string | null, by: string): Promise<string[]> {
  await db
    .insert(busyEvenings)
    .values({ date, note: note?.trim() || null, createdBy: by })
    .onConflictDoUpdate({ target: busyEvenings.date, set: { note: note?.trim() || null } });
  return applyBusy(db, date, true);
}

export async function clearBusyEvening(db: Db, date: string): Promise<string[]> {
  await db.delete(busyEvenings).where(eq(busyEvenings.date, date));
  return applyBusy(db, date, false);
}

// ---------------------------------------------------------------------------
// Alternatives (prepared by the app so the boss only has to choose)

function matchSuggestion(text: string, catalog: CatalogDish[]): CatalogDish | undefined {
  const wanted = normalizeForMatch(text);
  if (!wanted) return undefined;
  return (
    catalog.find((c) => normalizeForMatch(c.name) === wanted) ??
    catalog.find((c) => normalizeForMatch(c.name).includes(wanted) || wanted.includes(normalizeForMatch(c.name)))
  );
}

async function reasonsFor(db: Db, meal: Meal, slot: PlannedSlot | undefined, memberRows: Member[]): Promise<string[]> {
  const name = (id: string) => memberRows.find((m) => m.id === id)?.name ?? 'Quelqu’un';
  const [voteRows, commentRows] = await Promise.all([
    db.select().from(votes).where(eq(votes.mealId, meal.id)),
    db.select().from(comments).where(eq(comments.mealId, meal.id)).orderBy(asc(comments.createdAt)),
  ]);
  const reasons = voteRows.filter((v) => v.value === 'down').map((v) => `${name(v.memberId)} n’aime pas ce plat`);
  for (const c of commentRows) {
    reasons.push(c.kind === 'suggestion' ? `Suggestion de ${name(c.memberId)} : ${c.text}` : `${name(c.memberId)} : ${c.text}`);
  }
  if (slot) {
    for (const m of memberRows) if (!slot.presentMemberIds.includes(m.id)) reasons.push(`${m.name} ne sera pas là`);
  }
  return reasons;
}

export async function refreshAlternative(
  db: Db,
  ai: Ai,
  mealId: string,
  opts: { suggestion?: { text: string; memberId: string } } = {},
): Promise<void> {
  const { meal, week } = await weekOfMeal(db, mealId);
  const { settings, memberRows, slots } = await weekRangeFacts(db, week.startDate);
  const target = slots.find((s) => s.date === meal.date && s.slot === meal.slot);
  const locked = week.status === 'locked';

  if (!target) {
    if (locked) {
      await db
        .update(meals)
        .set({ alternativeDishId: null, alternativeReason: `${NOBODY_HOME} : retirer ce repas ?` })
        .where(eq(meals.id, mealId));
    } else {
      await db
        .update(meals)
        .set({ dishId: null, emptyReason: NOBODY_HOME, alternativeDishId: null, alternativeReason: null, changedAt: new Date() })
        .where(eq(meals.id, mealId));
    }
    return;
  }

  // A meal emptied because nobody was home gets a dish back once someone is.
  if (!meal.dishId && meal.emptyReason === NOBODY_HOME && !locked) {
    await db.update(meals).set({ emptyReason: null }).where(eq(meals.id, mealId));
  }

  const weekMeals = await db.select().from(meals).where(eq(meals.weekId, week.id));
  const usedElsewhere = weekMeals
    .filter((m) => m.id !== mealId)
    .flatMap((m) => [m.dishId, m.alternativeDishId])
    .filter((x): x is string => !!x);
  const exclude = [...usedElsewhere, ...(meal.dishId ? [meal.dishId] : [])];
  const catalog = await loadCatalog(db, { forDate: week.startDate });
  const memberName = (id: string) => memberRows.find((m) => m.id === id)?.name ?? 'Quelqu’un';

  let alternativeDishId: string | null = null;
  let alternativeReason: string | null = null;

  if (opts.suggestion) {
    const who = memberName(opts.suggestion.memberId);
    let match = matchSuggestion(opts.suggestion.text, catalog);
    if (!match) {
      const created = await addDishesByName(db, ai, [opts.suggestion.text], {
        status: 'discovery',
        createdBy: opts.suggestion.memberId,
      });
      const fresh = await loadCatalog(db, { forDate: week.startDate });
      match = fresh.find((c) => c.id === created.added[0]?.id);
      if (match) catalog.push(match);
    }
    if (match && !exclude.includes(match.id) && fitsSlot(match, target)) {
      alternativeDishId = match.id;
      alternativeReason = `Suggestion de ${who}`;
    }
  }

  if (!alternativeDishId) {
    const reasons = await reasonsFor(db, meal, target, memberRows);
    const r = await ai.suggestAlternative({
      slots,
      catalog,
      settings,
      guidance: await loadGuidance(db, week.id),
      seed: seedFrom(`${mealId}|${reasons.length}`),
      date: meal.date,
      slot: meal.slot,
      excludeDishIds: exclude,
      reasons,
    });
    alternativeDishId = r.dishId;
    alternativeReason = r.reason;
  }

  // Empty meal (not locked): fill it directly rather than proposing.
  if (!meal.dishId && !locked && alternativeDishId) {
    await db
      .update(meals)
      .set({ dishId: alternativeDishId, emptyReason: null, alternativeDishId: null, alternativeReason: null, changedAt: new Date() })
      .where(eq(meals.id, mealId));
    return;
  }

  await db.update(meals).set({ alternativeDishId, alternativeReason }).where(eq(meals.id, mealId));
}

/** "Une idée de l'IA" in the edit sheet: one fitting dish not already in the week. Saves nothing. */
export async function proposeAlternative(db: Db, ai: Ai, mealId: string): Promise<{ dishId: string; reason: string } | null> {
  const { meal, week } = await weekOfMeal(db, mealId);
  const { settings, memberRows, slots } = await weekRangeFacts(db, week.startDate);
  const target = slots.find((s) => s.date === meal.date && s.slot === meal.slot);
  if (!target) return null;
  const weekMeals = await db.select().from(meals).where(eq(meals.weekId, week.id));
  const exclude = weekMeals.flatMap((m) => [m.dishId, m.alternativeDishId]).filter((x): x is string => !!x);
  const r = await ai.suggestAlternative({
    slots,
    catalog: await loadCatalog(db, { forDate: week.startDate }),
    settings,
    guidance: await loadGuidance(db, week.id),
    seed: seedFrom(`${mealId}|idea|${Date.now()}`),
    date: meal.date,
    slot: meal.slot,
    excludeDishIds: exclude,
    reasons: await reasonsFor(db, meal, target, memberRows),
  });
  return r.dishId ? { dishId: r.dishId, reason: r.reason } : null;
}

// ---------------------------------------------------------------------------
// Boss decisions

export async function acceptAlternative(db: Db, mealId: string, actorId?: string): Promise<void> {
  const { meal, week } = await weekOfMeal(db, mealId);
  if (!meal.alternativeDishId && !meal.alternativeReason?.startsWith(NOBODY_HOME)) return;
  if (actorId) {
    await recordActivity(db, {
      actorId,
      kind: 'dish_changed',
      weekId: week.id,
      mealId,
      payload: {
        date: meal.date,
        slot: meal.slot,
        fromDishId: meal.dishId,
        toDishId: meal.alternativeDishId,
        preview: week.status === 'preview',
      },
    });
  }
  await db
    .update(meals)
    .set({
      dishId: meal.alternativeDishId,
      emptyReason: meal.alternativeDishId ? null : NOBODY_HOME,
      alternativeDishId: null,
      alternativeReason: null,
      changedAt: new Date(),
    })
    .where(eq(meals.id, mealId));
}

export async function dismissAlternative(db: Db, mealId: string): Promise<void> {
  await db.update(meals).set({ alternativeDishId: null, alternativeReason: null }).where(eq(meals.id, mealId));
}

/** What "Annuler" needs to put a meal back exactly as it was. */
export interface MealSnapshot {
  dishId: string | null;
  emptyReason: string | null;
  alternativeDishId: string | null;
  alternativeReason: string | null;
  changedAt: string | null;
}

const snapshotOf = (m: Meal): MealSnapshot => ({
  dishId: m.dishId,
  emptyReason: m.emptyReason,
  alternativeDishId: m.alternativeDishId,
  alternativeReason: m.alternativeReason,
  changedAt: m.changedAt ? m.changedAt.toISOString() : null,
});

async function recordDishChange(db: Db, actorId: string, meal: Meal, week: Week, toDishId: string | null) {
  if (meal.dishId === toDishId) return;
  await recordActivity(db, {
    actorId,
    kind: 'dish_changed',
    weekId: week.id,
    mealId: meal.id,
    payload: { date: meal.date, slot: meal.slot, fromDishId: meal.dishId, toDishId, preview: week.status === 'preview' },
  });
}

/** A parent puts a dish (or no meal) on a meal by hand. Returns what it replaced, for "Annuler". */
export async function setMealDish(
  db: Db,
  mealId: string,
  dishId: string | null,
  actorId?: string,
): Promise<{ previousDishId: string | null; snapshot: MealSnapshot }> {
  const { meal, week } = await weekOfMeal(db, mealId);
  await db
    .update(meals)
    .set({
      dishId,
      emptyReason: dishId ? null : 'Pas de repas prévu',
      alternativeDishId: null,
      alternativeReason: null,
      changedAt: new Date(),
    })
    .where(eq(meals.id, mealId));
  if (actorId) await recordDishChange(db, actorId, meal, week, dishId);
  return { previousDishId: meal.dishId, snapshot: snapshotOf(meal) };
}

/** "Annuler": puts a meal back exactly as it was before a parent's change (no "Modifié" badge, proposal kept). */
export async function restoreMeal(db: Db, mealId: string, snapshot: MealSnapshot, actorId?: string): Promise<void> {
  const { meal, week } = await weekOfMeal(db, mealId);
  await db
    .update(meals)
    .set({
      dishId: snapshot.dishId,
      emptyReason: snapshot.emptyReason,
      alternativeDishId: snapshot.alternativeDishId,
      alternativeReason: snapshot.alternativeReason,
      changedAt: snapshot.changedAt ? new Date(snapshot.changedAt) : null,
    })
    .where(eq(meals.id, mealId));
  if (actorId) await recordDishChange(db, actorId, meal, week, snapshot.dishId);
}

export async function lockWeek(db: Db, weekId: string, bossId: string | null): Promise<boolean> {
  const rows = await db
    .update(weeks)
    .set({ status: 'locked', lockedAt: new Date(), lockedBy: bossId })
    .where(and(eq(weeks.id, weekId), ne(weeks.status, 'locked')))
    .returning();
  if (rows.length === 0) return false;
  // Proposals nobody decided on before the lock are dropped: the planned dishes stay.
  await db.update(meals).set({ alternativeDishId: null, alternativeReason: null }).where(eq(meals.weekId, weekId));
  return true;
}

/** At the deadline without a boss decision: take alternatives only where the original got more 👎 than 👍. */
export async function autoLock(db: Db, weekId: string): Promise<boolean> {
  const weekMeals = await db.select().from(meals).where(eq(meals.weekId, weekId));
  const voteRows = weekMeals.length
    ? await db.select().from(votes).where(inArray(votes.mealId, weekMeals.map((m) => m.id)))
    : [];
  for (const m of weekMeals) {
    if (!m.alternativeDishId) continue;
    const mine = voteRows.filter((v) => v.mealId === m.id && countsForDish(v, m.changedAt));
    const down = mine.filter((v) => v.value === 'down').length;
    const up = mine.filter((v) => v.value === 'up').length;
    if (down > up) await acceptAlternative(db, m.id);
  }
  return lockWeek(db, weekId, null);
}

// ---------------------------------------------------------------------------
// Views

export interface WeekMealView {
  meal: Meal;
  dish: Dish | null;
  alternative: Dish | null;
  votes: { memberId: string; value: 'up' | 'down' }[];
  /** beforeChange: written about the dish that was there before a parent changed it. */
  comments: { id: string; memberId: string; kind: 'comment' | 'suggestion'; text: string; createdAt: Date; beforeChange: boolean }[];
  presentMemberIds: string[];
  absent: { memberId: string; note: string | null }[];
  changedSinceViewerVoted: boolean;
  /** Changed after the lock: 👍/👎 open again, for information only. */
  votableAfterLock: boolean;
}

export interface WeekView {
  week: Week;
  meals: WeekMealView[];
  members: Member[];
}

async function dishesById(db: Db, ids: (string | null)[]): Promise<Map<string, Dish>> {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))];
  if (wanted.length === 0) return new Map();
  const rows = await db.select().from(dishes).where(inArray(dishes.id, wanted));
  return new Map(rows.map((d) => [d.id, d]));
}

function presence(memberRows: Member[], absenceRows: (typeof absences.$inferSelect)[], date: string, slot: Slot) {
  const absentRows = absenceRows.filter((a) => a.date === date && (a.slot === null || a.slot === slot));
  const absentIds = new Set(absentRows.map((a) => a.memberId));
  return {
    present: memberRows.filter((m) => !absentIds.has(m.id)),
    absent: memberRows
      .filter((m) => absentIds.has(m.id))
      .map((m) => ({ member: m, note: absentRows.find((a) => a.memberId === m.id)?.note ?? null })),
  };
}

export async function getWeekView(db: Db, weekId: string, viewerId: string): Promise<WeekView> {
  const [week] = await db.select().from(weeks).where(eq(weeks.id, weekId));
  if (!week) throw new Error('Semaine introuvable');
  const weekMeals = (await db.select().from(meals).where(eq(meals.weekId, weekId))).sort(
    (a, b) => a.date.localeCompare(b.date) || SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot],
  );
  const mealIds = weekMeals.map((m) => m.id);
  const [memberRows, voteRows, commentRows, absenceRows, dishMap] = await Promise.all([
    db.select().from(members).orderBy(asc(members.createdAt)),
    mealIds.length ? db.select().from(votes).where(inArray(votes.mealId, mealIds)) : Promise.resolve([]),
    mealIds.length
      ? db.select().from(comments).where(inArray(comments.mealId, mealIds)).orderBy(asc(comments.createdAt))
      : Promise.resolve([]),
    db.select().from(absences).where(and(gte(absences.date, week.startDate), lte(absences.date, addDays(week.startDate, 6)))),
    dishesById(db, weekMeals.flatMap((m) => [m.dishId, m.alternativeDishId])),
  ]);

  return {
    week,
    members: memberRows,
    meals: weekMeals.map((meal) => {
      const mealVotes = voteRows.filter((v) => v.mealId === meal.id);
      const mine = mealVotes.find((v) => v.memberId === viewerId);
      const changedAt = meal.changedAt;
      const p = presence(memberRows, absenceRows, meal.date, meal.slot);
      return {
        meal,
        dish: meal.dishId ? (dishMap.get(meal.dishId) ?? null) : null,
        alternative: meal.alternativeDishId ? (dishMap.get(meal.alternativeDishId) ?? null) : null,
        votes: mealVotes.filter((v) => countsForDish(v, changedAt)).map((v) => ({ memberId: v.memberId, value: v.value })),
        comments: commentRows
          .filter((c) => c.mealId === meal.id)
          .map((c) => ({
            id: c.id,
            memberId: c.memberId,
            kind: c.kind,
            text: c.text,
            createdAt: c.createdAt,
            beforeChange: !!changedAt && c.createdAt < changedAt,
          })),
        presentMemberIds: p.present.map((m) => m.id),
        absent: p.absent.map((a) => ({ memberId: a.member.id, note: a.note })),
        changedSinceViewerVoted: !!(mine && meal.changedAt && meal.changedAt > mine.updatedAt),
        votableAfterLock: votableAfterLock(meal, week),
      };
    }),
  };
}

/** Meals left to review per member, for a week (votes + absences). */
export async function remainingForMembers(db: Db, weekId: string, memberIds: string[]): Promise<Map<string, number>> {
  const [week] = await db.select().from(weeks).where(eq(weeks.id, weekId));
  const weekMeals = await db.select().from(meals).where(eq(meals.weekId, weekId));
  const mealIds = weekMeals.map((m) => m.id);
  const [voteRows, absenceRows, memberRows] = await Promise.all([
    mealIds.length ? db.select().from(votes).where(inArray(votes.mealId, mealIds)) : Promise.resolve([]),
    week
      ? db.select().from(absences).where(and(gte(absences.date, week.startDate), lte(absences.date, addDays(week.startDate, 6))))
      : Promise.resolve([]),
    db.select().from(members),
  ]);
  const facts = weekMeals.map((m) => ({
    hasDish: !!m.dishId,
    voterIds: voteRows.filter((v) => v.mealId === m.id && countsForDish(v, m.changedAt)).map((v) => v.memberId),
    absentIds: presence(memberRows, absenceRows, m.date, m.slot).absent.map((a) => a.member.id),
  }));
  return new Map(memberIds.map((id) => [id, remainingToReview(facts, id)]));
}

export interface TodayMeal {
  mealId: string;
  slot: Slot;
  kind: Meal['kind'];
  dish: Dish | null;
  emptyReason: string | null;
  present: Member[];
  absent: { member: Member; note: string | null }[];
}

export interface TodayView {
  date: string;
  meals: TodayMeal[];
  weekLocked: boolean;
  tomorrow: { slot: Slot; dish: Dish | null } | null;
  votingWeek: { weekId: string; status: 'preview' | 'open'; deadlineAt: Date; remaining: number } | null;
}

export async function getToday(db: Db, now: Date, viewer: Member): Promise<TodayView> {
  const date = utcToBrusselsDate(now);
  const tomorrowDate = addDays(date, 1);
  const visible = viewer.role === 'boss' ? ['preview', 'open', 'locked'] : ['open', 'locked'];

  const rows = await db
    .select()
    .from(meals)
    .innerJoin(weeks, eq(meals.weekId, weeks.id))
    .where(and(or(eq(meals.date, date), eq(meals.date, tomorrowDate)), inArray(weeks.status, visible as Week['status'][])));
  const [memberRows, absenceRows, dishMap] = await Promise.all([
    db.select().from(members).orderBy(asc(members.createdAt)),
    db.select().from(absences).where(eq(absences.date, date)),
    dishesById(db, rows.map((r) => r.meals.dishId)),
  ]);

  const todays = rows
    .filter((r) => r.meals.date === date)
    .sort((a, b) => SLOT_ORDER[a.meals.slot] - SLOT_ORDER[b.meals.slot]);
  const tomorrowRow = rows
    .filter((r) => r.meals.date === tomorrowDate)
    .sort((a, b) => SLOT_ORDER[a.meals.slot] - SLOT_ORDER[b.meals.slot])[0];

  const [upcoming] = await db
    .select()
    .from(weeks)
    .where(and(gte(weeks.startDate, addDays(date, 1)), inArray(weeks.status, viewer.role === 'boss' ? ['preview', 'open'] : ['open'])))
    .orderBy(asc(weeks.startDate))
    .limit(1);

  let votingWeek: TodayView['votingWeek'] = null;
  if (upcoming) {
    const remaining = await remainingForMembers(db, upcoming.id, [viewer.id]);
    votingWeek = {
      weekId: upcoming.id,
      status: upcoming.status as 'preview' | 'open',
      deadlineAt: upcoming.deadlineAt,
      remaining: remaining.get(viewer.id) ?? 0,
    };
  }

  return {
    date,
    weekLocked: todays.every((r) => r.weeks.status === 'locked'),
    meals: todays.map((r) => {
      const p = presence(memberRows, absenceRows, date, r.meals.slot);
      return {
        mealId: r.meals.id,
        slot: r.meals.slot,
        kind: r.meals.kind,
        dish: r.meals.dishId ? (dishMap.get(r.meals.dishId) ?? null) : null,
        emptyReason: r.meals.emptyReason,
        present: p.present,
        absent: p.absent,
      };
    }),
    tomorrow: tomorrowRow
      ? { slot: tomorrowRow.meals.slot, dish: tomorrowRow.meals.dishId ? (dishMap.get(tomorrowRow.meals.dishId) ?? null) : null }
      : null,
    votingWeek,
  };
}

/** The week to show: the one being voted on, else the upcoming locked one, else the current one. */
export async function getActiveWeekId(db: Db, now: Date, viewer: Member): Promise<string | null> {
  const today = utcToBrusselsDate(now);
  const voting: Week['status'][] = viewer.role === 'boss' ? ['preview', 'open'] : ['open'];
  const [active] = await db
    .select()
    .from(weeks)
    .where(and(inArray(weeks.status, voting), gte(weeks.startDate, addDays(today, -6))))
    .orderBy(desc(weeks.startDate))
    .limit(1);
  if (active) return active.id;
  const [upcoming] = await db
    .select()
    .from(weeks)
    .where(and(eq(weeks.status, 'locked'), gte(weeks.startDate, addDays(today, 1))))
    .orderBy(asc(weeks.startDate))
    .limit(1);
  if (upcoming) return upcoming.id;
  const [current] = await db
    .select()
    .from(weeks)
    .where(and(lte(weeks.startDate, today), gte(weeks.startDate, addDays(today, -6)), ne(weeks.status, 'preview')))
    .limit(1);
  return current?.id ?? null;
}

/** The week we're in and the following one, when the viewer may see them, plus which to show first. */
export async function getWeekTabs(
  db: Db,
  now: Date,
  viewer: Member,
): Promise<{ current: string | null; next: string | null; defaultId: string | null }> {
  const today = utcToBrusselsDate(now);
  const visible: Week['status'][] = viewer.role === 'boss' ? ['preview', 'open', 'locked'] : ['open', 'locked'];
  const rows = await db
    .select()
    .from(weeks)
    .where(and(inArray(weeks.status, visible), gte(weeks.startDate, addDays(today, -6)), lte(weeks.startDate, addDays(today, 7))));
  const current = rows.find((w) => w.startDate <= today) ?? null;
  const next = rows.find((w) => w.startDate > today) ?? null;
  const defaultId = await getActiveWeekId(db, now, viewer);
  return { current: current?.id ?? null, next: next?.id ?? null, defaultId: defaultId ?? current?.id ?? next?.id ?? null };
}

/** Meals waiting for a boss decision (a proposed alternative), from today on, in any week. */
export async function getPendingDecisions(db: Db, now: Date): Promise<{ mealId: string; weekId: string }[]> {
  const today = utcToBrusselsDate(now);
  const rows = await db.select().from(meals).where(gte(meals.date, today));
  return rows
    .filter((r) => r.alternativeDishId || r.alternativeReason?.startsWith(NOBODY_HOME))
    .sort((a, b) => a.date.localeCompare(b.date) || SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot])
    .map((r) => ({ mealId: r.id, weekId: r.weekId }));
}
