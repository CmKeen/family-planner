import Link from 'next/link';
import { Suspense } from 'react';
import { asc, eq, ne } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { dishes, dishOpinions, members } from '@/db/schema';
import { Card, NoIdentity, Screen, ScreenSkeleton } from '@/components/Screen';
import { DishPhoto } from '@/components/ui/DishPhoto';
import { formatShortDate } from '@/domain/format';
import { getDiscoveryStates } from '@/services/catalogue';
import { getCurrentMember } from '@/services/identity';
import { AddDishes, BossDishTools, OpinionButtons, SuggestDiscoveries } from './CatalogueControls';

const CATEGORY_ICON = { meat: '🥩', dairy: '🧀', parve: '🥕' } as const;

export default function CataloguePage({ searchParams }: PageProps<'/catalogue'>) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Catalogue searchParams={searchParams} />
    </Suspense>
  );
}

async function Catalogue({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  const tab = (await searchParams).tab === 'decouvertes' ? 'discovery' : 'classic';
  const db = getDb();
  const isBoss = me.role === 'boss';
  const [rows, mine, states, family] = await Promise.all([
    db.select().from(dishes).where(ne(dishes.status, 'archived')).orderBy(asc(dishes.name)),
    db.select().from(dishOpinions).where(eq(dishOpinions.memberId, me.id)),
    getDiscoveryStates(db),
    db.select({ id: members.id }).from(members),
  ]);
  const shown = rows.filter((d) => d.status === tab);
  const counts = { classic: rows.filter((d) => d.status === 'classic').length, discovery: rows.filter((d) => d.status === 'discovery').length };
  const opinionOf = (id: string) => mine.find((o) => o.dishId === id)?.value ?? null;

  return (
    <Screen title="Nos plats" subtitle="Dis ce que tu aimes : le menu s’en sert" isBoss={isBoss}>
      <div className="mb-4 flex rounded-2xl bg-cream-deep p-1 text-[14px] font-bold">
        <Link href="/catalogue" className={`flex-1 rounded-xl py-2 text-center ${tab === 'classic' ? 'bg-white shadow-sm' : 'text-ink-soft'}`}>
          ❤️ Classiques ({counts.classic})
        </Link>
        <Link
          href="/catalogue?tab=decouvertes"
          className={`flex-1 rounded-xl py-2 text-center ${tab === 'discovery' ? 'bg-white shadow-sm' : 'text-ink-soft'}`}
        >
          ✨ Découvertes ({counts.discovery})
        </Link>
      </div>

      <p className="mb-4 px-1 text-[13px] text-ink-soft">
        ❤️ 👍 👎 : dis ce que tu aimes, le menu s’en sert pour choisir. Ce n’est pas un vote sur la semaine.
      </p>

      {tab === 'discovery' && (
        <Card className="mb-4 text-[14px] leading-relaxed">
          Les découvertes, ce sont des plats nouveaux. Le menu en glisse 1 ou 2 par semaine. Après l’avoir mangé, chacun dit
          s’il faut le garder, et les parents décident s’il devient un classique.
        </Card>
      )}

      <Card className="mb-5 space-y-3">
        <AddDishes isBoss={isBoss} status={tab} />
        {isBoss && tab === 'discovery' && <SuggestDiscoveries />}
      </Card>

      {shown.length === 0 && (
        <p className="px-1 text-ink-soft">
          {tab === 'classic' ? 'Ajoutez vos plats habituels ci-dessus pour commencer.' : 'Pas encore de découvertes.'}
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {shown.map((d) => (
          <li key={d.id}>
            <Card className="flex gap-3 p-3">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl">
                <DishPhoto url={d.photoUrl} name={d.name} variant="thumb" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-[17px] font-semibold leading-tight">{d.name}</h3>
                  <span title="Catégorie casher">{CATEGORY_ICON[d.kosherCategory]}</span>
                </div>
                <div className="mb-2 text-[12px] text-ink-soft">
                  ⏱ {d.prepMinutes} min{d.description ? ` · ${d.description}` : ''}
                </div>
                {d.status === 'discovery' && (
                  <div className="mb-2 text-[12px] font-semibold text-terracotta-dark">
                    {(() => {
                      const st = states.get(d.id);
                      return st?.firstEatenOn
                        ? `Goûté le ${formatShortDate(st.firstEatenOn)}, ${st.keepCount} sur ${family.length} veulent le garder`
                        : 'Pas encore goûté';
                    })()}
                  </div>
                )}
                {d.needsReview && (
                  <div className="mb-2 rounded-xl bg-terracotta/10 px-2 py-1 text-[12px] font-semibold text-terracotta-dark">
                    ⚠️ À vérifier par un parent (catégorie casher, temps) avant d’être proposé
                  </div>
                )}
                <OpinionButtons dishId={d.id} mine={opinionOf(d.id)} />
                {isBoss && <BossDishTools key={`${d.id}-${d.name}-${d.description}-${d.photoUrl}`} dish={d} />}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </Screen>
  );
}
