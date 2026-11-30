import Link from 'next/link';
import { Suspense } from 'react';
import { getDb } from '@/db/client';
import { NoIdentity, Screen, ScreenSkeleton } from '@/components/Screen';
import { Badge, kindBadge } from '@/components/ui/Badge';
import { DishPhoto } from '@/components/ui/DishPhoto';
import { ReactionBar } from '@/components/ui/ReactionBar';
import { remainingToReview } from '@/domain/progress';
import { formatCountdown, formatDeadline, formatShortDate, SLOT_FR } from '@/domain/format';
import { getCurrentMember } from '@/services/identity';
import { getWeekTabs, getWeekView, type WeekView } from '@/services/week';
import { listPendingNotes } from '@/services/guidance';
import { GenerateDraftButton } from '../chef/GenerateDraftButton';
import { NotesCard } from './NotesCard';
import { EditMealSheet, type EditOption } from './EditMealSheet';
import { loadCatalog } from '@/services/catalogue';
import { dishes as dishesTable } from '@/db/schema';

export default function WeekPage({ searchParams }: PageProps<'/semaine'>) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Week searchParams={searchParams} />
    </Suspense>
  );
}

function WeekSwitch({ active }: { active: 'cette' | 'prochaine' }) {
  const tab = (key: 'cette' | 'prochaine', label: string) => (
    <Link
      href={`/semaine?semaine=${key}`}
      className={`flex-1 rounded-xl py-2 text-center ${active === key ? 'bg-white shadow-sm' : 'text-ink-soft'}`}
    >
      {label}
    </Link>
  );
  return (
    <div className="mb-4 flex rounded-2xl bg-cream-deep p-1 text-[14px] font-bold">
      {tab('cette', 'Cette semaine')}
      {tab('prochaine', 'Semaine prochaine')}
    </div>
  );
}

function StatusBanner({ view, now, meId }: { view: WeekView; now: Date; meId: string }) {
  const { week } = view;
  if (week.status === 'locked') {
    return (
      <div className="mb-4 rounded-[20px] bg-[#3E6B48] px-4 py-3 text-white">
        <b>Menu validé ✅</b>
        <div className="text-[13px] opacity-90">Plus de votes, mais tu peux toujours dire si tu ne seras pas là.</div>
      </div>
    );
  }
  if (week.status === 'preview') {
    return (
      <div className="mb-4 rounded-[20px] bg-ink px-4 py-3 text-cream">
        <b>Brouillon 👀</b>
        <div className="text-[13px] opacity-85">Visible par les parents seulement, jusqu’à ce qu’il soit envoyé.</div>
      </div>
    );
  }
  const remaining = remainingToReview(
    view.meals.map((m) => ({ hasDish: !!m.dish, voterIds: m.votes.map((v) => v.memberId), absentIds: m.absent.map((a) => a.memberId) })),
    meId,
  );
  if (remaining === 0) {
    return (
      <div className="mb-4 rounded-[20px] bg-[#3E6B48] px-4 py-3 text-white">
        <b>Tout est bon ✅</b>
        <div className="text-[13px] opacity-90">Tu peux encore changer d’avis jusqu’à {formatDeadline(week.deadlineAt)}</div>
      </div>
    );
  }
  return (
    <div className="mb-4 flex items-center justify-between rounded-[20px] bg-terracotta px-4 py-3 text-white">
      <div>
        <b>Donne ton avis</b>
        <div className="text-[13px] opacity-90">Avant {formatDeadline(week.deadlineAt)}</div>
        <div className="text-[13px] opacity-90">Encore {remaining} repas à voir</div>
      </div>
      <div className="font-display text-2xl font-bold">{formatCountdown(week.deadlineAt, now)}</div>
    </div>
  );
}

async function Week({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  const db = getDb();
  const now = new Date();
  const tabs = await getWeekTabs(db, now, me);
  const wanted = (await searchParams).semaine;
  const weekId =
    (wanted === 'cette' ? tabs.current : wanted === 'prochaine' ? tabs.next : null) ?? tabs.defaultId;
  const switcher =
    tabs.current && tabs.next ? <WeekSwitch active={weekId === tabs.current ? 'cette' : 'prochaine'} /> : null;
  const isBoss = me.role === 'boss';
  const notesCard = (
    <NotesCard
      notes={(await listPendingNotes(db)).map((n) => ({ id: n.id, authorId: n.authorId, authorName: n.authorName, text: n.text }))}
      meId={me.id}
      isBoss={isBoss}
    />
  );

  if (!weekId) {
    return (
      <Screen title="La semaine" isBoss={isBoss}>
        <p className="mb-4 text-ink-soft">Pas encore de menu. Il arrive automatiquement avant le week-end.</p>
        {isBoss && <GenerateDraftButton />}
        {notesCard}
      </Screen>
    );
  }

  const view = await getWeekView(db, weekId, me.id);
  let editOptions: EditOption[] = [];
  if (isBoss) {
    const [catalog, photos] = await Promise.all([
      loadCatalog(db, { forDate: view.week.startDate }),
      db.select({ id: dishesTable.id, photoUrl: dishesTable.photoUrl }).from(dishesTable),
    ]);
    editOptions = catalog
      .map((c) => ({ ...c, photoUrl: photos.find((p) => p.id === c.id)?.photoUrl ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  const weekMeals = view.meals.map(({ meal }) => ({ id: meal.id, date: meal.date, slot: meal.slot, dishId: meal.dishId }));
  const locked = view.week.status === 'locked';
  const nameOf = (id: string) => view.members.find((m) => m.id === id);
  let lastDate = '';

  return (
    <Screen title="La semaine" subtitle={`du ${formatShortDate(view.week.startDate)}`} isBoss={isBoss}>
      {switcher}
      <StatusBanner view={view} now={now} meId={me.id} />
      <div className="flex flex-col gap-4">
        {view.meals.map(({ meal, dish, votes, comments, absent, changedSinceViewerVoted, presentMemberIds, votableAfterLock }) => {
          const showDay = meal.date !== lastDate;
          lastDate = meal.date;
          const myVote = votes.find((v) => v.memberId === me.id)?.value ?? null;
          const amAbsent = absent.some((a) => a.memberId === me.id);
          const badge = kindBadge(meal.kind);
          return (
            <div key={meal.id}>
              {showDay && <h2 className="mb-2 mt-1 px-1 text-[13px] font-bold uppercase tracking-[.12em] text-ink-soft">{formatShortDate(meal.date)}</h2>}
              <article data-meal className="overflow-hidden rounded-[26px] bg-ink text-white shadow-[0_8px_30px_rgba(43,33,26,.18)]">
                <div className="relative h-44">
                  {dish ? (
                    <Link href={`/semaine/repas/${meal.id}`} aria-label={`Voir ${dish.name}`} className="absolute inset-0 z-[1]" />
                  ) : null}
                  {dish ? <DishPhoto url={dish.photoUrl} name={dish.name} /> : <div className="h-full bg-gradient-to-br from-[#4a3a2f] to-[#2B211A]" />}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30" />
                  <div className="pointer-events-none absolute left-3 top-3 flex gap-1.5">
                    <Badge kind="temps">{SLOT_FR[meal.slot]}</Badge>
                    {badge && <Badge kind={badge} />}
                    {dish?.status === 'discovery' && <Badge kind="decouverte" />}
                    {changedSinceViewerVoted && <Badge kind="modifie" />}
                  </div>
                  {isBoss && (
                    <EditMealSheet
                      meal={{ id: meal.id, date: meal.date, slot: meal.slot, kind: meal.kind, presentMemberIds }}
                      currentName={dish?.name ?? null}
                      options={editOptions}
                      weekMeals={weekMeals}
                    />
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3.5">
                    <h3 data-dish-name className="font-display text-[23px] font-bold leading-tight">
                      {dish?.name ?? meal.emptyReason ?? 'Pas de repas'}
                    </h3>
                    {dish && <div className="mt-0.5 text-[12px] opacity-85">⏱ {dish.prepMinutes} min</div>}
                  </div>
                </div>
                <div className="space-y-2.5 p-3">
                  {dish && (
                    <ReactionBar
                      mealId={meal.id}
                      date={meal.date}
                      slot={meal.slot}
                      myVote={myVote}
                      absent={amAbsent}
                      disabled={locked}
                      votesOpen={votableAfterLock}
                    />
                  )}
                  {dish && votableAfterLock && <p className="px-1 text-[12px] opacity-85">Plat changé après validation : ton 👍/👎 est juste pour info.</p>}
                  <div className="flex items-center justify-between px-1 text-[12px] opacity-85">
                    <span className="flex flex-wrap gap-2">
                      {votes.map((v) => (
                        <span key={v.memberId}>
                          {v.value === 'up' ? '👍' : '👎'} {nameOf(v.memberId)?.name}
                        </span>
                      ))}
                      {absent.map((a) => (
                        <span key={a.memberId}>🚫 {nameOf(a.memberId)?.name}</span>
                      ))}
                    </span>
                    {comments.length > 0 && (
                      <Link href={`/semaine/repas/${meal.id}`} className="shrink-0 font-semibold underline underline-offset-2">
                        💬 {comments.length}
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            </div>
          );
        })}
      </div>
      {notesCard}
    </Screen>
  );
}
