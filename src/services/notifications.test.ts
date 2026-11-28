import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { weeks } from '@/db/schema';
import { seedFamily, type Family } from './fixtures';
import { saveSubscription, type Sender } from './push';
import { formatDeadline, notifyMenuReady, notifyWeekLocked } from './notifications';

let db: Db;
let fam: Family;
let sent: { endpoint: string; payload: { title: string; body: string; url: string } }[];
const sender: Sender = async (s, p) => {
  sent.push({ endpoint: s.endpoint, payload: JSON.parse(p) });
};

beforeEach(async () => {
  db = await createTestDb();
  fam = await seedFamily(db);
  sent = [];
  for (const [k, m] of Object.entries({ mum: fam.mum, dad: fam.dad, kid1: fam.kid1, kid2: fam.kid2 })) {
    await saveSubscription(db, m.id, { endpoint: `https://push/${k}`, keys: { p256dh: 'p', auth: 'a' } });
  }
});

const week = async (status: 'preview' | 'open' | 'locked') =>
  (await db.insert(weeks).values({ startDate: '2026-12-07', status, deadlineAt: new Date('2026-12-06T17:00:00Z') }).returning())[0];

describe('notifications', () => {
  it('menu ready goes to everyone when open, with the deadline in French', async () => {
    const w = await week('open');
    await notifyMenuReady(db, w.id, sender);
    expect(sent).toHaveLength(4);
    expect(sent[0].payload).toEqual({
      title: 'Le menu de la semaine prochaine est prêt 🍽️',
      body: 'Ton avis avant dimanche 18:00',
      url: '/semaine',
    });
  });

  it('menu ready goes to bosses only when in preview', async () => {
    const w = await week('preview');
    await notifyMenuReady(db, w.id, sender);
    expect(sent.map((s) => s.endpoint).sort()).toEqual(['https://push/dad', 'https://push/mum']);
    expect(sent[0].payload.url).toBe('/chef');
  });

  it('week locked goes to everyone', async () => {
    const w = await week('locked');
    await notifyWeekLocked(db, w.id, sender);
    expect(sent).toHaveLength(4);
    expect(sent[0].payload.title).toBe('Menu validé ✅');
  });

  it('formats a deadline in Brussels time', () => {
    expect(formatDeadline(new Date('2027-03-28T16:00:00Z'))).toBe('dimanche 18:00');
  });
});
