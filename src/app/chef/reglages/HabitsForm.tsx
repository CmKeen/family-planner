'use client';

import { useState, useTransition } from 'react';
import { saveHabitAction } from '@/actions/guidance';
import type { Slot, Weekday } from '@/domain/types';

export type HabitRow = {
  weekday: Weekday;
  slot: Slot;
  label: string;
  text: string;
  pinnedDishId: string | null;
  pinIgnored: boolean;
};

function HabitLine({ row, dishes }: { row: HabitRow; dishes: { id: string; name: string }[] }) {
  const [text, setText] = useState(row.text);
  const [pinned, setPinned] = useState(row.pinnedDishId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const save = (nextText: string, nextPinned: string) =>
    start(async () => {
      const r = await saveHabitAction({ weekday: row.weekday, slot: row.slot, text: nextText, pinnedDishId: nextPinned || null });
      setError(r.ok ? null : r.error);
      setSaved(r.ok);
    });

  return (
    <div className="space-y-1.5 py-3">
      <div className="flex items-center justify-between">
        <b className="text-[15px]">{row.label}</b>
        {pending ? <span className="text-[12px] text-ink-soft">…</span> : saved && <span className="text-[12px] text-[#3E6B48]">Enregistré ✅</span>}
      </div>
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
        onBlur={() => text !== row.text && save(text, pinned)}
        maxLength={200}
        placeholder="Ex. soirée fun : pizza ou pâtes"
        className="w-full rounded-xl bg-cream px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-terracotta"
      />
      <label className="flex items-center gap-2 text-[13px] text-ink-soft">
        Plat imposé
        <select
          value={pinned}
          onChange={(e) => {
            setPinned(e.target.value);
            save(text, e.target.value);
          }}
          className="min-w-0 flex-1 rounded-xl bg-cream px-2 py-1.5 text-[14px] text-ink"
        >
          <option value="">— aucun —</option>
          {dishes.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      {row.pinIgnored && pinned === (row.pinnedDishId ?? '') && (
        <p className="text-[12px] font-semibold text-terracotta-dark">
          Ce plat ne sera pas imposé (archivé, à vérifier, ou incompatible avec ce repas)
        </p>
      )}
      {error && <p className="text-[13px] text-terracotta">{error}</p>}
    </div>
  );
}

/** "Nos habitudes": what the family usually does on a given day, typed once and applied every week. */
export function HabitsForm({ rows, dishes }: { rows: HabitRow[]; dishes: { id: string; name: string }[] }) {
  return (
    <div className="divide-y divide-ink/5">
      {rows.map((r) => (
        <HabitLine key={`${r.weekday}-${r.slot}`} row={r} dishes={dishes} />
      ))}
    </div>
  );
}
