import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { members, weeks } from '@/db/schema';
import { formatDeadline } from '@/domain/format';
import { notify, webPushSender, type Sender } from './push';

export { formatDeadline } from '@/domain/format';

async function memberIds(db: Db, role?: 'boss'): Promise<string[]> {
  const rows = role ? await db.select().from(members).where(eq(members.role, role)) : await db.select().from(members);
  return rows.map((m) => m.id);
}

export async function notifyMenuReady(db: Db, weekId: string, sender: Sender = webPushSender) {
  const [w] = await db.select().from(weeks).where(eq(weeks.id, weekId));
  if (!w) return;
  if (w.status === 'preview') {
    await notify(
      db,
      await memberIds(db, 'boss'),
      'boss',
      { title: 'Brouillon du menu prêt 👀', body: 'Jette un œil avant de l’envoyer à la famille', url: '/chef' },
      sender,
    );
    return;
  }
  await notify(
    db,
    await memberIds(db),
    'menuReady',
    {
      title: 'Le menu de la semaine prochaine est prêt 🍽️',
      body: `Ton avis avant ${formatDeadline(w.deadlineAt)}`,
      url: '/semaine',
    },
    sender,
  );
}

export async function notifyWeekLocked(db: Db, weekId: string, sender: Sender = webPushSender) {
  const [w] = await db.select().from(weeks).where(eq(weeks.id, weekId));
  if (!w) return;
  await notify(
    db,
    await memberIds(db),
    'menuReady',
    { title: 'Menu validé ✅', body: 'Le menu de la semaine est fixé. Bon appétit !', url: '/semaine' },
    sender,
  );
}

export async function notifyBosses(db: Db, title: string, body: string, url = '/chef', sender: Sender = webPushSender) {
  await notify(db, await memberIds(db, 'boss'), 'boss', { title, body, url }, sender);
}
