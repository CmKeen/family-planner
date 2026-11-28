import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { pushSubscriptions } from '@/db/schema';
import { seedFamily, type Family } from './fixtures';
import { notify, saveSubscription, setNotifyPrefs, type Sender } from './push';

let db: Db;
let fam: Family;
beforeEach(async () => {
  db = await createTestDb();
  fam = await seedFamily(db);
});

const sub = (endpoint: string) => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } });
const recorder = (fail: Record<string, number> = {}) => {
  const sent: { endpoint: string; payload: string }[] = [];
  const sender: Sender = async (s, payload) => {
    if (fail[s.endpoint]) throw Object.assign(new Error('push failed'), { statusCode: fail[s.endpoint] });
    sent.push({ endpoint: s.endpoint, payload });
  };
  return { sent, sender };
};
const payload = { title: 'Le menu est prêt', body: 'Vote avant dimanche', url: '/semaine' };

describe('push', () => {
  it('sends to all subscriptions of members', async () => {
    await saveSubscription(db, fam.kid1.id, sub('https://push/1'));
    await saveSubscription(db, fam.kid1.id, sub('https://push/2'));
    await saveSubscription(db, fam.kid2.id, sub('https://push/3'));
    const { sent, sender } = recorder();
    const r = await notify(db, [fam.kid1.id], 'menuReady', payload, sender);
    expect(r).toEqual({ sent: 2, removed: 0 });
    expect(sent.map((s) => s.endpoint).sort()).toEqual(['https://push/1', 'https://push/2']);
    expect(JSON.parse(sent[0].payload)).toEqual(payload);
  });

  it('re-saving an endpoint moves it to the new member', async () => {
    await saveSubscription(db, fam.kid1.id, sub('https://push/1'));
    await saveSubscription(db, fam.kid2.id, sub('https://push/1'));
    const rows = await db.select().from(pushSubscriptions);
    expect(rows).toHaveLength(1);
    expect(rows[0].memberId).toBe(fam.kid2.id);
  });

  it('respects disabled category', async () => {
    await saveSubscription(db, fam.kid1.id, sub('https://push/1'));
    await setNotifyPrefs(db, fam.kid1.id, { tonight: false });
    const { sent, sender } = recorder();
    expect(await notify(db, [fam.kid1.id], 'tonight', payload, sender)).toEqual({ sent: 0, removed: 0 });
    expect(await notify(db, [fam.kid1.id], 'menuReady', payload, sender)).toEqual({ sent: 1, removed: 0 });
    expect(sent).toHaveLength(1);
  });

  it('removes subscription on 410 and continues', async () => {
    await saveSubscription(db, fam.kid1.id, sub('https://push/dead'));
    await saveSubscription(db, fam.kid2.id, sub('https://push/ok'));
    const { sent, sender } = recorder({ 'https://push/dead': 410 });
    const r = await notify(db, [fam.kid1.id, fam.kid2.id], 'menuReady', payload, sender);
    expect(r).toEqual({ sent: 1, removed: 1 });
    expect(sent.map((s) => s.endpoint)).toEqual(['https://push/ok']);
    expect((await db.select().from(pushSubscriptions)).map((s) => s.endpoint)).toEqual(['https://push/ok']);
  });

  it('keeps subscription on other errors', async () => {
    await saveSubscription(db, fam.kid1.id, sub('https://push/flaky'));
    const { sender } = recorder({ 'https://push/flaky': 500 });
    expect(await notify(db, [fam.kid1.id], 'menuReady', payload, sender)).toEqual({ sent: 0, removed: 0 });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1);
  });
});
