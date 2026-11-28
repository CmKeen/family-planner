'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { generateDraftAction } from '@/actions/boss';

export function GenerateDraftButton({ label = 'Préparer le menu de la semaine prochaine' }: { label?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <>
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await generateDraftAction();
          if (r.ok) router.push('/chef');
          else setError(r.error);
        })
      }
      className="w-full rounded-2xl bg-terracotta px-4 py-3 text-[15px] font-bold text-white shadow-md transition active:scale-[.98] disabled:opacity-60"
    >
      {pending ? 'Le chef réfléchit… 🧑‍🍳' : `✨ ${label}`}
    </button>
    {error && <p className="mt-2 rounded-xl bg-white px-3 py-2 text-[14px] font-semibold text-terracotta shadow-sm">{error}</p>}
    </>
  );
}
