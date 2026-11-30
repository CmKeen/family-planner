'use client';

import Link from 'next/link';
import { useOptimistic, useTransition } from 'react';
import { setAbsenceAction } from '@/actions/absences';
import { voteAction } from '@/actions/week';
import type { Slot } from '@/domain/types';

type Vote = 'up' | 'down' | null;

/** One-tap reactions on a meal: 👍 👎, then comment / suggest / "I won't be home". */
export function ReactionBar({
  mealId,
  date,
  slot,
  myVote,
  absent,
  disabled,
  votesOpen = false,
  tone = 'dark',
}: {
  mealId: string;
  date: string;
  slot: Slot;
  myVote: Vote;
  absent: boolean;
  disabled: boolean;
  /** Keeps 👍/👎 usable on a closed week (a meal changed after the lock: vote for information only). */
  votesOpen?: boolean;
  tone?: 'dark' | 'light';
}) {
  const [pending, start] = useTransition();
  const [vote, setVote] = useOptimistic(myVote);
  const [away, setAway] = useOptimistic(absent);

  const castVote = (value: 'up' | 'down') =>
    start(async () => {
      const next = vote === value ? null : value;
      setVote(next);
      await voteAction(mealId, next);
    });

  const toggleAbsent = () =>
    start(async () => {
      setAway(!away);
      await setAbsenceAction(date, slot, !away);
    });

  const base =
    tone === 'dark'
      ? 'bg-white/12 text-white border-white/15'
      : 'bg-white text-ink border-ink/10 shadow-sm';
  const on = 'bg-cream text-ink border-cream';
  const btn = `flex flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl border py-2 text-xl transition active:scale-95 disabled:opacity-40`;
  const label = 'text-[10px] font-semibold tracking-wide opacity-80';

  return (
    <div className="flex gap-2" aria-busy={pending}>
      <button
        type="button"
        aria-pressed={vote === 'up'}
        disabled={disabled && !votesOpen}
        onClick={() => castVote('up')}
        className={`${btn} ${vote === 'up' ? on : base}`}
      >
        👍<span className={label}>J&apos;aime</span>
      </button>
      <button
        type="button"
        aria-pressed={vote === 'down'}
        disabled={disabled && !votesOpen}
        onClick={() => castVote('down')}
        className={`${btn} ${vote === 'down' ? on : base}`}
      >
        👎<span className={label}>Bof</span>
      </button>
      <Link
        href={`/semaine/repas/${mealId}`}
        aria-disabled={disabled}
        className={`${btn} ${base} ${disabled ? 'pointer-events-none opacity-40' : ''}`}
      >
        💬<span className={label}>Avis</span>
      </Link>
      <Link
        href={`/semaine/repas/${mealId}#proposer`}
        aria-disabled={disabled}
        className={`${btn} ${base} ${disabled ? 'pointer-events-none opacity-40' : ''}`}
      >
        🔄<span className={label}>Autre</span>
      </Link>
      <button
        type="button"
        aria-pressed={away}
        onClick={toggleAbsent}
        className={`${btn} ${away ? on : base}`}
      >
        🚫<span className={label}>{away ? 'Absent' : 'Pas là'}</span>
      </button>
    </div>
  );
}
