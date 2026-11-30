import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { meals, weeks, type Dish } from '@/db/schema';
import { createAi } from '@/ai';
import type { Ai } from '@/ai';
import { updateSettings } from './settings';
import { addNote, listPendingNotes, listWeekNotes, saveHabit } from './guidance';
import { seedCatalog, seedFamily, type Family } from './fixtures';
import {
  acceptAlternative,
  addComment,
  autoLock,
  clearBusyEvening,
  getPendingDecisions,
  regenerateWeek,
  setBusyEvening,
  createDraft,
  dismissAlternative,
  getActiveWeekId,
  getWeekTabs,
  proposeAlternative,
  declareAbsence,
  getToday,
  getWeekView,
  lockWeek,
  refreshAlternative,
  releaseWeek,
  remainingForMembers,
  restoreMeal,
  setMealDish,
  vote,
  WeekLockedError,
  NOBODY_HOME,
} from './week';

const WEEK = '2026-12-07';
const NOW = new Date('2026-12-04T17:00:00Z'); // Friday 18:00 Brussels

let db: Db;
let fam: Family;
let catalog: Dish[];
let ai: Ai;

beforeEach(async () => {
  db = await createTestDb();
  fam = await seedFamily(db);
  catalog = await seedCatalog(db);
  ai = createAi(null);
});

const mealsOf = (weekId: string) => db.select().from(meals).where(eq(meals.weekId, weekId));
const mealAt = async (weekId: string, date: string, slot: 'lunch' | 'dinner') =>
  (await mealsOf(weekId)).find((m) => m.date === date && m.slot === slot)!;
const dishName = (id: string | null) => catalog.find((d) => d.id === id)?.name;

describe('createDraft', () => {
  it('createDraft builds meals from slots and planner', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    expect(week).toMatchObject({ startDate: WEEK, status: 'open' });
    expect(week.deadlineAt.toISOString()).toBe('2026-12-06T17:00:00.000Z');
    const ms = await mealsOf(week.id);
    expect(ms).toHaveLength(10);
    expect(ms.every((m) => m.dishId)).toBe(true);
    const shabbat = await mealAt(week.id, '2026-12-11', 'dinner');
    expect(shabbat.kind).toBe('shabbat');
  });

  it('createDraft twice creates one week', async () => {
    const a = await createDraft(db, ai, WEEK, NOW);
    const b = await createDraft(db, ai, WEEK, NOW);
    expect(b.id).toBe(a.id);
    expect(await db.select().from(weeks)).toHaveLength(1);
    expect(await mealsOf(a.id)).toHaveLength(10);
  });

  it('bossPreview puts draft in preview and releaseWeek opens it', async () => {
    await updateSettings(db, { bossPreview: true });
    const week = await createDraft(db, ai, WEEK, NOW);
    expect(week.status).toBe('preview');
    await releaseWeek(db, week.id);
    const [w] = await db.select().from(weeks);
    expect(w.status).toBe('open');
  });

  it('pushes a passed deadline 24h ahead when drafting late', async () => {
    const late = new Date('2026-12-06T20:00:00Z');
    const week = await createDraft(db, ai, WEEK, late);
    expect(week.deadlineAt.toISOString()).toBe('2026-12-07T20:00:00.000Z');
  });
});

describe('reactions and alternatives', () => {
  it('down vote produces an alternative', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    await vote(db, m.id, fam.kid1.id, 'down');
    await refreshAlternative(db, ai, m.id);
    const after = await mealAt(week.id, '2026-12-07', 'dinner');
    expect(after.alternativeDishId).toBeTruthy();
    expect(after.alternativeDishId).not.toBe(m.dishId);
    const others = (await mealsOf(week.id)).filter((x) => x.id !== m.id).map((x) => x.dishId);
    expect(others).not.toContain(after.alternativeDishId);
  });

  it('acceptAlternative swaps and flags changed', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    await vote(db, m.id, fam.kid1.id, 'down');
    await refreshAlternative(db, ai, m.id);
    const withAlt = await mealAt(week.id, '2026-12-07', 'dinner');
    await acceptAlternative(db, m.id);
    const after = await mealAt(week.id, '2026-12-07', 'dinner');
    expect(after.dishId).toBe(withAlt.alternativeDishId);
    expect(after.alternativeDishId).toBeNull();
    expect(after.changedAt).toBeInstanceOf(Date);
  });

  it('suggestion matching an existing dish becomes the alternative', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const used = new Set((await mealsOf(week.id)).map((x) => x.dishId));
    const free = catalog.find((d) => d.status === 'classic' && d.tags.length === 0 && !used.has(d.id))
      ?? catalog.find((d) => d.status === 'classic' && !used.has(d.id) && !d.tags.includes('festive') && !d.tags.includes('keeps_warm'))!;
    const m = await mealAt(week.id, '2026-12-08', 'dinner');
    await addComment(db, m.id, fam.kid2.id, 'suggestion', `Des ${free.name.toLowerCase()} !`);
    await refreshAlternative(db, ai, m.id, { suggestion: { text: `Des ${free.name.toLowerCase()} !`, memberId: fam.kid2.id } });
    const after = await mealAt(week.id, '2026-12-08', 'dinner');
    expect(dishName(after.alternativeDishId)).toBe(free.name);
    expect(after.alternativeReason).toContain('Emma');
  });

  it('absence of everyone empties the meal', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    for (const m of [fam.mum, fam.dad, fam.kid1, fam.kid2]) await declareAbsence(db, m.id, '2026-12-09', null, 'Mariage');
    const m = await mealAt(week.id, '2026-12-09', 'dinner');
    await refreshAlternative(db, ai, m.id);
    const after = await mealAt(week.id, '2026-12-09', 'dinner');
    expect(after.dishId).toBeNull();
    expect(after.emptyReason).toBe('Personne à la maison');
  });

  it('absence after lock keeps the dish and only adds a suggestion', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, week.id, fam.mum.id);
    const before = await mealAt(week.id, '2026-12-07', 'dinner');
    await declareAbsence(db, fam.kid1.id, '2026-12-07', 'dinner', 'Foot');
    await refreshAlternative(db, ai, before.id);
    const after = await mealAt(week.id, '2026-12-07', 'dinner');
    expect(after.dishId).toBe(before.dishId);
    expect(after.alternativeReason).toBeTruthy();
    const [w] = await db.select().from(weeks);
    expect(w.status).toBe('locked');
  });

  it('rejects vote after lock', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, week.id, fam.mum.id);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    await expect(vote(db, m.id, fam.kid1.id, 'up')).rejects.toBeInstanceOf(WeekLockedError);
    await expect(addComment(db, m.id, fam.kid1.id, 'comment', 'hey')).rejects.toBeInstanceOf(WeekLockedError);
  });

  it('boss can set any meal by hand, even after lock', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, week.id, fam.dad.id);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    const other = catalog.find((d) => d.name === 'Couscous')!;
    await setMealDish(db, m.id, other.id);
    expect((await mealAt(week.id, '2026-12-07', 'dinner')).dishId).toBe(other.id);
  });
});

describe('lockWeek and pending proposals', () => {
  it('lockWeek clears pending alternatives but keeps the originals', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    await vote(db, m.id, fam.kid1.id, 'down');
    await refreshAlternative(db, ai, m.id);
    expect((await mealAt(week.id, '2026-12-07', 'dinner')).alternativeDishId).toBeTruthy();
    await lockWeek(db, week.id, fam.mum.id);
    const after = await mealAt(week.id, '2026-12-07', 'dinner');
    expect(after.alternativeDishId).toBeNull();
    expect(after.alternativeReason).toBeNull();
    expect(after.dishId).toBe(m.dishId);
    expect(await getPendingDecisions(db, NOW)).toEqual([]);
  });

  it('absence after lock still proposes an adjustment', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, week.id, fam.mum.id);
    for (const x of [fam.mum, fam.dad, fam.kid1, fam.kid2]) await declareAbsence(db, x.id, '2026-12-09', 'dinner');
    const m = await mealAt(week.id, '2026-12-09', 'dinner');
    await refreshAlternative(db, ai, m.id);
    expect((await mealAt(week.id, '2026-12-09', 'dinner')).alternativeReason?.startsWith(NOBODY_HOME)).toBe(true);
  });
});

describe('dismissAlternative', () => {
  it('keeps the original and clears the proposal', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    await vote(db, m.id, fam.kid1.id, 'down');
    await refreshAlternative(db, ai, m.id);
    await dismissAlternative(db, m.id);
    const after = await mealAt(week.id, '2026-12-07', 'dinner');
    expect(after.dishId).toBe(m.dishId);
    expect(after.alternativeDishId).toBeNull();
    expect(after.alternativeReason).toBeNull();
  });
});

describe('autoLock', () => {
  it('autoLock accepts alternative only when downvoted', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const a = await mealAt(week.id, '2026-12-07', 'dinner');
    const b = await mealAt(week.id, '2026-12-08', 'dinner');
    await vote(db, a.id, fam.kid1.id, 'down');
    await vote(db, a.id, fam.kid2.id, 'down');
    await vote(db, a.id, fam.mum.id, 'up');
    await refreshAlternative(db, ai, a.id);
    await vote(db, b.id, fam.kid1.id, 'down');
    await vote(db, b.id, fam.mum.id, 'up');
    await refreshAlternative(db, ai, b.id);
    const aAlt = (await mealAt(week.id, '2026-12-07', 'dinner')).alternativeDishId;
    await autoLock(db, week.id);
    expect((await mealAt(week.id, '2026-12-07', 'dinner')).dishId).toBe(aAlt);
    expect((await mealAt(week.id, '2026-12-08', 'dinner')).dishId).toBe(b.dishId);
    const [w] = await db.select().from(weeks);
    expect(w.status).toBe('locked');
  });
});

describe('views', () => {
  it('getWeekView flags meals changed since the viewer voted', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    await vote(db, m.id, fam.kid2.id, 'up');
    await vote(db, m.id, fam.kid1.id, 'down');
    await refreshAlternative(db, ai, m.id);
    await acceptAlternative(db, m.id);
    const view = await getWeekView(db, week.id, fam.kid2.id);
    const row = view.meals.find((x) => x.meal.id === m.id)!;
    expect(row.changedSinceViewerVoted).toBe(true);
    expect(row.votes).toHaveLength(0); // those votes were about the previous dish
    expect(view.members).toHaveLength(4);
    expect(view.meals[0].meal.date).toBe('2026-12-07');
  });

  it('getToday shows absent members with note', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, week.id, fam.mum.id);
    await declareAbsence(db, fam.kid1.id, '2026-12-09', 'dinner', 'Chez Max');
    const today = await getToday(db, new Date('2026-12-09T15:00:00Z'), fam.mum);
    const dinner = today.meals.find((m) => m.slot === 'dinner')!;
    expect(dinner.absent).toEqual([{ member: expect.objectContaining({ name: 'Léo' }), note: 'Chez Max' }]);
    expect(dinner.present.map((p) => p.name)).toEqual(['Maman', 'Papa', 'Emma']);
    expect(today.meals.map((m) => m.slot)).toEqual(['lunch', 'dinner']);
    expect(today.tomorrow?.slot).toBe('dinner');
  });

  it('getToday votingWeek.remaining drops to 0 once every meal is voted or absent', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const t1 = await getToday(db, NOW, fam.kid1);
    const all = await mealsOf(week.id);
    expect(t1.votingWeek).toMatchObject({ weekId: week.id, remaining: all.filter((m) => m.dishId).length });
    const last = all[all.length - 1];
    for (const m of all) if (m.id !== last.id) await vote(db, m.id, fam.kid1.id, 'up');
    expect((await getToday(db, NOW, fam.kid1)).votingWeek?.remaining).toBe(1);
    await declareAbsence(db, fam.kid1.id, last.date, last.slot);
    expect((await getToday(db, NOW, fam.kid1)).votingWeek?.remaining).toBe(0);
  });

  it('preview week is hidden from kids but visible to bosses', async () => {
    await updateSettings(db, { bossPreview: true });
    await createDraft(db, ai, WEEK, NOW);
    expect((await getToday(db, NOW, fam.kid1)).votingWeek).toBeNull();
    expect((await getToday(db, NOW, fam.dad)).votingWeek).not.toBeNull();
  });
});


describe('getActiveWeekId', () => {
  it('prefers the week being voted on, then the upcoming locked week, then the current week', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    expect(await getActiveWeekId(db, NOW, fam.kid1)).toBe(week.id);
    await lockWeek(db, week.id, fam.mum.id);
    expect(await getActiveWeekId(db, new Date('2026-12-06T18:00:00Z'), fam.kid1)).toBe(week.id);
    expect(await getActiveWeekId(db, new Date('2026-12-09T12:00:00Z'), fam.kid1)).toBe(week.id);
    expect(await getActiveWeekId(db, new Date('2026-12-15T12:00:00Z'), fam.kid1)).toBeNull();
  });
});

describe('review fixes: week lifecycle', () => {
  it('createDraft repairs a week left without meals', async () => {
    const [w] = await db.insert(weeks).values({ startDate: WEEK, status: 'open', deadlineAt: new Date('2026-12-06T17:00:00Z') }).returning();
    const week = await createDraft(db, ai, WEEK, NOW);
    expect(week.id).toBe(w.id);
    expect(await mealsOf(w.id)).toHaveLength(10);
  });

  it('releaseWeek reports whether it changed anything and pushes a passed deadline', async () => {
    await updateSettings(db, { bossPreview: true });
    const week = await createDraft(db, ai, WEEK, NOW);
    const late = new Date('2026-12-06T20:00:00Z');
    expect(await releaseWeek(db, week.id, late)).toBe(true);
    expect(await releaseWeek(db, week.id, late)).toBe(false);
    const [w] = await db.select().from(weeks);
    expect(w.deadlineAt.toISOString()).toBe('2026-12-07T20:00:00.000Z');
  });

  it('refuses reactions once the deadline has passed', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    const after = new Date('2026-12-06T17:00:01Z');
    await expect(vote(db, m.id, fam.kid1.id, 'up', after)).rejects.toBeInstanceOf(WeekLockedError);
    await expect(addComment(db, m.id, fam.kid1.id, 'comment', 'hey', after)).rejects.toBeInstanceOf(WeekLockedError);
  });

  it('a busy evening marked after the draft turns that dinner quick (unlocked weeks only)', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const affected = await setBusyEvening(db, '2026-12-08', 'Foot', fam.mum.id);
    const m = await mealAt(week.id, '2026-12-08', 'dinner');
    expect(m.kind).toBe('quick');
    expect(affected).toEqual([m.id]);
    await clearBusyEvening(db, '2026-12-08');
    expect((await mealAt(week.id, '2026-12-08', 'dinner')).kind).toBe('normal');
    await lockWeek(db, week.id, fam.mum.id);
    expect(await setBusyEvening(db, '2026-12-09', null, fam.mum.id)).toEqual([]);
    expect((await mealAt(week.id, '2026-12-09', 'dinner')).kind).toBe('normal');
  });

  it('lists pending decisions of the current locked week besides the voting week', async () => {
    const current = await createDraft(db, ai, '2026-11-30', new Date('2026-11-27T17:00:00Z'));
    await lockWeek(db, current.id, fam.mum.id);
    const m = await mealAt(current.id, '2026-12-06', 'dinner');
    await declareAbsence(db, fam.kid1.id, '2026-12-06', 'dinner');
    await refreshAlternative(db, ai, m.id);
    await createDraft(db, ai, WEEK, NOW);
    const pending = await getPendingDecisions(db, NOW);
    expect(pending.map((p) => p.mealId)).toEqual([m.id]);
  });
});

describe('regenerateWeek', () => {
  it('re-plans a week that is not locked, dropping its reactions', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    await vote(db, m.id, fam.kid1.id, 'down');
    await regenerateWeek(db, ai, week.id, NOW);
    const ms = await mealsOf(week.id);
    expect(ms).toHaveLength(10);
    expect(ms.every((x) => x.dishId)).toBe(true);
    expect(ms.some((x) => x.id === m.id)).toBe(false);
  });

  it('refuses to re-plan a locked week', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, week.id, fam.mum.id);
    await expect(regenerateWeek(db, ai, week.id, NOW)).rejects.toBeInstanceOf(WeekLockedError);
  });
});

describe('notes and habits in drafting', () => {
  it('createDraft consumes pending notes into the new week', async () => {
    await addNote(db, fam.mum.id, 'Plus de poisson');
    const week = await createDraft(db, ai, WEEK, NOW);
    expect(await listPendingNotes(db)).toEqual([]);
    expect((await listWeekNotes(db, week.id)).map((n) => n.text)).toEqual(['Plus de poisson']);
  });

  it("regenerateWeek keeps the week's notes and adds the extra instruction", async () => {
    await addNote(db, fam.mum.id, 'Plus de poisson');
    const week = await createDraft(db, ai, WEEK, NOW);
    await addNote(db, fam.kid1.id, 'des burgers !');
    await regenerateWeek(db, ai, week.id, NOW, { text: 'Plus léger mardi', authorId: fam.dad.id });
    expect((await listWeekNotes(db, week.id)).map((n) => n.text).sort()).toEqual(['Plus de poisson', 'Plus léger mardi', 'des burgers !']);
    expect(await listPendingNotes(db)).toEqual([]);
  });

  it('createDraft honours a pinned habit', async () => {
    const [restes] = await seedCatalog(db, [['Restes', 'parve', [], 5]]);
    await saveHabit(db, { weekday: 'sun', slot: 'dinner', text: '', pinnedDishId: restes.id }, fam.mum.id);
    const week = await createDraft(db, ai, WEEK, NOW);
    expect((await mealAt(week.id, '2026-12-13', 'dinner')).dishId).toBe(restes.id);
  });
});

describe('getWeekTabs', () => {
  it('getWeekTabs returns both weeks during the weekend overlap', async () => {
    const current = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, current.id, fam.mum.id);
    const next = await createDraft(db, ai, '2026-12-14', new Date('2026-12-11T17:00:00Z'));
    const saturday = new Date('2026-12-12T10:00:00Z');
    expect(await getWeekTabs(db, saturday, fam.kid1)).toEqual({ current: current.id, next: next.id, defaultId: next.id });
  });

  it('a kid does not see next week while it is a preview', async () => {
    const current = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, current.id, fam.mum.id);
    await updateSettings(db, { bossPreview: true });
    const next = await createDraft(db, ai, '2026-12-14', new Date('2026-12-11T17:00:00Z'));
    const saturday = new Date('2026-12-12T10:00:00Z');
    expect(await getWeekTabs(db, saturday, fam.kid1)).toEqual({ current: current.id, next: null, defaultId: current.id });
    expect((await getWeekTabs(db, saturday, fam.dad)).next).toBe(next.id);
  });
});

describe('proposeAlternative', () => {
  it('suggests a fitting dish not already in the week and changes nothing', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const before = await mealsOf(week.id);
    const m = before.find((x) => x.date === '2026-12-08' && x.slot === 'dinner')!;
    const idea = await proposeAlternative(db, ai, m.id);
    expect(idea?.dishId).toBeTruthy();
    expect(before.map((x) => x.dishId)).not.toContain(idea!.dishId);
    expect(await mealsOf(week.id)).toEqual(before);
  });
});

const tick = () => new Promise((r) => setTimeout(r, 5));

describe('votes after a dish change', () => {
  it('hides votes cast for the previous dish, flags old comments, and undo brings them back', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    const m = await mealAt(week.id, '2026-12-07', 'dinner');
    await vote(db, m.id, fam.kid1.id, 'down');
    await addComment(db, m.id, fam.kid1.id, 'comment', 'Pas fan');
    await tick();
    const other = catalog.find((d) => d.id !== m.dishId && d.kosherCategory !== 'dairy')!;
    const { snapshot } = await setMealDish(db, m.id, other.id, fam.mum.id);

    let row = (await getWeekView(db, week.id, fam.kid1.id)).meals.find((x) => x.meal.id === m.id)!;
    expect(row.votes).toEqual([]);
    expect(row.comments.map((c) => [c.text, c.beforeChange])).toEqual([['Pas fan', true]]);
    expect((await remainingForMembers(db, week.id, [fam.kid1.id])).get(fam.kid1.id)).toBeGreaterThan(0);

    await tick();
    await vote(db, m.id, fam.kid2.id, 'up');
    row = (await getWeekView(db, week.id, fam.kid1.id)).meals.find((x) => x.meal.id === m.id)!;
    expect(row.votes).toEqual([{ memberId: fam.kid2.id, value: 'up' }]);

    await restoreMeal(db, m.id, snapshot, fam.mum.id);
    row = (await getWeekView(db, week.id, fam.kid1.id)).meals.find((x) => x.meal.id === m.id)!;
    expect(row.votes.map((v) => v.memberId).sort()).toEqual([fam.kid1.id, fam.kid2.id].sort());
    expect(row.comments[0].beforeChange).toBe(false);
  });

  it('after the lock, only a meal changed since then takes votes, for information', async () => {
    const week = await createDraft(db, ai, WEEK, NOW);
    await lockWeek(db, week.id, fam.mum.id);
    await tick();
    const changed = await mealAt(week.id, '2026-12-07', 'dinner');
    const untouched = await mealAt(week.id, '2026-12-08', 'dinner');
    const other = catalog.find((d) => d.id !== changed.dishId && d.kosherCategory !== 'dairy')!;
    await setMealDish(db, changed.id, other.id, fam.mum.id);
    await tick();

    await vote(db, changed.id, fam.kid1.id, 'up');
    await expect(vote(db, untouched.id, fam.kid1.id, 'up')).rejects.toBeInstanceOf(WeekLockedError);
    await expect(addComment(db, changed.id, fam.kid1.id, 'comment', 'hey')).rejects.toBeInstanceOf(WeekLockedError);

    const view = await getWeekView(db, week.id, fam.kid1.id);
    const row = view.meals.find((x) => x.meal.id === changed.id)!;
    expect(row.votableAfterLock).toBe(true);
    expect(row.votes).toEqual([{ memberId: fam.kid1.id, value: 'up' }]);
    expect(view.meals.find((x) => x.meal.id === untouched.id)!.votableAfterLock).toBe(false);
    expect((await mealAt(week.id, '2026-12-07', 'dinner')).dishId).toBe(other.id);
  });
});
