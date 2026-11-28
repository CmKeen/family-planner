import { timingSafeEqual } from 'node:crypto';
import { getDb } from '@/db/client';
import { appAi } from '@/services/app';
import { webPushSender } from '@/services/push';
import { runTick } from '@/services/tick';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get('authorization') ?? '';
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Called every 15 minutes by an external scheduler (and daily by Vercel cron as a backup). */
export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const db = getDb();
  const actions = await runTick(db, { ai: await appAi(db), sender: webPushSender }, new Date());
  return Response.json({ actions });
}
