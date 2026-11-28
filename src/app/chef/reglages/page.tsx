import Link from 'next/link';
import { Suspense } from 'react';
import { asc } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { members } from '@/db/schema';
import { Card, Forbidden, NoIdentity, Screen, ScreenSkeleton } from '@/components/Screen';
import { getCurrentMember } from '@/services/identity';
import { getSettings } from '@/services/settings';
import { MemberLink, SettingsForm } from './SettingsForm';

export default function SettingsPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <SettingsScreen />
    </Suspense>
  );
}

async function SettingsScreen() {
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  if (me.role !== 'boss') return <Forbidden isBoss={false} />;
  const db = getDb();
  const [settings, family] = await Promise.all([getSettings(db), db.select().from(members).orderBy(asc(members.createdAt))]);
  return (
    <Screen
      title="Réglages"
      isBoss
      action={
        <Link href="/chef" className="rounded-full bg-white px-3 py-2 text-[13px] font-bold shadow-sm">
          ← Chef
        </Link>
      }
    >
      <Link href="/moi" className="mb-4 flex items-center justify-between rounded-[22px] bg-white p-4 font-semibold shadow-[0_2px_12px_rgba(43,33,26,.06)]">
        🔔 Mes notifications <span>→</span>
      </Link>
      <SettingsForm initial={settings} />
      <Card className="mt-4">
        <h2 className="mb-1 text-[13px] font-bold uppercase tracking-[.08em] text-ink-soft">Liens de la famille</h2>
        <p className="mb-2 text-[13px] text-ink-soft">Un téléphone perdu ? Crée un nouveau lien, l’ancien arrête de marcher.</p>
        <div className="divide-y divide-ink/5">
          {family.map((m) => (
            <MemberLink key={m.id} memberId={m.id} name={m.name} />
          ))}
        </div>
      </Card>
    </Screen>
  );
}
