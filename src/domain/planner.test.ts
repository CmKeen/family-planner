import { describe, expect, it } from 'vitest';
import { pinsFor, planWeek, suggestAlternativeFallback, validatePlan, type CatalogDish, type PlanGuidance, type PlanInput } from './planner';
import { buildSlots } from './slots';
import { DEFAULT_SETTINGS } from './settings';
import type { KosherCategory, Opinion } from './types';

const MEMBERS = ['mum', 'dad', 'kid1', 'kid2'];
let n = 0;
const d = (
  name: string,
  kosherCategory: KosherCategory,
  tags: string[],
  prepMinutes: number,
  extra: Partial<CatalogDish> = {},
): CatalogDish => ({
  id: `d${++n}-${name}`,
  name,
  status: 'classic',
  kosherCategory,
  tags,
  prepMinutes,
  opinions: {},
  lastEatenOn: null,
  ...extra,
});

function catalog(): CatalogDish[] {
  n = 0;
  return [
    d('Poulet rôti aux herbes', 'meat', ['festive'], 90),
    d('Rôti de veau', 'meat', ['festive'], 120),
    d('Tfina', 'meat', ['keeps_warm', 'winter'], 40),
    d('Boeuf braisé', 'meat', ['keeps_warm'], 70),
    d('Omelette', 'dairy', ['quick'], 15),
    d('Salade composée', 'parve', ['light', 'quick'], 15),
    d('Tacos', 'meat', [], 35),
    d('Lasagnes', 'dairy', ['comfort'], 60),
    d('Curry de poulet coco', 'meat', [], 40),
    d('Pâtes au pesto', 'dairy', ['quick', 'vegetarian'], 20),
    d('Quiche aux poireaux', 'dairy', ['vegetarian'], 50),
    d('Saumon au four', 'parve', ['fish'], 30),
    d('Couscous', 'meat', [], 90),
    d('Soupe de légumes', 'parve', ['light'], 40),
    d('Bibimbap', 'meat', [], 45, { status: 'discovery' }),
    d('Shakshuka', 'parve', [], 30, { status: 'discovery' }),
    d('Poke bowl saumon', 'parve', ['fish'], 30, { status: 'discovery' }),
  ];
}

function input(over: Partial<PlanInput> = {}, slotsOver: Partial<Parameters<typeof buildSlots>[0]> = {}): PlanInput {
  const slots = buildSlots({
    weekStart: '2026-12-07',
    settings: DEFAULT_SETTINGS,
    memberIds: MEMBERS,
    absences: [],
    busyDates: [],
    ...slotsOver,
  });
  return { slots, catalog: catalog(), settings: DEFAULT_SETTINGS, seed: 42, ...over };
}

const byName = (inp: PlanInput, id: string | null) => inp.catalog.find((c) => c.id === id)?.name;
const at = (plan: ReturnType<typeof planWeek>, date: string, slot: 'lunch' | 'dinner') =>
  plan.find((p) => p.date === date && p.slot === slot)!;

describe('planWeek', () => {
  it('assigns every slot when catalogue is sufficient', () => {
    const inp = input();
    const plan = planWeek(inp);
    expect(plan).toHaveLength(10);
    expect(plan.every((p) => p.dishId)).toBe(true);
    expect(validatePlan(inp, plan)).toEqual({ ok: true });
  });

  it('shabbat can be a festive fish dish', () => {
    const cat = catalog().filter((c) => !c.tags.includes('festive'));
    cat.push(d('Saumon à la marocaine', 'parve', ['festive', 'fish'], 40));
    const inp = input({ catalog: cat });
    expect(byName(inp, at(planWeek(inp), '2026-12-11', 'dinner').dishId)).toBe('Saumon à la marocaine');
  });

  it('shabbat gets a festive dish', () => {
    const inp = input();
    const id = at(planWeek(inp), '2026-12-11', 'dinner').dishId;
    expect(['Poulet rôti aux herbes', 'Rôti de veau']).toContain(byName(inp, id));
  });

  it('saturday lunch gets keeps_warm', () => {
    const inp = input();
    const id = at(planWeek(inp), '2026-12-12', 'lunch').dishId;
    expect(['Tfina', 'Boeuf braisé']).toContain(byName(inp, id));
  });

  it('balances friday: a long shabbat dish gets the quicker keeps_warm dish', () => {
    const inp = input();
    const plan = planWeek(inp);
    expect(byName(inp, at(plan, '2026-12-12', 'lunch').dishId)).toBe('Tfina');
  });

  it('no discovery on quick or keeps_warm slots', () => {
    const inp = input({}, { busyDates: ['2026-12-08'] });
    const plan = planWeek(inp);
    const kinds = new Map(inp.slots.map((s) => [`${s.date}-${s.slot}`, s.kind]));
    for (const p of plan) {
      const dish = inp.catalog.find((c) => c.id === p.dishId);
      if (dish?.status === 'discovery') expect(kinds.get(`${p.date}-${p.slot}`)).toBe('normal');
    }
  });

  it('places exactly 2 discoveries', () => {
    const inp = input();
    const plan = planWeek(inp);
    const discoveries = plan.filter((p) => inp.catalog.find((c) => c.id === p.dishId)?.status === 'discovery');
    expect(discoveries).toHaveLength(2);
  });

  it('avoids a dish all present members dislike', () => {
    const cat = catalog();
    const all = (v: Opinion) => Object.fromEntries(MEMBERS.map((m) => [m, v]));
    cat.find((c) => c.name === 'Tfina')!.opinions = all('dislike');
    const inp = input({ catalog: cat });
    expect(byName(inp, at(planWeek(inp), '2026-12-12', 'lunch').dishId)).toBe('Boeuf braisé');
  });

  it("picks parents' favourite when kids absent", () => {
    const cat = catalog();
    cat.find((c) => c.name === 'Couscous')!.opinions = { mum: 'love', dad: 'love', kid1: 'dislike', kid2: 'dislike' };
    const absences = ['kid1', 'kid2'].map((memberId) => ({ memberId, date: '2026-12-08', slot: null }));
    const inp = input({ catalog: cat }, { absences });
    const plan = planWeek(inp);
    expect(byName(inp, at(plan, '2026-12-08', 'dinner').dishId)).toBe('Couscous');
  });

  it('respects variety', () => {
    const cat = catalog().map((c) => (c.status === 'discovery' ? { ...c, status: 'classic' as const } : c));
    const tacos = cat.find((c) => c.name === 'Tacos')!;
    tacos.lastEatenOn = '2026-12-02';
    tacos.opinions = { mum: 'love', dad: 'love', kid1: 'love', kid2: 'love' };
    const inp = input({ catalog: cat, settings: { ...DEFAULT_SETTINGS, discoveriesPerWeek: 0 } });
    expect(planWeek(inp).some((p) => p.dishId === tacos.id)).toBe(false);
  });

  it('relaxes variety when catalogue is small', () => {
    const cat = catalog().map((c) => ({ ...c, lastEatenOn: '2026-12-03' }));
    const inp = input({ catalog: cat });
    const plan = planWeek(inp);
    expect(plan.every((p) => p.dishId)).toBe(true);
  });

  it('leaves saturday lunch empty with reason when no keeps_warm dish', () => {
    const cat = catalog().filter((c) => !c.tags.includes('keeps_warm'));
    const inp = input({ catalog: cat });
    const sat = at(planWeek(inp), '2026-12-12', 'lunch');
    expect(sat.dishId).toBeNull();
    expect(sat.emptyReason).toBe('Aucun plat « garde au chaud » dans le catalogue');
    expect(validatePlan(inp, planWeek(inp))).toEqual({ ok: true });
  });

  it('deterministic for same seed', () => {
    expect(planWeek(input())).toEqual(planWeek(input()));
  });
});

describe('validatePlan', () => {
  it('reports unknown dish id, duplicate dish, dairy on shabbat', () => {
    const inp = input();
    const plan = planWeek(inp);
    const omelette = inp.catalog.find((c) => c.name === 'Omelette')!.id;
    const broken = plan.map((p) => ({ ...p }));
    broken[0].dishId = 'nope';
    broken[1].dishId = broken[2].dishId;
    at(broken, '2026-12-11', 'dinner').dishId = omelette;
    const r = validatePlan(inp, broken);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.includes('inconnu'))).toBe(true);
      expect(r.errors.some((e) => e.includes('deux fois'))).toBe(true);
      expect(r.errors.some((e) => e.includes('2026-12-11'))).toBe(true);
    }
  });

  it('rejects duplicate entries for one slot', () => {
    const inp = input();
    const plan = planWeek(inp);
    const omelette = inp.catalog.find((c) => c.name === 'Omelette')!.id;
    const shabbat = at(plan, '2026-12-11', 'dinner');
    const r = validatePlan(inp, [{ ...shabbat, dishId: omelette }, ...plan]);
    expect(r.ok).toBe(false);
  });

  it('rejects an empty slot when a fitting dish is available, whatever the reason given', () => {
    const inp = input();
    const plan = planWeek(inp).map((p, i) => (i === 0 ? { ...p, dishId: null, emptyReason: 'Pas envie' } : p));
    expect(validatePlan(inp, plan).ok).toBe(false);
  });

  it('reports a missing slot', () => {
    const inp = input();
    const r = validatePlan(inp, planWeek(inp).slice(1));
    expect(r.ok).toBe(false);
  });
});

describe('suggestAlternativeFallback', () => {
  it('excludes the current dish and fits the slot', () => {
    const inp = input();
    const plan = planWeek(inp);
    const current = at(plan, '2026-12-12', 'lunch').dishId!;
    const alt = suggestAlternativeFallback({ ...inp, date: '2026-12-12', slot: 'lunch', excludeDishIds: [current] });
    expect(alt).not.toBeNull();
    expect(alt).not.toBe(current);
    expect(inp.catalog.find((c) => c.id === alt)!.tags).toContain('keeps_warm');
  });
});

describe('habits with a pinned dish', () => {
  const withRestes = (habits: PlanGuidance['habits'], restesOver: Partial<CatalogDish> = {}) => {
    const inp = input();
    const restes = d('Restes', 'parve', [], 5, { id: 'restes', ...restesOver });
    inp.catalog.push(restes);
    inp.guidance = { notes: [], habits };
    return inp;
  };
  const habit = (weekday: PlanGuidance['habits'][number]['weekday'], slot: 'lunch' | 'dinner', pinnedDishId: string | null) => ({
    weekday,
    slot,
    text: '',
    pinnedDishId,
  });

  it('pinned dish fills its slot even without the slot tag', () => {
    const inp = withRestes([habit('fri', 'dinner', 'restes')]);
    const plan = planWeek(inp);
    expect(at(plan, '2026-12-11', 'dinner').dishId).toBe('restes');
    expect(validatePlan(inp, plan)).toEqual({ ok: true });
  });

  it('pinned dish is not used elsewhere', () => {
    const everyoneLoves = Object.fromEntries(MEMBERS.map((m) => [m, 'love' as Opinion]));
    const inp = withRestes([habit('sun', 'dinner', 'restes')], { opinions: everyoneLoves });
    const plan = planWeek(inp);
    expect(plan.filter((p) => p.dishId === 'restes').map((p) => `${p.date}|${p.slot}`)).toEqual(['2026-12-13|dinner']);
  });

  it('pin to a dish missing from the catalogue is ignored', () => {
    const inp = withRestes([habit('sun', 'dinner', 'gone')]);
    const plan = planWeek(inp);
    expect(at(plan, '2026-12-13', 'dinner').dishId).toBeTruthy();
    expect(pinsFor(inp.slots, inp.guidance!.habits, inp.catalog).size).toBe(0);
    expect(validatePlan(inp, plan)).toEqual({ ok: true });
  });

  it('same dish may be pinned on two slots', () => {
    const inp = withRestes([habit('wed', 'dinner', 'restes'), habit('sun', 'dinner', 'restes')]);
    const plan = planWeek(inp);
    expect(at(plan, '2026-12-09', 'dinner').dishId).toBe('restes');
    expect(at(plan, '2026-12-13', 'dinner').dishId).toBe('restes');
    expect(validatePlan(inp, plan)).toEqual({ ok: true });
  });

  it('validatePlan rejects a plan that ignores a pin', () => {
    const inp = withRestes([habit('sun', 'dinner', 'restes')]);
    const base = planWeek(inp);
    const used = new Set(base.map((p) => p.dishId));
    const free = inp.catalog.find((c) => c.status === 'classic' && c.tags.length === 0 && !used.has(c.id) && c.id !== 'restes')!;
    const plan = base.map((p) => (p.date === '2026-12-13' && p.slot === 'dinner' ? { ...p, dishId: free.id } : p));
    const r = validatePlan(inp, plan);
    expect(r.ok).toBe(false);
    expect(r.ok ? [] : r.errors.join(' ')).toContain('imposé');
  });

  it('validatePlan accepts a pinned dish that fails tag fit', () => {
    const inp = withRestes([habit('sat', 'lunch', 'restes')]);
    const plan = planWeek(inp);
    expect(at(plan, '2026-12-12', 'lunch').dishId).toBe('restes');
    expect(validatePlan(inp, plan)).toEqual({ ok: true });
  });
});
