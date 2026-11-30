'use client';

import { useState, useTransition } from 'react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import {
  acceptAlternativeAction,
  dismissAlternativeAction,
  lockWeekAction,
  regenerateWeekAction,
  releaseWeekAction,
  setMealDishAction,
} from '@/actions/boss';

const primary =
  'rounded-2xl bg-terracotta px-4 py-2.5 text-[14px] font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-50';
const secondary =
  'rounded-2xl bg-cream-deep px-4 py-2.5 text-[14px] font-bold text-ink transition active:scale-95 disabled:opacity-50';

export function DecisionButtons({ mealId }: { mealId: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-2">
      <button type="button" disabled={pending} className={primary} onClick={() => start(() => acceptAlternativeAction(mealId))}>
        Choisir
      </button>
      <button type="button" disabled={pending} className={secondary} onClick={() => start(() => dismissAlternativeAction(mealId))}>
        Garder l’original
      </button>
    </div>
  );
}

export function ChangeDish({
  mealId,
  currentId,
  options,
}: {
  mealId: string;
  currentId: string | null;
  options: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Changer le plat"
      disabled={pending}
      value={currentId ?? ''}
      onChange={(e) => start(() => setMealDishAction(mealId, e.target.value || null))}
      className="max-w-[46%] truncate rounded-xl border border-ink/10 bg-cream px-2 py-1.5 text-[13px] font-semibold"
    >
      <option value="">— Pas de repas —</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

export function WeekButtons({ weekId, status, pendingCount }: { weekId: string; status: 'preview' | 'open' | 'locked'; pendingCount: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmLock, setConfirmLock] = useState(false);
  if (status === 'locked') return null;
  return (
    <div className="flex flex-col gap-2">
      {status === 'preview' && (
        <button type="button" disabled={pending} className={`${secondary} py-3.5`} onClick={() => start(() => releaseWeekAction(weekId))}>
          📣 Envoyer le menu à la famille
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        className={`${primary} py-3.5 text-[16px]`}
        onClick={() => (pendingCount > 0 ? setConfirmLock(true) : start(() => lockWeekAction(weekId)))}
      >
        {pending ? '…' : '✅ Valider la semaine'}
      </button>
      <BottomSheet
        open={confirmLock}
        onClose={() => setConfirmLock(false)}
        title={`Il reste ${pendingCount} proposition${pendingCount > 1 ? 's' : ''} en attente`}
      >
        <p className="mb-4 text-[15px]">On garde les plats prévus ?</p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={pending}
            className={`${primary} py-3`}
            onClick={() =>
              start(async () => {
                await lockWeekAction(weekId);
                setConfirmLock(false);
              })
            }
          >
            Garder les plats prévus et valider
          </button>
          <button
            type="button"
            className={`${secondary} py-3`}
            onClick={() => {
              setConfirmLock(false);
              document.getElementById('a-decider')?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            Voir les propositions
          </button>
        </div>
      </BottomSheet>
      <button
        type="button"
        disabled={pending}
        className="py-2 text-[13px] font-semibold text-ink-soft underline underline-offset-4"
        onClick={() => {
          if (!window.confirm('Refaire tout le menu ? Les avis déjà donnés seront effacés.')) return;
          start(async () => {
            const r = await regenerateWeekAction(weekId);
            setError(r.ok ? null : r.error);
          });
        }}
      >
        🔄 Refaire le menu
      </button>
      {error && <p className="rounded-xl bg-white px-3 py-2 text-[14px] font-semibold text-terracotta shadow-sm">{error}</p>}
    </div>
  );
}
