import Link from 'next/link';
import { Suspense } from 'react';
import { getDb } from '@/db/client';
import { BottomNav } from '@/components/BottomNav';
import { EnablePush } from '@/components/EnablePush';
import { NoIdentity } from '@/components/Screen';
import { Badge, kindBadge } from '@/components/ui/Badge';
import { DishPhoto } from '@/components/ui/DishPhoto';
import { GlassCard } from '@/components/ui/GlassCard';
import { MemberFaces } from '@/components/ui/MemberFaces';
import { VoteBar } from '@/components/ui/VoteBar';
import { formatLongDate } from '@/domain/format';
import { brusselsTime } from '@/domain/time';
import { getCurrentMember } from '@/services/identity';
import { getToday, type TodayMeal } from '@/services/week';
import { GenerateDraftButton } from './chef/GenerateDraftButton';

export default function TodayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen animate-pulse bg-ink" />}>
      <Today />
    </Suspense>
  );
}

/** Lunch until 14:00 when there is one, then dinner. */
function pickFocus(meals: TodayMeal[], now: Date): TodayMeal | undefined {
  const lunch = meals.find((m) => m.slot === 'lunch');
  const dinner = meals.find((m) => m.slot === 'dinner');
  return brusselsTime(now) < '14:00' ? (lunch ?? dinner) : (dinner ?? lunch);
}

async function Today() {
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  const now = new Date();
  const today = await getToday(getDb(), now, me);
  const focus = pickFocus(today.meals, now);
  const dish = focus?.dish ?? null;
  const badge = focus ? kindBadge(focus.kind) : null;

  return (
    <main className="relative min-h-screen overflow-hidden bg-ink text-white">
      <div className="fixed inset-0 mx-auto max-w-[520px]">
        {dish ? (
          <DishPhoto url={dish.photoUrl} name={dish.name} />
        ) : (
          <div className="relative h-full w-full bg-[radial-gradient(120%_70%_at_50%_25%,#6E3B22_0%,#3B2A20_45%,#1A130F_100%)]">
            <div className="absolute inset-x-0 top-[22%] flex justify-center text-[9rem] opacity-90 drop-shadow-[0_20px_40px_rgba(0,0,0,.45)]">
              🍽️
            </div>
          </div>
        )}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,.45)_0%,rgba(0,0,0,0)_28%,rgba(0,0,0,.05)_45%,rgba(0,0,0,.82)_100%)]" />
      </div>

      <header className="safe-top relative z-10 flex items-center justify-between px-5 text-[13px] font-semibold">
        <span>{formatLongDate(today.date)}</span>
        <span>Salut {me.name} 👋</span>
      </header>

      <div className="relative z-10 mx-auto mt-3 px-4">
        <EnablePush />
      </div>

      <section
        className="fixed inset-x-0 z-10 mx-auto flex max-w-[520px] flex-col gap-2.5 px-3"
        style={{ bottom: 'calc(5.25rem + env(safe-area-inset-bottom))' }}
      >
        <GlassCard>
          {focus && dish ? (
            <>
              <div className="text-[11px] uppercase tracking-[.14em] opacity-85">
                {focus.slot === 'lunch' ? 'Ce midi' : 'Ce soir'}
              </div>
              <h2 className="font-display mt-1 text-[28px] font-bold leading-[1.05]">{dish.name}</h2>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Badge kind="temps">⏱ {dish.prepMinutes} min</Badge>
                <Badge kind={dish.status === 'discovery' ? 'decouverte' : 'classique'} />
                {badge && <Badge kind={badge} />}
              </div>
              <div className="mt-3">
                <MemberFaces present={focus.present} absent={focus.absent} />
              </div>
              {dish.recipeUrl && (
                <a href={dish.recipeUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block text-[13px] font-semibold underline underline-offset-4">
                  Voir une recette ↗
                </a>
              )}
            </>
          ) : (
            <>
              <div className="text-[11px] uppercase tracking-[.14em] opacity-85">Aujourd’hui</div>
              <h2 className="font-display mt-1 text-[26px] font-bold leading-tight">
                {focus?.emptyReason ?? 'Pas de repas prévu 🌙'}
              </h2>
              {!today.votingWeek && me.role === 'boss' && (
                <div className="mt-3">
                  <GenerateDraftButton />
                </div>
              )}
            </>
          )}
          {today.tomorrow && (
            <div className="mt-3.5 flex items-center justify-between border-t border-white/25 pt-3 text-[13px]">
              <span>
                <span className="text-[11px] uppercase tracking-[.14em] opacity-85">Demain</span>&nbsp;{' '}
                {today.tomorrow.dish?.name ?? 'Pas de repas prévu'}
              </span>
              <Link href="/semaine" aria-label="Voir la semaine">
                →
              </Link>
            </div>
          )}
        </GlassCard>

        {today.votingWeek && (
          <VoteBar
            deadlineAt={today.votingWeek.deadlineAt}
            hasReacted={today.votingWeek.viewerHasReacted}
            href={today.votingWeek.status === 'preview' ? '/chef' : '/semaine'}
            title={today.votingWeek.status === 'preview' ? 'Brouillon à relire' : 'Semaine prochaine'}
          />
        )}
      </section>

      <BottomNav isBoss={me.role === 'boss'} />
    </main>
  );
}
