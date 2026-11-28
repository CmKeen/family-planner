import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { dishes, meals, weeks } from '@/db/schema';
import { createAi } from '@/ai';
import { seedCatalog, seedFamily, type Family } from './fixtures';
import { saveSubscription, type Sender } from './push';
import { updateSettings } from './settings';
import { declareAbsence, lockWeek, vote } from './week';
import { runTick } from './tick';

let db: Db;
let fam: Family;
let sent: { endpoint: string; title: string; body: string; url: string }[];
const sender: Sender = async (s, p) => {
  sent.push({ endpoint: s.endpoint, ...JSON.parse(p) });
};
const ai = createAi(null);
const tick = (iso: string) => runTick(db, { ai, sender }, new Date(iso));
const to = (who: string) => sent.filter((s) => s.endpoint === `https://push/${who}`);

beforeEach(async () => {
  db = await createTestDb();
  fam = await seedFamily(db);
  await seedCatalog(db);
  sent = [];
  for (const [k, m] of Object.entries({ mum: fam.mum, dad: fam.dad, kid1: fam.kid1, kid2: fam.kid2 })) {
    await saveSubscription(db, m.id, { endpoint: `https://push/${k}`, keys: { p256dh: 'p', auth: 'a' } });
  }
});

describe('runTick', () => {
  it('creates draft at friday 18:00 Brussels, not at 17:59', async () => {
    expect(await tick('2026-12-04T16:59:00Z')).toEqual([]);
    expect(await db.select().from(weeks)).toHaveLength(0);
    const actions = await tick('2026-12-04T17:00:00Z');
    expect(actions).toContain('draft:2026-12-07');
    expect(sent).toHaveLength(4);
    expect(sent[0].title).toContain('menu');
  });

  it('fires at 18:00 Brussels across DST change', async () => {
    // Draft for the week of 2027-03-29 on Friday 2027-03-26 (CET), deadline Sunday 2027-03-28 18:00 CEST.
    await tick('2027-03-26T17:00:00Z');
    const [w] = await db.select().from(weeks);
    expect(w.deadlineAt.toISOString()).toBe('2027-03-28T16:00:00.000Z');
    expect(await tick('2027-03-28T15:59:00Z')).not.toContain(`deadline:${w.id}`);
    expect(await tick('2027-03-28T16:00:00Z')).toContain(`deadline:${w.id}`);
  });

  it('two ticks create one draft', async () => {
    await Promise.all([tick('2026-12-04T17:05:00Z'), tick('2026-12-04T17:05:00Z')]);
    await tick('2026-12-04T17:20:00Z');
    expect(await db.select().from(weeks)).toHaveLength(1);
    expect(to('kid1')).toHaveLength(1);
  });

  it('reminder sent once', async () => {
    await tick('2026-12-04T17:00:00Z');
    sent = [];
    await tick('2026-12-06T14:00:00Z'); // Sunday 15:00, 3h before the deadline
    await tick('2026-12-06T14:15:00Z');
    expect(to('kid1').filter((s) => s.title.includes('Plus que'))).toHaveLength(1);
  });

  it('reminder only to members who have not voted', async () => {
    await tick('2026-12-04T17:00:00Z');
    const [w] = await db.select().from(weeks);
    const [m] = await db.select().from(meals).where(eq(meals.weekId, w.id));
    await vote(db, m.id, fam.kid1.id, 'up');
    sent = [];
    await tick('2026-12-06T14:00:00Z');
    expect(to('kid1')).toHaveLength(0);
    expect(to('kid2')).toHaveLength(1);
  });

  it('deadline with autoLock off notifies bosses only', async () => {
    await tick('2026-12-04T17:00:00Z');
    sent = [];
    await tick('2026-12-06T17:00:00Z');
    expect(sent.map((s) => s.endpoint).sort()).toEqual(['https://push/dad', 'https://push/mum']);
    const [w] = await db.select().from(weeks);
    expect(w.status).toBe('open');
  });

  it('deadline with autoLock on locks and tells everyone', async () => {
    await updateSettings(db, { autoLock: true });
    await tick('2026-12-04T17:00:00Z');
    sent = [];
    await tick('2026-12-06T17:00:00Z');
    const [w] = await db.select().from(weeks);
    expect(w.status).toBe('locked');
    expect(sent.filter((s) => s.title === 'Menu validé ✅')).toHaveLength(4);
  });

  it('tonight notification skips absent members', async () => {
    await tick('2026-12-04T17:00:00Z');
    const [w] = await db.select().from(weeks);
    await lockWeek(db, w.id, fam.mum.id);
    await declareAbsence(db, fam.kid2.id, '2026-12-08', 'dinner', 'Chez Lisa');
    sent = [];
    await tick('2026-12-08T15:59:00Z');
    expect(sent.filter((s) => s.title.startsWith('Ce soir'))).toHaveLength(0);
    await tick('2026-12-08T16:00:00Z'); // 17:00 Brussels
    await tick('2026-12-08T16:15:00Z');
    const tonight = sent.filter((s) => s.title.startsWith('Ce soir : '));
    expect(tonight.map((s) => s.endpoint).sort()).toEqual(['https://push/dad', 'https://push/kid1', 'https://push/mum']);
  });

  it('discovery question sent once, day after', async () => {
    await tick('2026-12-04T17:00:00Z');
    const [w] = await db.select().from(weeks);
    await lockWeek(db, w.id, fam.mum.id);
    const weekMeals = await db.select().from(meals).where(eq(meals.weekId, w.id));
    const disc = await db.select().from(dishes).where(eq(dishes.status, 'discovery'));
    const meal = weekMeals.find((m) => disc.some((d) => d.id === m.dishId))!;
    sent = [];
    await tick(`${meal.date}T20:00:00Z`);
    expect(sent.filter((s) => s.title.includes('On le garde'))).toHaveLength(0);
    const nextDay = new Date(new Date(`${meal.date}T09:00:00Z`).getTime() + 86400000).toISOString();
    await tick(nextDay);
    await tick(nextDay);
    expect(sent.filter((s) => s.title.includes('On le garde'))).toHaveLength(4);
    const [d] = await db.select().from(dishes).where(eq(dishes.id, meal.dishId!));
    expect(d.firstEatenOn).toBe(meal.date);
  });
});
