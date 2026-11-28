import { and, eq, gte, inArray, isNotNull, isNull, lt, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { absences, dishes, meals, members, notificationLog, votes, weeks } from '@/db/schema';
import type { Ai } from '@/ai';
import { addDays, brusselsTime, nextWeekStart, occurrenceInWeek, utcToBrusselsDate } from '@/domain/time';
import { log } from '@/lib/log';
import { notifyBosses, notifyMenuReady, notifyWeekLocked } from './notifications';
import { notify, type Sender } from './push';
import { getSettings } from './settings';
import { autoLock, createDraft } from './week';
import { loadCatalog } from './catalogue';


const HOUR = 3600 * 1000;
const REMINDER_BEFORE = 3 * HOUR;
/** Don't send "Ce soir" if the scheduler was down and it's already much later. */
const TONIGHT_WINDOW = 3 * HOUR;
const DISCOVERY_LOOKBACK_DAYS = 3;

/** Atomically claims a one-time action. Only the first caller gets true. */
async function claim(db: Db, key: string): Promise<boolean> {
  const rows = await db.insert(notificationLog).values({ key }).onConflictDoNothing().returning();
  return rows.length > 0;
}

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** How many more dishes the catalogue needs before it can fill a whole week (0 = ready). */
export async function catalogueShortfall(db: Db, weekStart: string): Promise<number> {
  const settings = await getSettings(db);
  const planned = Object.values(settings.plannedSlots).reduce((n, d) => n + (d.lunch ? 1 : 0) + (d.dinner ? 1 : 0), 0);
  return Math.max(0, planned - (await loadCatalog(db, { forDate: weekStart })).length);
}

/**
 * Creates (or repairs) the draft for `weekStart` and announces it exactly once, whoever triggers it:
 * the scheduled tick or a boss tapping "Préparer le menu".
 */
export async function draftAndAnnounce(db: Db, ai: Ai, weekStart: string, now: Date, sender: Sender): Promise<{ weekId: string; announced: boolean }> {
  const week = await createDraft(db, ai, weekStart, now);
  if (!(await claim(db, `draft:${weekStart}`))) return { weekId: week.id, announced: false };
  await notifyMenuReady(db, week.id, sender);
  return { weekId: week.id, announced: true };
}

export async function runTick(db: Db, deps: { ai: Ai; sender: Sender }, now: Date): Promise<string[]> {
  const actions: string[] = [];
  const settings = await getSettings(db);
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (error) {
      log.error('Tick step failed', { step: name, error: String(error) });
    }
  };

  // 1. Friday draft for next week.
  await step('draft', async () => {
    const ws = nextWeekStart(now);
    const draftAt = occurrenceInWeek(ws, settings.draftAt.day, settings.draftAt.time, 'before');
    if (now < draftAt) return;
    // First install: wait until the family has entered enough dishes to fill a week.
    if ((await catalogueShortfall(db, ws)) > 0) return;
    const [existing] = await db.select().from(weeks).where(eq(weeks.startDate, ws));
    const hasMeals = existing && (await db.select({ id: meals.id }).from(meals).where(eq(meals.weekId, existing.id)).limit(1)).length > 0;
    if (hasMeals && (await db.select().from(notificationLog).where(eq(notificationLog.key, `draft:${ws}`))).length > 0) return;
    const r = await draftAndAnnounce(db, deps.ai, ws, now, deps.sender);
    if (r.announced) actions.push(`draft:${ws}`);
  });

  const today = utcToBrusselsDate(now);

  // 1b. A week that starts without having been locked is locked now, so "Ce soir" and variety keep working.
  await step('weekstart', async () => {
    const stale = await db
      .select()
      .from(weeks)
      .where(and(inArray(weeks.status, ['preview', 'open']), lte(weeks.startDate, today)));
    for (const w of stale) {
      if (await autoLock(db, w.id)) {
        await notifyWeekLocked(db, w.id, deps.sender);
        actions.push(`weekstart:${w.id}`);
      }
    }
  });

  const openWeeks = await db.select().from(weeks).where(eq(weeks.status, 'open'));
  const previewWeeks = await db.select().from(weeks).where(eq(weeks.status, 'preview'));

  // 1c. Everyone has reacted: the bosses can decide early.
  await step('allreacted', async () => {
    const family = await db.select().from(members);
    for (const w of openWeeks) {
      const mealIds = (await db.select({ id: meals.id }).from(meals).where(eq(meals.weekId, w.id))).map((m) => m.id);
      if (mealIds.length === 0) continue;
      const voters = new Set((await db.select({ m: votes.memberId }).from(votes).where(inArray(votes.mealId, mealIds))).map((v) => v.m));
      if (!family.every((m) => voters.has(m.id))) continue;
      if (!(await claim(db, `allreacted:${w.id}`))) continue;
      await notifyBosses(db, 'Tout le monde a donné son avis 🎉', 'Tu peux valider le menu dès maintenant', '/chef', deps.sender);
      actions.push(`allreacted:${w.id}`);
    }
  });

  // 2. Reminder a few hours before the deadline, to those who haven't reacted.
  await step('reminder', async () => {
    for (const w of openWeeks) {
      const t = w.deadlineAt.getTime();
      if (now.getTime() < t - REMINDER_BEFORE || now.getTime() >= t) continue;
      if (!(await claim(db, `reminder:${w.id}`))) continue;
      const mealIds = (await db.select({ id: meals.id }).from(meals).where(eq(meals.weekId, w.id))).map((m) => m.id);
      const voters = mealIds.length
        ? new Set((await db.select({ m: votes.memberId }).from(votes).where(inArray(votes.mealId, mealIds))).map((v) => v.m))
        : new Set<string>();
      const silent = (await db.select().from(members)).filter((m) => !voters.has(m.id)).map((m) => m.id);
      await notify(
        db,
        silent,
        'reminder',
        { title: 'Plus que 3 h pour donner ton avis ⏳', body: 'Dis-nous ce qui te tente la semaine prochaine', url: '/semaine' },
        deps.sender,
      );
      actions.push(`reminder:${w.id}`);
    }
  });

  // 3. Deadline reached: auto-lock or hand over to the bosses.
  await step('deadline', async () => {
    for (const w of openWeeks) {
      if (now < w.deadlineAt) continue;
      if (settings.autoLock) {
        // Lock first (idempotent), so a crash before this point is simply retried by the next tick.
        if (await autoLock(db, w.id)) {
          if (await claim(db, `deadline:${w.id}`)) await notifyWeekLocked(db, w.id, deps.sender);
          actions.push(`deadline:${w.id}`);
        }
        continue;
      }
      if (!(await claim(db, `deadline:${w.id}`))) continue;
      {
        const pending = await db
          .select({ id: meals.id })
          .from(meals)
          .where(and(eq(meals.weekId, w.id), isNotNull(meals.alternativeDishId)));
        const body = pending.length
          ? `${pending.length} proposition(s) de changement t’attendent`
          : 'Tout le monde a eu le temps de réagir';
        await notifyBosses(db, 'Les avis sont là, à toi de valider 👩‍🍳', body, '/chef', deps.sender);
      }
      actions.push(`deadline:${w.id}`);
    }
    // A draft the bosses never sent to the family.
    for (const w of previewWeeks) {
      if (now < w.deadlineAt || !(await claim(db, `deadline:${w.id}`))) continue;
      await notifyBosses(db, 'Le brouillon attend toujours 👀', 'Envoie-le à la famille ou valide-le directement', '/chef', deps.sender);
      actions.push(`deadline:${w.id}`);
    }
  });

  // 4. "Ce soir : …" to those eating at home.
  await step('tonight', async () => {
    const nowMin = minutesOf(brusselsTime(now));
    const at = minutesOf(settings.tonightNotifyTime);
    if (nowMin < at || nowMin >= at + TONIGHT_WINDOW / 60000) return;
    const [row] = await db
      .select()
      .from(meals)
      .innerJoin(weeks, eq(meals.weekId, weeks.id))
      .innerJoin(dishes, eq(meals.dishId, dishes.id))
      .where(and(eq(meals.date, today), eq(meals.slot, 'dinner'), eq(weeks.status, 'locked')));
    if (!row || !(await claim(db, `tonight:${today}`))) return;
    const away = await db.select().from(absences).where(eq(absences.date, today));
    const awayIds = new Set(away.filter((a) => a.slot === null || a.slot === 'dinner').map((a) => a.memberId));
    const present = (await db.select().from(members)).filter((m) => !awayIds.has(m.id)).map((m) => m.id);
    await notify(
      db,
      present,
      'tonight',
      { title: `Ce soir : ${row.dishes.name}`, body: row.dishes.description || 'Bon appétit !', url: '/' },
      deps.sender,
    );
    actions.push(`tonight:${today}`);
  });

  // 5. The day after a discovery was eaten: "On le garde ?"
  await step('discovery', async () => {
    const rows = await db
      .select()
      .from(meals)
      .innerJoin(weeks, eq(meals.weekId, weeks.id))
      .innerJoin(dishes, eq(meals.dishId, dishes.id))
      .where(
        and(
          eq(weeks.status, 'locked'),
          eq(dishes.status, 'discovery'),
          isNull(dishes.firstEatenOn),
          lt(meals.date, today),
          gte(meals.date, addDays(today, -DISCOVERY_LOOKBACK_DAYS)),
        ),
      );
    for (const r of rows) {
      if (!(await claim(db, `discovery:${r.dishes.id}`))) continue;
      await db.update(dishes).set({ firstEatenOn: r.meals.date }).where(eq(dishes.id, r.dishes.id));
      const everyone = (await db.select().from(members)).map((m) => m.id);
      await notify(
        db,
        everyone,
        'discovery',
        { title: `Alors, ce ${r.dishes.name} ? On le garde ?`, body: 'Dis-nous s’il mérite une place dans nos classiques', url: `/decouverte/${r.dishes.id}` },
        deps.sender,
      );
      actions.push(`discovery:${r.dishes.id}`);
    }
  });

  return actions;
}
