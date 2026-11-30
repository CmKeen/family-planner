import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { meals, type Dish } from '@/db/schema';
import { createAi } from '@/ai';
import { seedCatalog, seedFamily, type Family } from './fixtures';
import { saveSubscription, setNotifyPrefs, type Sender } from './push';
import { updateSettings } from './settings';
import { addComment, createDraft, lockWeek, refreshAlternative, releaseWeek, restoreMeal, setMealDish, vote } from './week';
import { sendActivitySummaries } from './activity';

const WEEK = '2026-12-07';
const DRAFT_AT = new Date('2026-12-04T17:00:00Z');
const MIN = 60_000;

let db: Db;
let fam: Family;
let catalog: Dish[];
let sent: { endpoint: string; title: string; body: string; url: string }[];
const sender: Sender = async (s, p) => {
  sent.push({ endpoint: s.endpoint, ...JSON.parse(p) });
};
const to = (who: string) => sent.filter((s) => s.endpoint === `https://push/${who}`);
const later = (minutes: number) => new Date(Date.now() + minutes * MIN);

beforeEach(async () => {
  db = await createTestDb();
  fam = await seedFamily(db);
  catalog = await seedCatalog(db);
  sent = [];
  for (const [k, m] of Object.entries({ mum: fam.mum, dad: fam.dad, kid1: fam.kid1, kid2: fam.kid2 })) {
    await saveSubscription(db, m.id, { endpoint: `https://push/${k}`, keys: { p256dh: 'p', auth: 'a' } });
  }
});

const weekMeals = async (weekId: string) => db.select().from(meals).where(eq(meals.weekId, weekId));
const freeDish = async (weekId: string) => {
  const used = new Set((await weekMeals(weekId)).map((m) => m.dishId));
  return catalog.find((d) => d.status === 'classic' && !used.has(d.id))!;
};

describe('sendActivitySummaries', () => {
  it('kid votes and comments are summarised to both bosses after 15 quiet minutes', async () => {
    const week = await createDraft(db, createAi(null), WEEK, DRAFT_AT);
    const [a, b] = await weekMeals(week.id);
    await vote(db, a.id, fam.kid2.id, 'up');
    await vote(db, b.id, fam.kid2.id, 'down');
    await addComment(db, b.id, fam.kid2.id, 'comment', 'pas encore des pâtes 😩');
    await sendActivitySummaries(db, later(10), sender);
    expect(sent).toEqual([]);
    await sendActivitySummaries(db, later(16), sender);
    expect(to('mum')).toEqual([expect.objectContaining({ title: 'Emma a donné son avis', body: '1 👍, 1 👎, 1 commentaire' })]);
    expect(to('dad')).toHaveLength(1);
    expect(to('kid1')).toHaveLength(0);
    expect(to('kid2')).toHaveLength(0);
    await sendActivitySummaries(db, later(30), sender);
    expect(sent).toHaveLength(2);
  });

  it('activity resumed within 15 min delays the summary', async () => {
    const week = await createDraft(db, createAi(null), WEEK, DRAFT_AT);
    const [a, b] = await weekMeals(week.id);
    await vote(db, a.id, fam.kid1.id, 'up');
    await vote(db, b.id, fam.kid1.id, 'up', later(10));
    await sendActivitySummaries(db, later(16), sender);
    expect(sent).toEqual([]);
    await sendActivitySummaries(db, later(26), sender);
    expect(to('mum')).toEqual([expect.objectContaining({ body: '2 👍' })]);
  });

  it('setMealDish by a boss on a locked week notifies everyone else with "Menu modifié"', async () => {
    const week = await createDraft(db, createAi(null), WEEK, DRAFT_AT);
    await lockWeek(db, week.id, fam.mum.id);
    const m = (await weekMeals(week.id)).find((x) => x.date === '2026-12-08' && x.slot === 'dinner')!;
    const other = await freeDish(week.id);
    const r = await setMealDish(db, m.id, other.id, fam.mum.id);
    expect(r.previousDishId).toBe(m.dishId);
    await sendActivitySummaries(db, later(16), sender);
    for (const who of ['dad', 'kid1', 'kid2']) {
      expect(to(who)).toEqual([expect.objectContaining({ title: 'Menu modifié', body: `mardi → ${other.name}`, url: '/semaine' })]);
    }
    expect(to('mum')).toHaveLength(0);
  });

  it('dish change on a preview week goes to the other boss only', async () => {
    await updateSettings(db, { bossPreview: true });
    const week = await createDraft(db, createAi(null), WEEK, DRAFT_AT);
    const [m] = await weekMeals(week.id);
    await setMealDish(db, m.id, (await freeDish(week.id)).id, fam.mum.id);
    await sendActivitySummaries(db, later(16), sender);
    expect(sent.map((s) => s.endpoint)).toEqual(['https://push/dad']);
  });

  it('a member who turned off menuChanges gets no change summary', async () => {
    const week = await createDraft(db, createAi(null), WEEK, DRAFT_AT);
    await setNotifyPrefs(db, fam.kid1.id, { menuChanges: false });
    const [m] = await weekMeals(week.id);
    await setMealDish(db, m.id, (await freeDish(week.id)).id, fam.dad.id);
    await sendActivitySummaries(db, later(16), sender);
    expect(to('kid1')).toHaveLength(0);
    expect(to('kid2')).toHaveLength(1);
  });

  it('a change undone before the summary sends nothing', async () => {
    const week = await createDraft(db, createAi(null), WEEK, DRAFT_AT);
    const [m] = await weekMeals(week.id);
    const { previousDishId } = await setMealDish(db, m.id, (await freeDish(week.id)).id, fam.dad.id);
    await setMealDish(db, m.id, previousDishId, fam.dad.id);
    await sendActivitySummaries(db, later(16), sender);
    expect(sent).toEqual([]);
  });
});

describe('review fixes', () => {
  it('a change made on a preview week stays parents-only after the draft is sent', async () => {
    await updateSettings(db, { bossPreview: true });
    const week = await createDraft(db, createAi(null), WEEK, DRAFT_AT);
    const [m] = await weekMeals(week.id);
    await setMealDish(db, m.id, (await freeDish(week.id)).id, fam.mum.id);
    await releaseWeek(db, week.id, DRAFT_AT);
    await sendActivitySummaries(db, later(16), sender);
    expect(sent.map((s) => s.endpoint)).toEqual(['https://push/dad']);
  });

  it('restoreMeal puts the meal back exactly and the summary cancels out', async () => {
    const week = await createDraft(db, createAi(null), WEEK, DRAFT_AT);
    const m = (await weekMeals(week.id)).find((x) => x.date === '2026-12-08' && x.slot === 'dinner')!;
    await vote(db, m.id, fam.kid1.id, 'down');
    await refreshAlternative(db, createAi(null), m.id);
    const original = (await weekMeals(week.id)).find((x) => x.id === m.id)!;
    expect(original.alternativeDishId).toBeTruthy();
    const { snapshot } = await setMealDish(db, m.id, (await freeDish(week.id)).id, fam.mum.id);
    await restoreMeal(db, m.id, snapshot, fam.mum.id);
    expect((await weekMeals(week.id)).find((x) => x.id === m.id)).toEqual(original);
    await sendActivitySummaries(db, later(16), sender);
    expect(sent.filter((s) => s.title === 'Menu modifié')).toEqual([]);
  });
});
