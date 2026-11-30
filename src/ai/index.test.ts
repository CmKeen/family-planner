import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAi } from './index';
import type { LlmClient } from './provider';
import { planWeek, type CatalogDish, type PlanInput } from '@/domain/planner';
import { buildSlots } from '@/domain/slots';
import { DEFAULT_SETTINGS } from '@/domain/settings';
import { DEFAULT_FORBIDDEN_INGREDIENTS } from '@/domain/kosher';

const rules = { forbiddenIngredients: DEFAULT_FORBIDDEN_INGREDIENTS, forbidFishWithMeat: false };

const dish = (id: string, over: Partial<CatalogDish> = {}): CatalogDish => ({
  id,
  name: id,
  status: 'classic',
  kosherCategory: 'parve',
  tags: [],
  prepMinutes: 30,
  opinions: {},
  lastEatenOn: null,
  ...over,
});

function input(): PlanInput {
  const settings = { ...DEFAULT_SETTINGS, discoveriesPerWeek: 0 };
  const slots = buildSlots({ weekStart: '2026-12-07', settings, memberIds: ['a', 'b'], absences: [], busyDates: [] });
  const catalog = [
    dish('roti', { kosherCategory: 'meat', tags: ['festive'] }),
    dish('tfina', { kosherCategory: 'meat', tags: ['keeps_warm'] }),
    dish('omelette', { kosherCategory: 'dairy', tags: ['quick'] }),
    ...Array.from({ length: 10 }, (_, i) => dish(`plat${i}`)),
  ];
  return { slots, catalog, settings, seed: 1 };
}

const fakeClient = (respond: (system: string, user: string) => unknown): LlmClient & { calls: number } => {
  const c = {
    calls: 0,
    async completeJson(system: string, user: string) {
      c.calls++;
      return respond(system, user);
    },
  };
  return c;
};

afterEach(() => vi.useRealTimers());

describe('ai.planWeek', () => {
  it('uses AI plan when valid', async () => {
    const inp = input();
    const plan = planWeek({ ...inp, seed: 99 });
    const ai = createAi(fakeClient(() => ({ meals: plan })));
    const r = await ai.planWeek(inp);
    expect(r.source).toBe('ai');
    expect(r.plan).toEqual(plan.map((p) => ({ date: p.date, slot: p.slot, dishId: p.dishId })));
  });

  it('rejects AI plan with unknown dish id', async () => {
    const inp = input();
    const plan = planWeek(inp).map((p, i) => (i === 0 ? { ...p, dishId: 'invented' } : p));
    const r = await createAi(fakeClient(() => ({ meals: plan }))).planWeek(inp);
    expect(r.source).toBe('fallback');
    expect(r.plan.some((p) => p.dishId === 'invented')).toBe(false);
  });

  it('rejects AI plan placing dairy dish on shabbat dinner', async () => {
    const inp = input();
    const plan = planWeek(inp).map((p) =>
      p.date === '2026-12-11' && p.slot === 'dinner' ? { ...p, dishId: 'omelette' } : p,
    );
    const r = await createAi(fakeClient(() => ({ meals: plan }))).planWeek(inp);
    expect(r.source).toBe('fallback');
  });

  it('falls back on invalid JSON', async () => {
    const r = await createAi(fakeClient(() => ({ nonsense: true }))).planWeek(input());
    expect(r.source).toBe('fallback');
  });

  it('falls back on timeout', async () => {
    vi.useFakeTimers();
    const never: LlmClient = { completeJson: () => new Promise(() => {}) };
    const promise = createAi(never).planWeek(input());
    await vi.advanceTimersByTimeAsync(20_001);
    expect((await promise).source).toBe('fallback');
  });

  it('provider none never calls the client', async () => {
    const r = await createAi(null).planWeek(input());
    expect(r.source).toBe('fallback');
    expect(r.plan.every((p) => p.dishId)).toBe(true);
  });
});

describe('ai.enrichDish', () => {
  const enrichment = (over: object) => ({
    name: 'Pâtes carbonara',
    description: 'Version casher',
    ingredients: ['spaghetti', 'lardons de dinde', 'oeufs', 'poivre'],
    kosherCategory: 'meat',
    tags: ['quick', 'not-a-tag'],
    prepMinutes: 25,
    adaptation: { changed: true, note: 'Lardons de porc remplacés par de la dinde fumée, sans fromage' },
    rejected: null,
    ...over,
  });

  it('enrichDish adapts lardons recipe', async () => {
    const r = await createAi(fakeClient(() => enrichment({}))).enrichDish('Pâtes carbonara', rules);
    expect(r.rejected).toBeNull();
    expect(r.adaptation.changed).toBe(true);
    expect(r.tags).toEqual(['quick']);
  });

  it('enrichDish rejects when AI keeps a forbidden ingredient', async () => {
    const bad = enrichment({ ingredients: ['spaghetti', 'lardons', 'parmesan'], adaptation: { changed: false, note: null } });
    const r = await createAi(fakeClient(() => bad)).enrichDish('Pâtes carbonara', rules);
    expect(r.rejected?.reason).toMatch(/lardons|viande/);
  });

  it('fallback enrichment rejects an obviously forbidden name', async () => {
    const r = await createAi(null).enrichDish('Risotto aux crevettes', rules);
    expect(r.rejected).not.toBeNull();
  });

  it('fallback enrichment keeps a neutral name for manual review', async () => {
    const r = await createAi(null).enrichDish('Gratin de courgettes', rules);
    expect(r).toMatchObject({ name: 'Gratin de courgettes', description: '', rejected: null, prepMinutes: 45 });
  });
});

describe('ai.suggestAlternative', () => {
  it('falls back when AI proposes an excluded dish', async () => {
    const inp = input();
    const r = await createAi(fakeClient(() => ({ dishId: 'tfina', reason: 'x' }))).suggestAlternative({
      ...inp,
      date: '2026-12-12',
      slot: 'lunch',
      excludeDishIds: ['tfina'],
      reasons: [],
    });
    expect(r.source).toBe('fallback');
    expect(r.dishId).toBeNull(); // only keeps_warm dish is excluded
  });

  it('uses a valid AI alternative', async () => {
    const inp = input();
    const r = await createAi(fakeClient(() => ({ dishId: 'plat3', reason: 'Plus léger' }))).suggestAlternative({
      ...inp,
      date: '2026-12-07',
      slot: 'dinner',
      excludeDishIds: ['plat1'],
      reasons: ['Léo n’aime pas'],
    });
    expect(r).toEqual({ dishId: 'plat3', reason: 'Plus léger', source: 'ai' });
  });
});

describe('enrichment prompt', () => {
  it('tells the AI that fish with dairy is fine and not to adapt kosher dishes', async () => {
    let system = '';
    const client = fakeClient((s) => {
      system = s;
      return { name: 'x', kosherCategory: 'dairy', prepMinutes: 30 };
    });
    await createAi(client).enrichDish('Gratin de saumon', rules);
    expect(system).toMatch(/poisson est parvé/i);
    expect(system).toMatch(/N'adapte QUE/);
    expect(system).toMatch(/photoQuery/);
  });

  it('keeps the English photo query', async () => {
    const r = await createAi(fakeClient(() => ({ name: 'x', kosherCategory: 'dairy', prepMinutes: 30, photoQuery: 'salmon gratin' }))).enrichDish('x', rules);
    expect(r.photoQuery).toBe('salmon gratin');
  });
});

describe('ai.planWeek with guidance', () => {
  const guided = (): PlanInput => {
    const inp = input();
    inp.catalog.push(dish('restes', { prepMinutes: 5 }));
    inp.guidance = {
      notes: [
        { author: 'Maman', role: 'boss', text: 'J’ai du poulet à finir' },
        { author: 'Emma', role: 'member', text: 'des burgers !' },
      ],
      habits: [{ weekday: 'sun', slot: 'dinner', text: 'On mange les restes', pinnedDishId: 'restes' }],
    };
    return inp;
  };

  it('plan prompt carries parent instructions and child wishes separately', async () => {
    let user = '';
    let system = '';
    const ai = createAi(
      fakeClient((s, u) => {
        system = s;
        user = u;
        return { meals: [] };
      }),
    );
    await ai.planWeek(guided());
    const body = JSON.parse(user);
    expect(JSON.stringify(body.consignes)).toContain('J’ai du poulet à finir');
    expect(JSON.stringify(body.consignes)).not.toContain('des burgers');
    expect(JSON.stringify(body.envies)).toContain('des burgers !');
    expect(JSON.stringify(body.consignes)).toContain('On mange les restes');
    expect(system).toContain('passent toujours avant une consigne');
  });

  it('AI plan that ignores a pin is corrected, not rejected', async () => {
    const inp = guided();
    const base = planWeek(inp);
    const used = new Set(base.map((p) => p.dishId));
    const other = inp.catalog.find((c) => c.tags.length === 0 && !used.has(c.id) && c.id !== 'restes')!;
    const aiPlan = base.map((p) => (p.date === '2026-12-13' && p.slot === 'dinner' ? { ...p, dishId: other.id } : p));
    const r = await createAi(fakeClient(() => ({ meals: aiPlan }))).planWeek(inp);
    expect(r.source).toBe('ai');
    expect(r.plan.find((p) => p.date === '2026-12-13' && p.slot === 'dinner')?.dishId).toBe('restes');
  });

  it('fallback plan honours pins', async () => {
    const r = await createAi(null).planWeek(guided());
    expect(r.source).toBe('fallback');
    expect(r.plan.find((p) => p.date === '2026-12-13' && p.slot === 'dinner')?.dishId).toBe('restes');
  });
});

describe('review fixes: pins in the prompt', () => {
  it('the prompt only names pins the code will enforce', async () => {
    const inp = input();
    inp.guidance = { notes: [], habits: [{ weekday: 'sun', slot: 'dinner', text: '', pinnedDishId: 'gone' }] };
    let user = '';
    await createAi(
      fakeClient((_s, u) => {
        user = u;
        return { meals: [] };
      }),
    ).planWeek(inp);
    expect(user).not.toContain('gone');
  });
});
