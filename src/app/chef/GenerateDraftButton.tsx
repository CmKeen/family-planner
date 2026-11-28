'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { generateDraftAction } from '@/actions/boss';

export function GenerateDraftButton({ label = 'Préparer le menu de la semaine prochaine' }: { label?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await generateDraftAction();
          router.push('/chef');
        })
      }
      className="w-full rounded-2xl bg-terracotta px-4 py-3 text-[15px] font-bold text-white shadow-md transition active:scale-[.98] disabled:opacity-60"
    >
      {pending ? 'Le chef réfléchit… 🧑‍🍳' : `✨ ${label}`}
    </button>
  );
}
