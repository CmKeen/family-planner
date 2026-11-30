import { mealCompatible } from './kosher';
import type { Settings } from './settings';
import type { PlannedSlot } from './slots';
import { addDays } from './time';
import type { KosherCategory, Opinion, Slot, SlotKind, Weekday } from './types';

export interface CatalogDish {
  id: string;
  name: string;
  status: 'classic' | 'discovery';
  kosherCategory: KosherCategory;
  tags: string[];
  prepMinutes: number;
  opinions: Record<string, Opinion>;
  lastEatenOn: string | null;
}

/** What the family asked for: free-text notes (parents = instructions, kids = wishes) and standing habits. */
export interface PlanGuidance {
  notes: { author: string; role: 'boss' | 'member'; text: string }[];
  habits: { weekday: Weekday; slot: Slot; text: string; pinnedDishId: string | null }[];
}

export interface PlanInput {
  slots: PlannedSlot[];
  catalog: CatalogDish[];
  settings: Settings;
  seed: number;
  guidance?: PlanGuidance;
}

export interface PlanAssignment {
  date: string;
  slot: Slot;
  dishId: string | null;
  emptyReason?: string;
}

const OPINION_SCORE: Record<Opinion, number> = { love: 3, like: 1, dislike: -4 };
/** Large enough that a recently eaten dish is only chosen when nothing else fits. */
const VARIETY_PENALTY = -100;
const FRIDAY_BALANCE_BONUS = 2;

const KIND_ORDER: SlotKind[] = ['shabbat', 'keeps_warm', 'simple', 'quick', 'normal'];

const EMPTY_REASON: Record<SlotKind, string> = {
  shabbat: 'Aucun plat de fête dans le catalogue',
  keeps_warm: 'Aucun plat « garde au chaud » dans le catalogue',
  simple: 'Aucun plat simple disponible',
  quick: 'Aucun plat rapide disponible',
  normal: 'Pas assez de plats dans le catalogue',
};

const key = (s: { date: string; slot: Slot }) => `${s.date}|${s.slot}`;

/** Hard rules: does this dish fit this slot at all? */
export function fitsSlot(dish: CatalogDish, slot: PlannedSlot): boolean {
  if (!mealCompatible(dish.kosherCategory, slot.kind)) return false;
  if (dish.status === 'discovery' && slot.kind !== 'normal') return false;
  const everyoneDislikes =
    slot.presentMemberIds.length > 0 && slot.presentMemberIds.every((m) => dish.opinions[m] === 'dislike');
  if (everyoneDislikes) return false;
  switch (slot.kind) {
    case 'shabbat':
      return dish.tags.includes('festive');
    case 'keeps_warm':
      return dish.tags.includes('keeps_warm');
    case 'quick':
      return dish.tags.includes('quick') || dish.prepMinutes <= 30;
    case 'simple':
      return dish.tags.includes('quick') || dish.tags.includes('light') || dish.prepMinutes <= 20;
    case 'normal':
      return true;
  }
}

/**
 * The dishes habits pin to this week's slots ("date|slot" -> dishId). A pin is dropped when its dish isn't
 * in the catalogue (archived, waiting for review) or isn't kosher-compatible with the slot.
 */
export function pinsFor(slots: PlannedSlot[], habits: PlanGuidance['habits'], catalog: CatalogDish[]): Map<string, string> {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const pins = new Map<string, string>();
  for (const slot of slots) {
    const habit = habits.find((h) => h.weekday === slot.weekday && h.slot === slot.slot && h.pinnedDishId);
    const dish = habit?.pinnedDishId ? byId.get(habit.pinnedDishId) : undefined;
    if (dish && mealCompatible(dish.kosherCategory, slot.kind)) pins.set(key(slot), dish.id);
  }
  return pins;
}

function recentlyEaten(dish: CatalogDish, date: string, settings: Settings): boolean {
  if (!dish.lastEatenOn || settings.varietyWeeks === 0) return false;
  return dish.lastEatenOn >= addDays(date, -7 * settings.varietyWeeks);
}

export function scoreDish(dish: CatalogDish, slot: PlannedSlot, settings?: Settings): number {
  let score = 0;
  for (const m of slot.presentMemberIds) {
    const o = dish.opinions[m];
    if (o) score += OPINION_SCORE[o];
  }
  if (settings && recentlyEaten(dish, slot.date, settings)) score += VARIETY_PENALTY;
  return score;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic per-(dish, slot) jitter for tie-breaking. */
function jitterTable(input: PlanInput): Map<string, number> {
  const rand = mulberry32(input.seed);
  const table = new Map<string, number>();
  for (const s of input.slots) for (const c of input.catalog) table.set(`${key(s)}|${c.id}`, rand() * 0.01);
  return table;
}

export function planWeek(input: PlanInput): PlanAssignment[] {
  const { slots, catalog, settings } = input;
  const jitter = jitterTable(input);
  const used = new Set<string>();
  const result = new Map<string, PlanAssignment>();

  const total = (dish: CatalogDish, slot: PlannedSlot, bonus = 0) =>
    scoreDish(dish, slot, settings) + bonus + (jitter.get(`${key(slot)}|${dish.id}`) ?? 0);

  const best = (
    slot: PlannedSlot,
    pool: CatalogDish[],
    bonusFor?: (d: CatalogDish) => number,
  ): { dish: CatalogDish; score: number } | null => {
    let winner: CatalogDish | null = null;
    let winnerScore = -Infinity;
    for (const dish of pool) {
      if (used.has(dish.id) || !fitsSlot(dish, slot)) continue;
      const s = total(dish, slot, bonusFor?.(dish) ?? 0);
      if (s > winnerScore) {
        winner = dish;
        winnerScore = s;
      }
    }
    return winner ? { dish: winner, score: winnerScore } : null;
  };

  const assign = (slot: PlannedSlot, dish: CatalogDish | null) => {
    if (dish) used.add(dish.id);
    result.set(key(slot), {
      date: slot.date,
      slot: slot.slot,
      dishId: dish?.id ?? null,
      ...(dish ? {} : { emptyReason: EMPTY_REASON[slot.kind] }),
    });
  };

  // 0. Habits' pinned dishes go first, and are kept for their own slots only.
  const pins = pinsFor(slots, input.guidance?.habits ?? [], catalog);
  const pinnedIds = new Set(pins.values());
  const byId = new Map(catalog.map((c) => [c.id, c]));
  for (const slot of slots) {
    const pinned = pins.get(key(slot));
    if (pinned) assign(slot, byId.get(pinned)!);
  }

  const free = catalog.filter((c) => !pinnedIds.has(c.id));
  const classics = free.filter((c) => c.status === 'classic');
  const discoveries = free.filter((c) => c.status === 'discovery');
  const ordered = [...slots]
    .filter((s) => !pins.has(key(s)))
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));

  // 1. Constrained slots first, classics only (discoveries never fit them).
  let shabbatDish: CatalogDish | null = null;
  for (const slot of ordered.filter((s) => s.kind !== 'normal')) {
    const balance: ((d: CatalogDish) => number) | undefined =
      slot.kind === 'keeps_warm' && shabbatDish && shabbatDish.prepMinutes > 60
        ? (d: CatalogDish) => (d.prepMinutes <= 45 ? FRIDAY_BALANCE_BONUS : 0)
        : undefined;
    const pick: CatalogDish | null = best(slot, classics, balance)?.dish ?? null;
    if (slot.kind === 'shabbat') shabbatDish = pick;
    assign(slot, pick);
  }

  // 2. Discoveries go where they beat the best classic by the most.
  const normal = ordered.filter((s) => s.kind === 'normal');
  const target = Math.min(settings.discoveriesPerWeek, normal.length, discoveries.length);
  const candidates = normal
    .map((slot) => {
      const disc = best(slot, discoveries);
      const classic = best(slot, classics);
      return { slot, gain: (disc?.score ?? -Infinity) - (classic?.score ?? 0) };
    })
    .filter((c) => c.gain > -Infinity)
    .sort((a, b) => b.gain - a.gain);
  const discoverySlots = new Set<string>();
  for (const c of candidates) {
    if (discoverySlots.size >= target) break;
    const pick = best(c.slot, discoveries);
    if (!pick) continue;
    assign(c.slot, pick.dish);
    discoverySlots.add(key(c.slot));
  }

  // 3. Remaining normal slots: classics, then discoveries as a last resort rather than an empty meal.
  for (const slot of normal) {
    if (discoverySlots.has(key(slot))) continue;
    assign(slot, best(slot, classics)?.dish ?? best(slot, discoveries)?.dish ?? null);
  }

  return slots.map((s) => result.get(key(s))!);
}

export function validatePlan(input: PlanInput, plan: PlanAssignment[]): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const byId = new Map(input.catalog.map((c) => [c.id, c]));
  const planned = new Map<string, PlanAssignment>();
  for (const p of plan) {
    if (planned.has(key(p))) errors.push(`Repas en double le ${p.date} (${p.slot})`);
    else planned.set(key(p), p);
  }
  const pins = pinsFor(input.slots, input.guidance?.habits ?? [], input.catalog);
  const pinnedIds = new Set(pins.values());
  const usedIds = new Set(plan.map((p) => p.dishId).filter((x): x is string => !!x));
  const seen = new Set<string>();
  let discoveryCount = 0;

  for (const p of plan) {
    if (!input.slots.some((s) => key(s) === key(p))) errors.push(`Repas inattendu le ${p.date} (${p.slot})`);
  }

  for (const slot of input.slots) {
    const p = planned.get(key(slot));
    const where = `${slot.date} (${slot.slot})`;
    if (!p) {
      errors.push(`Repas manquant le ${where}`);
      continue;
    }
    const pinned = pins.get(key(slot));
    if (pinned) {
      if (p.dishId !== pinned) errors.push(`Plat imposé par une habitude non respecté le ${where}`);
      continue;
    }
    if (p.dishId === null) {
      // Empty is only acceptable when no unused dish could fill the slot.
      const possible = input.catalog.some((c) => fitsSlot(c, slot) && !usedIds.has(c.id) && !pinnedIds.has(c.id));
      if (possible) errors.push(`Repas laissé vide alors qu'un plat convient le ${where}`);
      continue;
    }
    const dish = byId.get(p.dishId);
    if (!dish) {
      errors.push(`Plat inconnu le ${where} : ${p.dishId}`);
      continue;
    }
    if (pinnedIds.has(dish.id)) errors.push(`« ${dish.name} » est réservé au repas de son habitude`);
    if (seen.has(dish.id)) errors.push(`« ${dish.name} » apparaît deux fois`);
    seen.add(dish.id);
    if (!fitsSlot(dish, slot)) errors.push(`« ${dish.name} » ne convient pas le ${where}`);
    if (dish.status === 'discovery') discoveryCount++;
  }

  if (discoveryCount > input.settings.discoveriesPerWeek) {
    errors.push(`Trop de découvertes (${discoveryCount} > ${input.settings.discoveriesPerWeek})`);
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

export function suggestAlternativeFallback(
  input: PlanInput & { date: string; slot: Slot; excludeDishIds: string[] },
): string | null {
  const target = input.slots.find((s) => s.date === input.date && s.slot === input.slot);
  if (!target) return null;
  const jitter = jitterTable(input);
  let bestId: string | null = null;
  let bestScore = -Infinity;
  for (const dish of input.catalog) {
    if (input.excludeDishIds.includes(dish.id) || !fitsSlot(dish, target)) continue;
    const s = scoreDish(dish, target, input.settings) + (jitter.get(`${key(target)}|${dish.id}`) ?? 0);
    if (s > bestScore) {
      bestScore = s;
      bestId = dish.id;
    }
  }
  return bestId;
}
