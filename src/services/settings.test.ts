import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { DEFAULT_SETTINGS } from '@/domain/settings';
import { getSettings, updateSettings } from './settings';

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

describe('settings service', () => {
  it('returns defaults when nothing is stored', async () => {
    expect(await getSettings(db)).toEqual(DEFAULT_SETTINGS);
  });

  it('persists a valid patch', async () => {
    await updateSettings(db, { discoveriesPerWeek: 1, deadlineAt: { day: 'sun', time: '20:00' } });
    const s = await getSettings(db);
    expect(s.discoveriesPerWeek).toBe(1);
    expect(s.deadlineAt).toEqual({ day: 'sun', time: '20:00' });
    expect(s.draftAt).toEqual(DEFAULT_SETTINGS.draftAt);
  });

  it('updateSettings rejects discoveriesPerWeek 5', async () => {
    await expect(updateSettings(db, { discoveriesPerWeek: 5 })).rejects.toThrow();
    expect((await getSettings(db)).discoveriesPerWeek).toBe(2);
  });

  it('rejects a malformed time', async () => {
    await expect(updateSettings(db, { tonightNotifyTime: '25:00' })).rejects.toThrow();
  });
});
