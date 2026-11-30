import Link from 'next/link';
import { Suspense } from 'react';
import { getDb } from '@/db/client';
import { NoIdentity, Screen, ScreenSkeleton } from '@/components/Screen';
import { Badge, kindBadge } from '@/components/ui/Badge';
import { DishPhoto } from '@/components/ui/DishPhoto';
import { ReactionBar } from '@/components/ui/ReactionBar';
import { formatLongDate, SLOT_FR } from '@/domain/format';
import { loadCatalog } from '@/services/catalogue';
import { getCurrentMember } from '@/services/identity';
import { getWeekView } from '@/services/week';
import { meals } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { CommentForm, SuggestForm } from './MealForms';

export default function MealPage({ params }: PageProps<'/semaine/repas/[mealId]'>) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Meal params={params} />
    </Suspense>
  );
}

async function Meal({ params }: { params: Promise<{ mealId: string }> }) {
  const { mealId } = await params;
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  const db = getDb();
  const [row] = await db.select().from(meals).where(eq(meals.id, mealId));
  const isBoss = me.role === 'boss';
  if (!row) {
    return (
      <Screen title="Repas introuvable" isBoss={isBoss}>
        <Link href="/semaine" className="underline">
          Retour à la semaine
        </Link>
      </Screen>
    );
  }
  const view = await getWeekView(db, row.weekId, me.id);
  const item = view.meals.find((m) => m.meal.id === mealId)!;
  const { meal, dish, comments, votes, absent, votableAfterLock } = item;
  const locked = view.week.status === 'locked';
  const catalog = await loadCatalog(db, { forDate: view.week.startDate });
  const nameOf = (id: string) => view.members.find((m) => m.id === id)?.name ?? '?';
  const badge = kindBadge(meal.kind);

  return (
    <Screen
      title={dish?.name ?? 'Pas de repas'}
      subtitle={`${formatLongDate(meal.date)} · ${SLOT_FR[meal.slot]}`}
      isBoss={isBoss}
      action={
        <Link href="/semaine" className="rounded-full bg-white px-3 py-2 text-[13px] font-bold shadow-sm">
          ← Semaine
        </Link>
      }
    >
      <div className="relative mb-4 h-56 overflow-hidden rounded-[26px] bg-ink">
        {dish ? <DishPhoto url={dish.photoUrl} name={dish.name} /> : null}
        <div className="absolute left-3 top-3 flex gap-1.5">
          {badge && <Badge kind={badge} />}
          {dish?.status === 'discovery' && <Badge kind="decouverte" />}
          {dish && <Badge kind="temps">⏱ {dish.prepMinutes} min</Badge>}
        </div>
      </div>

      {dish?.description && <p className="mb-3 text-[15px] leading-relaxed">{dish.description}</p>}
      {dish?.recipeUrl && (
        <a href={dish.recipeUrl} target="_blank" rel="noreferrer" className="mb-4 inline-block font-semibold text-terracotta underline underline-offset-4">
          Voir une recette ↗
        </a>
      )}

      {dish && (
        <div className="mb-5 rounded-[22px] bg-ink p-3">
          <ReactionBar
            mealId={meal.id}
            date={meal.date}
            slot={meal.slot}
            myVote={votes.find((v) => v.memberId === me.id)?.value ?? null}
            absent={absent.some((a) => a.memberId === me.id)}
            disabled={locked}
            votesOpen={votableAfterLock}
          />
          {votableAfterLock && <p className="mt-2 px-1 text-[12px] text-white/85">Plat changé après validation : ton 👍/👎 est juste pour info.</p>}
        </div>
      )}

      {!locked && (
        <div className="mb-6">
          <SuggestForm mealId={meal.id} dishNames={catalog.map((c) => c.name)} />
        </div>
      )}

      <h2 className="mb-2 text-[13px] font-bold uppercase tracking-[.1em] text-ink-soft">Avis de la famille</h2>
      <ul className="mb-3 space-y-2">
        {votes.map((v) => (
          <li key={v.memberId} className="text-[14px]">
            {v.value === 'up' ? '👍' : '👎'} <b>{nameOf(v.memberId)}</b>
          </li>
        ))}
        {comments.map((c) => (
          <li key={c.id} className="rounded-2xl bg-white px-3 py-2 text-[14px] shadow-sm">
            {c.beforeChange && <span className="mb-0.5 block text-[11px] font-bold uppercase tracking-wide text-ink-soft">Sur l’ancien plat</span>}
            <b>{nameOf(c.memberId)}</b> {c.kind === 'suggestion' ? 'propose ' : ': '}
            {c.kind === 'suggestion' ? <i>« {c.text} »</i> : c.text}
          </li>
        ))}
        {votes.length === 0 && comments.length === 0 && <li className="text-[14px] text-ink-soft">Pas encore d’avis.</li>}
      </ul>
      {!locked && <CommentForm mealId={meal.id} />}
    </Screen>
  );
}
