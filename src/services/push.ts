import { eq, inArray } from 'drizzle-orm';
import { sendNotification, setVapidDetails } from 'web-push';
import type { Db } from '@/db/client';
import { DEFAULT_NOTIFY_PREFS, members, pushSubscriptions, type NotifyPrefs } from '@/db/schema';
import { log } from '@/lib/log';

export type NotifyCategory = keyof NotifyPrefs;
export type PushPayload = { title: string; body: string; url: string };
export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } };
/** Sends one push. Rejects with an error carrying `statusCode` on failure. */
export type Sender = (sub: PushSub, payload: string) => Promise<void>;

let vapidReady = false;

export const webPushSender: Sender = async (sub, payload) => {
  if (!vapidReady) {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) throw Object.assign(new Error('VAPID keys missing'), { statusCode: 0 });
    setVapidDetails(VAPID_SUBJECT || 'mailto:menu@example.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    vapidReady = true;
  }
  await sendNotification(sub, payload, { TTL: 12 * 3600 });
};

export async function saveSubscription(db: Db, memberId: string, sub: PushSub): Promise<void> {
  await db
    .insert(pushSubscriptions)
    .values({ memberId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { memberId, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    });
}

export async function setNotifyPrefs(db: Db, memberId: string, prefs: Partial<NotifyPrefs>): Promise<NotifyPrefs> {
  const [m] = await db.select().from(members).where(eq(members.id, memberId));
  const next = { ...DEFAULT_NOTIFY_PREFS, ...m?.notifyPrefs, ...prefs };
  await db.update(members).set({ notifyPrefs: next }).where(eq(members.id, memberId));
  return next;
}

export async function notify(
  db: Db,
  memberIds: string[],
  category: NotifyCategory,
  payload: PushPayload,
  sender: Sender = webPushSender,
): Promise<{ sent: number; removed: number }> {
  if (memberIds.length === 0) return { sent: 0, removed: 0 };
  const memberRows = await db.select().from(members).where(inArray(members.id, memberIds));
  const allowed = memberRows.filter((m) => ({ ...DEFAULT_NOTIFY_PREFS, ...m.notifyPrefs })[category]).map((m) => m.id);
  if (allowed.length === 0) return { sent: 0, removed: 0 };

  const subs = await db.select().from(pushSubscriptions).where(inArray(pushSubscriptions.memberId, allowed));
  const body = JSON.stringify(payload);
  let sent = 0;
  let removed = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body);
        sent++;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
          removed++;
        } else {
          log.warn('Push failed', { status, memberId: s.memberId, error: String(error) });
        }
      }
    }),
  );
  return { sent, removed };
}
