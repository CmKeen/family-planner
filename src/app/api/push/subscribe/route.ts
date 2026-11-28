import { z } from 'zod';
import { getDb } from '@/db/client';
import { getCurrentMember } from '@/services/identity';
import { saveSubscription } from '@/services/push';

const Body = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

export async function POST(request: Request) {
  const me = await getCurrentMember();
  if (!me) return Response.json({ error: 'Non identifié' }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Abonnement invalide' }, { status: 400 });
  await saveSubscription(getDb(), me.id, parsed.data);
  return Response.json({ ok: true });
}

/** The public VAPID key, needed by the browser to subscribe. */
export async function GET() {
  return Response.json({ publicKey: process.env.VAPID_PUBLIC_KEY ?? null });
}
