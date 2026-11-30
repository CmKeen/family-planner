import Link from 'next/link';
import { Suspense } from 'react';
import { getDb } from '@/db/client';
import { Card, Forbidden, NoIdentity, Screen, ScreenSkeleton } from '@/components/Screen';
import { Badge, kindBadge } from '@/components/ui/Badge';
import { DishPhoto } from '@/components/ui/DishPhoto';
import { formatDeadline, formatShortDate, SLOT_FR } from '@/domain/format';
import { fitsSlot } from '@/domain/planner';
import { loadCatalog } from '@/services/catalogue';
import { listPendingNotes, listWeekNotes } from '@/services/guidance';
import { getCurrentMember } from '@/services/identity';
import { getActiveWeekId, getPendingDecisions, getWeekView, NOBODY_HOME, type WeekMealView } from '@/services/week';
import { ChangeDish, DecisionButtons, WeekButtons } from './ChefControls';
import { GenerateDraftButton } from './GenerateDraftButton';

export default function ChefPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Chef />
    </Suspense>
  );
}

async function Chef() {
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  if (me.role !== 'boss') return <Forbidden isBoss={false} />;
  const db = getDb();
  const now = new Date();
  const weekId = await getActiveWeekId(db, now, me);
  const settingsLink = (
    <Link href="/chef/reglages" className="rounded-full bg-white px-3 py-2 text-[13px] font-bold shadow-sm">
      ⚙️ Réglages
    </Link>
  );
  const habitsLink = (
    <Link href="/chef/reglages#habitudes" className="mb-4 flex items-center justify-between rounded-[22px] bg-white p-4 font-semibold shadow-[0_2px_12px_rgba(43,33,26,.06)]">
      📌 Nos habitudes <span>→</span>
    </Link>
  );

  if (!weekId) {
    return (
      <Screen title="Chef" subtitle="Le menu de la semaine prochaine" isBoss action={settingsLink}>
        <Card className="mb-4">
          <p className="mb-3 text-[15px]">Le menu arrive tout seul au moment prévu dans les réglages. Tu peux aussi le préparer maintenant.</p>
          <GenerateDraftButton />
        </Card>
      </Screen>
    );
  }

  const view = await getWeekView(db, weekId, me.id);
  const { week } = view;
  const catalog = await loadCatalog(db, { forDate: week.startDate });
  const isDecision = (m: WeekMealView) => !!m.alternative || !!m.meal.alternativeReason?.startsWith(NOBODY_HOME);
  // Decisions from another week too (e.g. this week's meals after next week's draft exists).
  const pending = await getPendingDecisions(db, now);
  const otherWeekIds = [...new Set(pending.map((p) => p.weekId).filter((id) => id !== week.id))];
  const otherViews = await Promise.all(otherWeekIds.map((id) => getWeekView(db, id, me.id)));
  const pendingIds = new Set(pending.map((p) => p.mealId));
  const decisions = [
    ...otherViews.flatMap((v) => v.meals.filter((m) => pendingIds.has(m.meal.id) && isDecision(m))),
    ...view.meals.filter(isDecision),
  ];
  const total = view.meals.filter((m) => m.dish).length;

  return (
    <Screen
      title="Chef"
      subtitle={
        week.status === 'locked'
          ? `Semaine du ${formatShortDate(week.startDate)} · Menu validé ✅`
          : `Semaine du ${formatShortDate(week.startDate)} · avis jusqu’à ${formatDeadline(week.deadlineAt)}`
      }
      isBoss
      action={settingsLink}
    >
      <Card className="mb-4">
        <h2 className="mb-2 text-[13px] font-bold uppercase tracking-[.1em] text-ink-soft">Qui a réagi</h2>
        <ul className="grid grid-cols-2 gap-1.5 text-[14px]">
          {view.members.map((m) => {
            const reacted = view.meals.filter((x) => x.votes.some((v) => v.memberId === m.id)).length;
            return (
              <li key={m.id} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                <b>{m.name}</b>
                <span className="text-ink-soft">
                  {reacted}/{total}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      {decisions.length > 0 && (
        <section id="a-decider" className="mb-6">
          <h2 className="mb-2 px-1 font-display text-[22px] font-bold">À décider ({decisions.length})</h2>
          <div className="flex flex-col gap-3">
            {decisions.map(({ meal, dish, alternative, votes }) => (
              <Card key={meal.id}>
                <div data-chef-meal>
                  <div className="mb-2 text-[12px] font-bold uppercase tracking-[.1em] text-ink-soft">
                    {formatShortDate(meal.date)} · {SLOT_FR[meal.slot]} · {votes.filter((v) => v.value === 'down').length} 👎 /{' '}
                    {votes.filter((v) => v.value === 'up').length} 👍
                  </div>
                  <div className="mb-3 grid grid-cols-2 gap-2">
                    <div>
                      <div className="mb-1 h-24 overflow-hidden rounded-2xl">{dish && <DishPhoto url={dish.photoUrl} name={dish.name} variant="thumb" />}</div>
                      <div className="text-[11px] uppercase tracking-wide text-ink-soft">Prévu</div>
                      <div className="font-display text-[16px] font-semibold leading-tight">{dish?.name ?? '—'}</div>
                    </div>
                    <div>
                      <div className="mb-1 h-24 overflow-hidden rounded-2xl ring-2 ring-terracotta">
                        {alternative ? <DishPhoto url={alternative.photoUrl} name={alternative.name} variant="thumb" /> : <div className="grid h-full place-items-center bg-cream-deep text-3xl">🚪</div>}
                      </div>
                      <div className="text-[11px] uppercase tracking-wide text-terracotta">Proposé</div>
                      <div className="font-display text-[16px] font-semibold leading-tight">{alternative?.name ?? 'Pas de repas'}</div>
                    </div>
                  </div>
                  {meal.alternativeReason && <p className="mb-3 text-[13px] text-ink-soft">💡 {meal.alternativeReason}</p>}
                  <DecisionButtons mealId={meal.id} />
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="mb-6">
        <h2 className="mb-2 px-1 font-display text-[22px] font-bold">Toute la semaine</h2>
        <Card className="divide-y divide-ink/5 p-0">
          {view.meals.map(({ meal, dish, votes, comments }) => {
            const slot = { date: meal.date, weekday: 'mon' as const, slot: meal.slot, kind: meal.kind, presentMemberIds: [] };
            const options = catalog.filter((c) => fitsSlot(c, slot)).map((c) => ({ id: c.id, name: c.name }));
            const badge = kindBadge(meal.kind);
            return (
              <div key={meal.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold uppercase tracking-[.08em] text-ink-soft">
                    {formatShortDate(meal.date)} · {SLOT_FR[meal.slot]} {badge && <Badge kind={badge} tone="light" />}
                  </div>
                  <Link href={`/semaine/repas/${meal.id}`} className="block truncate font-semibold">
                    {dish?.name ?? meal.emptyReason ?? 'Pas de repas'}
                  </Link>
                  <div className="text-[12px] text-ink-soft">
                    {votes.filter((v) => v.value === 'up').length} 👍 · {votes.filter((v) => v.value === 'down').length} 👎
                    {comments.length > 0 && ` · 💬 ${comments.length}`}
                  </div>
                </div>
                <ChangeDish mealId={meal.id} currentId={meal.dishId} options={options} />
              </div>
            );
          })}
        </Card>
      </section>

      {habitsLink}

      {week.status === 'locked' ? (
        <p className="mb-4 rounded-[20px] bg-[#3E6B48] px-4 py-3 font-bold text-white">Menu validé ✅</p>
      ) : (
        <WeekButtons
          weekId={week.id}
          status={week.status}
          pendingCount={view.meals.filter(isDecision).length}
          notes={[...(await listWeekNotes(db, week.id)), ...(await listPendingNotes(db))].map((n) => ({
            id: n.id,
            authorName: n.authorName,
            text: n.text,
          }))}
        />
      )}
    </Screen>
  );
}
