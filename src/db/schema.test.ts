import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from './test-db';
import { dishes, meals, members, weeks } from './schema';
import type { Db } from './client';

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

const dish = (name: string) => ({
  name,
  description: '',
  prepMinutes: 30,
  kosherCategory: 'meat' as const,
  status: 'classic' as const,
  source: 'manual' as const,
});

describe('schema', () => {
  it('stores and reads back a member and a dish', async () => {
    await db.insert(members).values({ name: 'Maman', role: 'boss', tokenHash: 'h1', color: '#B5562F' });
    await db.insert(dishes).values(dish('Tacos'));
    const [m] = await db.select().from(members);
    const [d] = await db.select().from(dishes);
    expect(m.name).toBe('Maman');
    expect(m.notifyPrefs).toMatchObject({ menuReady: true });
    expect(d.tags).toEqual([]);
  });

  it('rejects a dish name differing only by case', async () => {
    await db.insert(dishes).values(dish('tacos'));
    await expect(db.insert(dishes).values(dish('Tacos'))).rejects.toThrow();
  });

  it('rejects two meals in the same week slot', async () => {
    const [w] = await db
      .insert(weeks)
      .values({ startDate: '2026-12-07', status: 'open', deadlineAt: new Date('2026-12-06T17:00:00Z') })
      .returning();
    const meal = { weekId: w.id, date: '2026-12-07', slot: 'dinner' as const, kind: 'normal' as const };
    await db.insert(meals).values(meal);
    await expect(db.insert(meals).values(meal)).rejects.toThrow();
  });
});
