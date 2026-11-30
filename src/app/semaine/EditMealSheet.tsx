'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { aiIdeaAction, restoreMealAction, setMealDishAction } from '@/actions/boss';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { DishPhoto } from '@/components/ui/DishPhoto';
import { alreadyPlannedLabel, dayNameFr } from '@/domain/format';
import { fitsSlot, type CatalogDish } from '@/domain/planner';
import { weekdayOf } from '@/domain/time';
import type { Slot, SlotKind } from '@/domain/types';

type MealSnapshot = Awaited<ReturnType<typeof setMealDishAction>>['snapshot'];

export type EditOption = CatalogDish & { photoUrl: string | null };
export type EditMeal = { id: string; date: string; slot: Slot; kind: SlotKind; presentMemberIds: string[] };
export type WeekMeal = { id: string; date: string; slot: Slot; dishId: string | null };

type Chip = 'slot' | 'quick' | 'light' | 'discovery';
const CHIPS: { key: Chip; label: string }[] = [
  { key: 'slot', label: 'Pour ce créneau' },
  { key: 'quick', label: 'Rapide' },
  { key: 'light', label: 'Léger' },
  { key: 'discovery', label: 'Découvertes' },
];

const capitalize = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
const UNDO_MS = 6000;

function UndoToast({ text, onUndo, onDone }: { text: string; onUndo: () => void; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, UNDO_MS);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div
      role="status"
      className="fixed inset-x-3 z-50 mx-auto flex max-w-[500px] items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-[14px] text-cream shadow-lg"
      style={{ bottom: 'calc(5.75rem + env(safe-area-inset-bottom))' }}
    >
      <span>{text}</span>
      <button type="button" onClick={onUndo} className="shrink-0 font-extrabold underline underline-offset-4">
        Annuler
      </button>
    </div>
  );
}

/** "✏️ Changer" on a meal card (parents only): pick another dish, ask the AI, or no meal. */
export function EditMealSheet({
  meal,
  currentName,
  options,
  weekMeals,
}: {
  meal: EditMeal;
  currentName: string | null;
  options: EditOption[];
  weekMeals: WeekMeal[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<Chip>('slot');
  const [idea, setIdea] = useState<{ dishId: string; name: string; photoUrl: string | null; reason: string } | null | 'none'>(null);
  const [toast, setToast] = useState<{ text: string; snapshot: MealSnapshot } | null>(null);
  const [pending, start] = useTransition();
  const clearToast = useCallback(() => setToast(null), []);

  const slot = useMemo(
    () => ({ date: meal.date, weekday: weekdayOf(meal.date), slot: meal.slot, kind: meal.kind, presentMemberIds: meal.presentMemberIds }),
    [meal],
  );
  const day = `${capitalize(dayNameFr(meal.date))} ${meal.slot === 'lunch' ? 'midi' : 'soir'}`;

  // The dish already on this meal is not a choice; dishes planned on another day stay choosable, with a hint.
  const currentDishId = weekMeals.find((m) => m.id === meal.id)?.dishId ?? null;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const candidates = options.filter((o) => o.id !== currentDishId);
    if (q) return candidates.filter((o) => o.name.toLowerCase().includes(q));
    return candidates.filter((o) => {
      if (!fitsSlot(o, slot)) return false;
      if (chip === 'quick') return o.tags.includes('quick') || o.prepMinutes <= 30;
      if (chip === 'light') return o.tags.includes('light');
      if (chip === 'discovery') return o.status === 'discovery';
      return true;
    });
  }, [options, query, chip, slot, currentDishId]);

  const apply = (dishId: string | null, name: string) =>
    start(async () => {
      const { snapshot } = await setMealDishAction(meal.id, dishId);
      setOpen(false);
      setIdea(null);
      setToast({ text: `${capitalize(dayNameFr(meal.date))} → ${name}. La famille sera prévenue.`, snapshot });
      router.refresh();
    });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="absolute right-3 top-3 z-[2] rounded-full bg-cream px-3 py-1.5 text-[12px] font-extrabold text-ink shadow-md active:scale-95"
      >
        ✏️ Changer
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={day} subtitle={`Remplacer « ${currentName ?? 'Pas de repas'} » par…`}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="🔎 Chercher un plat"
          className="mb-2 w-full rounded-xl bg-white px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-terracotta"
        />
        {!query.trim() && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {CHIPS.map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={chip === c.key}
                onClick={() => setChip(c.key)}
                className={`rounded-full px-3 py-1 text-[12px] font-bold ${chip === c.key ? 'bg-ink text-cream' : 'bg-cream-deep'}`}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-3 gap-1.5">
          {idea && idea !== 'none' ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => apply(idea.dishId, idea.name)}
              className="relative h-24 overflow-hidden rounded-xl text-left text-white ring-2 ring-terracotta"
            >
              <DishPhoto url={idea.photoUrl} name={idea.name} variant="thumb" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
              <span className="absolute inset-x-1.5 bottom-1 text-[11px] font-bold leading-tight">✨ {idea.name}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => start(async () => setIdea((await aiIdeaAction(meal.id)) ?? 'none'))}
              className="grid h-24 place-items-center rounded-xl bg-terracotta p-2 text-center text-[12px] font-extrabold text-white"
            >
              {pending ? '…' : idea === 'none' ? 'Pas d’idée, réessaie' : '✨ Une idée de l’IA'}
            </button>
          )}
          {shown.map((o) => {
            const planned = alreadyPlannedLabel(weekMeals, o.id, meal.id);
            return (
              <button
                key={o.id}
                type="button"
                disabled={pending}
                onClick={() => apply(o.id, o.name)}
                className="relative h-24 overflow-hidden rounded-xl text-left text-white"
              >
                <DishPhoto url={o.photoUrl} name={o.name} variant="thumb" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
                {planned && (
                  <span className="absolute left-1 top-1 right-1 rounded-lg bg-cream/95 px-1.5 py-0.5 text-[9px] font-extrabold leading-tight text-ink">
                    {planned}
                  </span>
                )}
                <span className="absolute inset-x-1.5 bottom-1 text-[11px] font-bold leading-tight">{o.name}</span>
              </button>
            );
          })}
        </div>
        {idea && idea !== 'none' && <p className="mt-2 text-[13px] text-ink-soft">💡 {idea.reason}</p>}
        {shown.length === 0 && <p className="mt-2 text-[13px] text-ink-soft">Aucun plat ne correspond.</p>}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => apply(null, 'Pas de repas')}
            className="flex-1 rounded-xl bg-cream-deep py-2.5 text-[13px] font-bold"
          >
            🚪 Pas de repas
          </button>
          <Link href={`/semaine/repas/${meal.id}`} className="flex-1 rounded-xl bg-cream-deep py-2.5 text-center text-[13px] font-bold">
            Voir la fiche
          </Link>
        </div>
      </BottomSheet>
      {toast && (
        <UndoToast
          text={toast.text}
          onDone={clearToast}
          onUndo={() => {
            const snapshot = toast.snapshot;
            setToast(null);
            start(async () => {
              await restoreMealAction(meal.id, snapshot);
              router.refresh();
            });
          }}
        />
      )}
    </>
  );
}
