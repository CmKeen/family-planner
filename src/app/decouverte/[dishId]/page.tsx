import { Suspense } from 'react';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { dishes, members } from '@/db/schema';
import { Card, NoIdentity, Screen, ScreenSkeleton } from '@/components/Screen';
import { DishPhoto } from '@/components/ui/DishPhoto';
import { getDiscoveryFeedback } from '@/services/catalogue';
import { getCurrentMember } from '@/services/identity';
import { KeepButtons, MakeClassic } from './DiscoveryButtons';

export default function DiscoveryPage({ params }: PageProps<'/decouverte/[dishId]'>) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Discovery params={params} />
    </Suspense>
  );
}

async function Discovery({ params }: { params: Promise<{ dishId: string }> }) {
  const { dishId } = await params;
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  const db = getDb();
  const isBoss = me.role === 'boss';
  const [dish] = await db.select().from(dishes).where(eq(dishes.id, dishId));
  if (!dish) {
    return (
      <Screen title="Plat introuvable" isBoss={isBoss}>
        <p className="text-ink-soft">Ce plat n’existe plus.</p>
      </Screen>
    );
  }
  const [feedback, family] = await Promise.all([getDiscoveryFeedback(db, dishId), db.select().from(members).orderBy(asc(members.createdAt))]);
  const mine = feedback.find((f) => f.memberId === me.id)?.keep ?? null;

  return (
    <Screen title="On le garde ?" subtitle="Une découverte de la semaine" isBoss={isBoss}>
      <div className="relative mb-4 h-64 overflow-hidden rounded-[26px] bg-ink">
        <DishPhoto url={dish.photoUrl} name={dish.name} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
        <h2 className="font-display absolute bottom-4 left-4 right-4 text-[28px] font-bold leading-tight text-white">{dish.name}</h2>
      </div>
      {dish.status === 'classic' ? (
        <p className="mb-4 rounded-[20px] bg-[#3E6B48] px-4 py-3 font-bold text-white">❤️ C’est devenu un de nos classiques !</p>
      ) : (
        <>
          <p className="mb-3 text-[15px]">Est-ce que ce plat mérite une place dans nos classiques ?</p>
          <KeepButtons dishId={dish.id} mine={mine} />
        </>
      )}
      {isBoss && (
        <Card className="mt-5 space-y-3">
          <h3 className="text-[13px] font-bold uppercase tracking-[.1em] text-ink-soft">Avis de la famille</h3>
          <ul className="space-y-1 text-[15px]">
            {family.map((m) => {
              const f = feedback.find((x) => x.memberId === m.id);
              return (
                <li key={m.id}>
                  <b>{m.name}</b> : {f === undefined ? 'pas encore répondu' : f.keep ? '😋 on le garde' : '🙅 non merci'}
                </li>
              );
            })}
          </ul>
          {dish.status === 'discovery' && <MakeClassic dishId={dish.id} />}
        </Card>
      )}
    </Screen>
  );
}
