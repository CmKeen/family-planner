'use client';

import { useOptimistic, useTransition } from 'react';
import { setAbsenceAction, setBusyEveningAction } from '@/actions/absences';
import type { Slot } from '@/domain/types';

export function AbsenceToggle({ date, slot, label, absent }: { date: string; slot: Slot; label: string; absent: boolean }) {
  const [on, setOn] = useOptimistic(absent);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() =>
        start(async () => {
          let note: string | undefined;
          if (!on) note = window.prompt('Une raison ? (facultatif)', '') ?? undefined;
          setOn(!on);
          await setAbsenceAction(date, slot, !on, note);
        })
      }
      className={`rounded-xl px-3 py-2 text-[13px] font-bold transition active:scale-95 ${on ? 'bg-ink text-cream' : 'bg-cream text-ink'}`}
    >
      {on ? `🚫 ${label}` : label}
    </button>
  );
}

export function BusyToggle({ date, busy }: { date: string; busy: boolean }) {
  const [on, setOn] = useOptimistic(busy);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() =>
        start(async () => {
          setOn(!on);
          await setBusyEveningAction(date, !on);
        })
      }
      className={`rounded-xl px-3 py-2 text-[13px] font-bold transition active:scale-95 ${on ? 'bg-terracotta text-white' : 'bg-cream text-ink'}`}
    >
      {on ? '⚡ Soirée chargée' : 'Soirée chargée ?'}
    </button>
  );
}
