import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { dishes, meals, weeks } from '@/db/schema';
import type { Ai, DishEnrichment } from '@/ai';
import { createMember } from './identity';
import { seedCatalog, seedFamily } from './fixtures';
import {
  addAiDiscoveries,
  addDishesByName,
  getDiscoveryFeedback,
  getDiscoveryStates,
  KosherError,
  loadCatalog,
  setDiscoveryFeedback,
  marmitonSearchUrl,
  reenrichDish,
  setOpinion,
  updateDish,
} from './catalogue';

let db: Db;
let memberId: string;
beforeEach(async () => {
  db = await createTestDb();
  memberId = (await createMember(db, { name: 'Maman', role: 'boss', color: '#000' })).member.id;
});

const enrichment = (name: string, over: Partial<DishEnrichment> = {}): DishEnrichment => ({
  name,
  description: `Délicieux ${name}`,
  ingredients: ['légumes'],
  kosherCategory: 'parve',
  tags: ['quick'],
  prepMinutes: 25,
  adaptation: { changed: false, note: null },
  rejected: null,
  ...over,
});

const fakeAi = (overrides: Record<string, Partial<DishEnrichment>> = {}, discoveries: DishEnrichment[] = []): Ai => ({
  planWeek: async () => ({ plan: [], source: 'fallback' }),
  enrichDish: async (name) => enrichment(name, overrides[name]),
  suggestAlternative: async () => ({ dishId: null, reason: '', source: 'fallback' }),
  suggestDiscoveries: async () => discoveries,
});
const photo = async (q: string) => `https://img/${encodeURIComponent(q)}`;

describe('catalogue', () => {
  it('adds enriched classics with photo', async () => {
    const r = await addDishesByName(db, fakeAi(), ['Tacos', 'Soupe'], { status: 'classic', createdBy: memberId }, photo);
    expect(r.added.map((d) => d.name)).toEqual(['Tacos', 'Soupe']);
    const [tacos] = await db.select().from(dishes).where(eq(dishes.name, 'Tacos'));
    expect(tacos).toMatchObject({ status: 'classic', source: 'manual', prepMinutes: 25, photoUrl: 'https://img/Tacos' });
    expect(tacos.recipeUrl).toBeNull();
  });

  it('skips duplicates case-insensitively', async () => {
    await addDishesByName(db, fakeAi(), ['Tacos'], { status: 'classic', createdBy: memberId }, photo);
    const r = await addDishesByName(db, fakeAi(), ['tacos', 'Soupe', 'soupe'], { status: 'classic', createdBy: memberId }, photo);
    expect(r.duplicates).toEqual(['tacos', 'soupe']);
    expect(r.added.map((d) => d.name)).toEqual(['Soupe']);
  });

  it('rejected enrichment is reported, not stored', async () => {
    const ai = fakeAi({ 'Paella aux fruits de mer': { rejected: { reason: 'Fruits de mer' } } });
    const r = await addDishesByName(db, ai, ['Paella aux fruits de mer'], { status: 'discovery', createdBy: memberId }, photo);
    expect(r.rejected).toEqual([{ name: 'Paella aux fruits de mer', reason: 'Fruits de mer' }]);
    expect(await db.select().from(dishes)).toHaveLength(0);
  });

  it('adapted dish stores adaptation_note', async () => {
    const ai = fakeAi({
      Carbonara: { name: 'Carbonara à la dinde fumée', adaptation: { changed: true, note: 'Dinde fumée au lieu du lard' } },
    });
    const r = await addDishesByName(db, ai, ['Carbonara'], { status: 'discovery', createdBy: memberId }, photo);
    expect(r.added[0]).toMatchObject({ name: 'Carbonara à la dinde fumée', adaptationNote: 'Dinde fumée au lieu du lard' });
    expect(r.added[0].recipeUrl).toBe(marmitonSearchUrl('Carbonara à la dinde fumée'));
  });

  it('ai discoveries get marmiton search url', async () => {
    const ai = fakeAi({}, [enrichment('Bibimbap'), enrichment('Crevettes sautées', { rejected: { reason: 'x' } })]);
    const added = await addAiDiscoveries(db, ai, 2, photo);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ name: 'Bibimbap', status: 'discovery', source: 'ai' });
    expect(added[0].recipeUrl).toBe('https://www.marmiton.org/recettes/recherche.aspx?aqt=Bibimbap');
  });

  it('loadCatalog computes lastEatenOn from locked weeks only', async () => {
    const { added } = await addDishesByName(db, fakeAi(), ['Tacos', 'Soupe'], { status: 'classic', createdBy: memberId }, photo);
    const [tacos, soupe] = added;
    const deadlineAt = new Date('2026-11-29T17:00:00Z');
    const [locked] = await db.insert(weeks).values({ startDate: '2026-11-30', status: 'locked', deadlineAt }).returning();
    const [open] = await db.insert(weeks).values({ startDate: '2026-12-07', status: 'open', deadlineAt }).returning();
    await db.insert(meals).values([
      { weekId: locked.id, date: '2026-12-02', slot: 'dinner', kind: 'normal', dishId: tacos.id },
      { weekId: open.id, date: '2026-12-08', slot: 'dinner', kind: 'normal', dishId: soupe.id },
    ]);
    await setOpinion(db, memberId, tacos.id, 'love');
    const cat = await loadCatalog(db, { forDate: '2026-12-07' });
    expect(cat.find((c) => c.id === tacos.id)).toMatchObject({ lastEatenOn: '2026-12-02', opinions: { [memberId]: 'love' } });
    expect(cat.find((c) => c.id === soupe.id)?.lastEatenOn).toBeNull();
  });

  it('loadCatalog excludes archived dishes and setOpinion null clears', async () => {
    const { added } = await addDishesByName(db, fakeAi(), ['Tacos', 'Soupe'], { status: 'classic', createdBy: memberId }, photo);
    await db.update(dishes).set({ status: 'archived' }).where(eq(dishes.id, added[1].id));
    await setOpinion(db, memberId, added[0].id, 'dislike');
    await setOpinion(db, memberId, added[0].id, null);
    const cat = await loadCatalog(db, { forDate: '2026-12-07' });
    expect(cat.map((c) => c.name)).toEqual(['Tacos']);
    expect(cat[0].opinions).toEqual({});
  });

  it('updateDish refuses a non-kosher edit', async () => {
    const { added } = await addDishesByName(db, fakeAi(), ['Tacos'], { status: 'classic', createdBy: memberId }, photo);
    await expect(
      updateDish(db, added[0].id, { kosherCategory: 'meat', ingredients: ['boeuf', 'cheddar'] }),
    ).rejects.toBeInstanceOf(KosherError);
    const ok = await updateDish(db, added[0].id, { kosherCategory: 'meat', ingredients: ['boeuf'], tags: ['festive'] });
    expect(ok.tags).toEqual(['festive']);
  });
});

describe('discovery feedback', () => {
  it('records one answer per member and lists them', async () => {
    const kid = (await createMember(db, { name: 'Léo', role: 'member', color: '#111' })).member;
    const { added } = await addDishesByName(db, fakeAi(), ['Bibimbap'], { status: 'discovery', createdBy: memberId }, photo);
    await setDiscoveryFeedback(db, added[0].id, kid.id, false);
    await setDiscoveryFeedback(db, added[0].id, kid.id, true);
    await setDiscoveryFeedback(db, added[0].id, memberId, true);
    const fb = await getDiscoveryFeedback(db, added[0].id);
    expect(fb).toHaveLength(2);
    expect(fb.find((f) => f.memberId === kid.id)?.keep).toBe(true);
  });
});

describe('review fixes: kosher is re-checked', () => {
  it('loadCatalog excludes dishes that break the current rules', async () => {
    const ai = fakeAi({ 'Boeuf et saumon': { kosherCategory: 'meat', ingredients: ['boeuf', 'saumon'] } });
    await addDishesByName(db, ai, ['Boeuf et saumon', 'Soupe'], { status: 'classic', createdBy: memberId }, photo);
    expect((await loadCatalog(db, { forDate: '2026-12-07' })).map((c) => c.name)).toContain('Boeuf et saumon');
    const { updateSettings } = await import('./settings');
    await updateSettings(db, { forbidFishWithMeat: true });
    expect((await loadCatalog(db, { forDate: '2026-12-07' })).map((c) => c.name)).toEqual(['Soupe']);
  });

  it('checks the name that is actually stored', async () => {
    const ai = fakeAi({ 'Pâtes au jambon': { name: 'Pâtes au jambon de dinde', ingredients: ['pâtes', 'jambon de dinde'], kosherCategory: 'meat' } });
    const r = await addDishesByName(db, ai, ['Pâtes au jambon'], { status: 'classic', createdBy: memberId }, photo);
    expect(r.added).toHaveLength(0);
    expect(r.rejected[0].name).toBe('Pâtes au jambon');
  });

  it('a dish the AI could not describe waits for review and is not planned', async () => {
    const { createAi } = await import('@/ai');
    const r = await addDishesByName(db, createAi(null), ['Lasagnes'], { status: 'classic', createdBy: memberId }, photo);
    expect(r.added[0].needsReview).toBe(true);
    expect(await loadCatalog(db, { forDate: '2026-12-07' })).toHaveLength(0);
    const fixed = await updateDish(db, r.added[0].id, { kosherCategory: 'dairy' });
    expect(fixed.needsReview).toBe(false);
    expect(await loadCatalog(db, { forDate: '2026-12-07' })).toHaveLength(1);
  });
});

describe('dish sheets', () => {
  it('searches the photo with the English query from the enrichment', async () => {
    const queries: string[] = [];
    const ai = fakeAi({ 'Gratin de chou-fleur au saumon': { photoQuery: 'salmon cauliflower gratin' } });
    await addDishesByName(db, ai, ['Gratin de chou-fleur au saumon'], { status: 'classic', createdBy: memberId }, async (q) => {
      queries.push(q);
      return null;
    });
    expect(queries).toEqual(['salmon cauliflower gratin']);
  });

  it('refaire la fiche: re-describes a dish, keeps its name, replaces its photo and clears a stale note', async () => {
    const first = fakeAi({ Gratin: { kosherCategory: 'parve', adaptation: { changed: true, note: 'Crème remplacée' }, name: 'Gratin' } });
    const { added } = await addDishesByName(db, first, ['Gratin'], { status: 'classic', createdBy: memberId }, photo);
    const second = fakeAi({
      Gratin: { description: 'Fondant sous une croûte dorée', kosherCategory: 'dairy', ingredients: ['chou-fleur', 'saumon', 'crème'], photoQuery: 'gratin' },
    });
    const d = await reenrichDish(db, second, added[0].id, async (q) => `https://img/${q}`);
    expect(d).toMatchObject({
      name: 'Gratin',
      description: 'Fondant sous une croûte dorée',
      kosherCategory: 'dairy',
      adaptationNote: null,
      photoUrl: 'https://img/gratin',
      needsReview: false,
    });
  });

  it('refaire la fiche refuses a result that is not kosher', async () => {
    const { added } = await addDishesByName(db, fakeAi(), ['Tacos'], { status: 'classic', createdBy: memberId }, photo);
    const bad = fakeAi({ Tacos: { kosherCategory: 'meat', ingredients: ['boeuf', 'cheddar'] } });
    await expect(reenrichDish(db, bad, added[0].id, photo)).rejects.toBeInstanceOf(KosherError);
  });
});

describe('manual edits', () => {
  it('renames a dish and edits its text', async () => {
    const { added } = await addDishesByName(db, fakeAi(), ['Gratin'], { status: 'classic', createdBy: memberId }, photo);
    const d = await updateDish(db, added[0].id, { name: 'Gratin de chou-fleur au saumon', description: 'Le gratin de Galith' });
    expect(d).toMatchObject({ name: 'Gratin de chou-fleur au saumon', description: 'Le gratin de Galith' });
  });

  it('refuses a name already used by another dish, with a clear message', async () => {
    const { added } = await addDishesByName(db, fakeAi(), ['Tacos', 'Soupe'], { status: 'classic', createdBy: memberId }, photo);
    await expect(updateDish(db, added[1].id, { name: 'tacos' })).rejects.toThrow('Un plat porte déjà ce nom');
  });
});

describe('getDiscoveryStates', () => {
  it('getDiscoveryStates counts keep answers per discovery', async () => {
    const fresh = await createTestDb();
    const fam = await seedFamily(fresh);
    const [a, b] = await seedCatalog(fresh, [
      ['Bao', 'meat', [], 30, 'discovery'],
      ['Poke', 'parve', [], 20, 'discovery'],
    ]);
    await fresh.update(dishes).set({ firstEatenOn: '2026-12-08' }).where(eq(dishes.id, a.id));
    await setDiscoveryFeedback(fresh, a.id, fam.mum.id, true);
    await setDiscoveryFeedback(fresh, a.id, fam.kid1.id, true);
    await setDiscoveryFeedback(fresh, a.id, fam.kid2.id, false);
    const states = await getDiscoveryStates(fresh);
    expect(states.get(a.id)).toEqual({ firstEatenOn: '2026-12-08', keepCount: 2, answered: 3 });
    expect(states.get(b.id)).toEqual({ firstEatenOn: null, keepCount: 0, answered: 0 });
  });
});
