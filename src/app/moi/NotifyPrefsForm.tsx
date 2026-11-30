'use client';

import { useOptimistic, useTransition } from 'react';
import { setNotifyPrefsAction } from '@/actions/me';
import type { NotifyPrefs } from '@/db/schema';

const LABELS: { key: keyof NotifyPrefs; label: string; bossOnly?: boolean }[] = [
  { key: 'menuReady', label: 'Le menu est prêt / validé' },
  { key: 'reminder', label: 'Rappel avant l’heure limite' },
  { key: 'tonight', label: '« Ce soir : … »' },
  { key: 'discovery', label: '« On garde cette découverte ? »' },
  { key: 'boss', label: 'Décisions à prendre (parents)', bossOnly: true },
  { key: 'menuChanges', label: 'Changements du menu' },
];

export function NotifyPrefsForm({ prefs, isBoss }: { prefs: NotifyPrefs; isBoss: boolean }) {
  const [value, setValue] = useOptimistic(prefs);
  const [, start] = useTransition();
  return (
    <ul className="divide-y divide-ink/5">
      {LABELS.filter((l) => isBoss || !l.bossOnly).map((l) => (
        <li key={l.key}>
          <label className="flex items-center justify-between py-3 text-[15px]">
            {l.label}
            <input
              type="checkbox"
              className="h-5 w-5 accent-[#B5562F]"
              checked={value[l.key]}
              onChange={(e) =>
                start(async () => {
                  setValue({ ...value, [l.key]: e.target.checked });
                  await setNotifyPrefsAction({ [l.key]: e.target.checked });
                })
              }
            />
          </label>
        </li>
      ))}
    </ul>
  );
}
