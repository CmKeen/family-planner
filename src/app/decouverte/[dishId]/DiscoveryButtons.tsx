'use client';

import { useOptimistic, useTransition } from 'react';
import { discoveryFeedbackAction, makeClassicAction } from '@/actions/discovery';

export function KeepButtons({ dishId, mine }: { dishId: string; mine: boolean | null }) {
  const [value, setValue] = useOptimistic(mine);
  const [, start] = useTransition();
  const answer = (keep: boolean) =>
    start(async () => {
      setValue(keep);
      await discoveryFeedbackAction(dishId, keep);
    });
  const style = (on: boolean) =>
    `flex-1 rounded-2xl py-4 text-[17px] font-bold transition active:scale-95 ${on ? 'bg-terracotta text-white shadow-md' : 'bg-white text-ink shadow-sm'}`;
  return (
    <div className="flex gap-3">
      <button type="button" aria-pressed={value === true} onClick={() => answer(true)} className={style(value === true)}>
        😋 Oui, on le garde
      </button>
      <button type="button" aria-pressed={value === false} onClick={() => answer(false)} className={style(value === false)}>
        🙅 Non merci
      </button>
    </div>
  );
}

export function MakeClassic({ dishId }: { dishId: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => makeClassicAction(dishId))}
      className="w-full rounded-2xl bg-ink py-3 font-bold text-cream disabled:opacity-60"
    >
      ❤️ En faire un classique
    </button>
  );
}
