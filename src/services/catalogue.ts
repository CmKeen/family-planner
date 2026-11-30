import { and, eq, inArray, lt, max, ne, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { discoveryFeedback, dishes, dishOpinions, meals, weeks, type Dish } from '@/db/schema';
import type { Ai, DishEnrichment } from '@/ai';
import { checkKosher, describeViolation, type KosherRules } from '@/domain/kosher';
import type { CatalogDish } from '@/domain/planner';
import type { KosherCategory, Opinion } from '@/domain/types';
import { getSettings } from './settings';
import { findPhoto, type PhotoFinder } from './photos';

export class KosherError extends Error {}

export function marmitonSearchUrl(name: string): string {
  return `https://www.marmiton.org/recettes/recherche.aspx?aqt=${encodeURIComponent(name)}`;
}

async function kosherRules(db: Db): Promise<KosherRules> {
  const s = await getSettings(db);
  return { forbiddenIngredients: s.forbiddenIngredients, forbidFishWithMeat: s.forbidFishWithMeat };
}

async function existingNames(db: Db): Promise<Set<string>> {
  const rows = await db.select({ name: dishes.name }).from(dishes);
  return new Set(rows.map((r) => r.name.toLowerCase()));
}

async function insertEnriched(
  db: Db,
  e: DishEnrichment,
  opts: { status: 'classic' | 'discovery'; source: 'manual' | 'ai' | 'import'; createdBy: string | null },
  photos: PhotoFinder,
): Promise<Dish | null> {
  const [row] = await db
    .insert(dishes)
    .values({
      name: e.name,
      description: e.description,
      ingredients: e.ingredients,
      kosherCategory: e.kosherCategory,
      tags: e.tags,
      prepMinutes: e.prepMinutes,
      status: opts.status,
      source: opts.source,
      adaptationNote: e.adaptation.changed ? e.adaptation.note : null,
      needsReview: e.needsReview ?? false,
      recipeUrl: opts.status === 'discovery' ? marmitonSearchUrl(e.name) : null,
      photoUrl: await photos(e.photoQuery || e.name),
      createdBy: opts.createdBy,
    })
    .onConflictDoNothing()
    .returning();
  return row ?? null;
}

export async function addDishesByName(
  db: Db,
  ai: Ai,
  names: string[],
  opts: { status: 'classic' | 'discovery'; createdBy: string },
  photos: PhotoFinder = findPhoto,
): Promise<{ added: Dish[]; rejected: { name: string; reason: string }[]; duplicates: string[] }> {
  const rules = await kosherRules(db);
  const seen = await existingNames(db);
  const added: Dish[] = [];
  const rejected: { name: string; reason: string }[] = [];
  const duplicates: string[] = [];

  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    if (seen.has(name.toLowerCase())) {
      duplicates.push(name);
      continue;
    }
    seen.add(name.toLowerCase());
    const e = await ai.enrichDish(name, rules);
    if (e.rejected) {
      rejected.push({ name, reason: e.rejected.reason });
      continue;
    }
    // Keep the family's own wording unless the dish had to be adapted, and check what is actually stored.
    const finalName = e.adaptation.changed ? e.name : name;
    const check = checkKosher({ ...e, name: finalName }, rules);
    if (!check.ok) {
      rejected.push({ name, reason: check.violations.map(describeViolation).join(' · ') });
      continue;
    }
    const row = await insertEnriched(db, { ...e, name: finalName }, { ...opts, source: 'manual' }, photos);
    if (row) added.push(row);
    else duplicates.push(name);
  }
  return { added, rejected, duplicates };
}

export async function addAiDiscoveries(db: Db, ai: Ai, count: number, photos: PhotoFinder = findPhoto): Promise<Dish[]> {
  const rules = await kosherRules(db);
  const catalog = await loadCatalog(db, { forDate: '9999-12-31' });
  const seen = await existingNames(db);
  const suggestions = await ai.suggestDiscoveries({ catalog, count, rules });
  const added: Dish[] = [];
  for (const e of suggestions) {
    if (e.rejected || seen.has(e.name.toLowerCase())) continue;
    seen.add(e.name.toLowerCase());
    const row = await insertEnriched(db, e, { status: 'discovery', source: 'ai', createdBy: null }, photos);
    if (row) added.push(row);
  }
  return added;
}

export async function setOpinion(db: Db, memberId: string, dishId: string, value: Opinion | null): Promise<void> {
  if (value === null) {
    await db.delete(dishOpinions).where(and(eq(dishOpinions.memberId, memberId), eq(dishOpinions.dishId, dishId)));
    return;
  }
  await db
    .insert(dishOpinions)
    .values({ memberId, dishId, value })
    .onConflictDoUpdate({ target: [dishOpinions.memberId, dishOpinions.dishId], set: { value } });
}

export async function archiveDish(db: Db, dishId: string): Promise<void> {
  await db.update(dishes).set({ status: 'archived' }).where(eq(dishes.id, dishId));
}

export async function promoteToClassic(db: Db, dishId: string): Promise<void> {
  await db.update(dishes).set({ status: 'classic' }).where(eq(dishes.id, dishId));
}

export type DishPatch = Partial<
  Pick<Dish, 'name' | 'description' | 'photoUrl' | 'recipeUrl' | 'prepMinutes' | 'ingredients' | 'tags'>
> & { kosherCategory?: KosherCategory };

/** Boss edit. The result must still be kosher. */
export async function updateDish(db: Db, dishId: string, patch: DishPatch): Promise<Dish> {
  const [current] = await db.select().from(dishes).where(eq(dishes.id, dishId));
  if (!current) throw new Error('Plat introuvable');
  const next = { ...current, ...patch };
  const check = checkKosher(next, await kosherRules(db));
  if (!check.ok) throw new KosherError(check.violations.map(describeViolation).join(' · '));
  if (patch.name && patch.name.toLowerCase() !== current.name.toLowerCase()) {
    const taken = (await db.select({ id: dishes.id, name: dishes.name }).from(dishes)).some(
      (d) => d.id !== dishId && d.name.toLowerCase() === patch.name!.toLowerCase(),
    );
    if (taken) throw new Error('Un plat porte déjà ce nom');
  }
  // A boss edit counts as the review of a dish the AI could not describe.
  const [row] = await db.update(dishes).set({ ...patch, needsReview: false }).where(eq(dishes.id, dishId)).returning();
  return row;
}

/** Active dishes with everyone's opinions and when each was last eaten (locked weeks, before `forDate`). */
export async function loadCatalog(db: Db, opts: { forDate: string }): Promise<CatalogDish[]> {
  const rules = await kosherRules(db);
  // Planning re-checks kosher with today's rules (they may have changed since the dish was added).
  const rows = (
    await db
      .select()
      .from(dishes)
      .where(and(ne(dishes.status, 'archived'), eq(dishes.needsReview, false)))
      .orderBy(dishes.createdAt, dishes.name)
  ).filter((d) => checkKosher(d, rules).ok);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const opinions = await db.select().from(dishOpinions).where(inArray(dishOpinions.dishId, ids));
  const eaten = await db
    .select({ dishId: meals.dishId, last: max(meals.date) })
    .from(meals)
    .innerJoin(weeks, eq(meals.weekId, weeks.id))
    .where(and(eq(weeks.status, 'locked'), lt(meals.date, opts.forDate), sql`${meals.dishId} is not null`))
    .groupBy(meals.dishId);
  const lastEaten = new Map(eaten.map((e) => [e.dishId, e.last]));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    status: r.status === 'discovery' ? 'discovery' : 'classic',
    kosherCategory: r.kosherCategory,
    tags: r.tags,
    prepMinutes: r.prepMinutes,
    opinions: Object.fromEntries(opinions.filter((o) => o.dishId === r.id).map((o) => [o.memberId, o.value])),
    lastEatenOn: lastEaten.get(r.id) ?? null,
  }));
}

export async function setDiscoveryFeedback(db: Db, dishId: string, memberId: string, keep: boolean): Promise<void> {
  await db
    .insert(discoveryFeedback)
    .values({ dishId, memberId, keep })
    .onConflictDoUpdate({ target: [discoveryFeedback.dishId, discoveryFeedback.memberId], set: { keep } });
}

export async function getDiscoveryFeedback(db: Db, dishId: string): Promise<{ memberId: string; keep: boolean }[]> {
  const rows = await db.select().from(discoveryFeedback).where(eq(discoveryFeedback.dishId, dishId));
  return rows.map((r) => ({ memberId: r.memberId, keep: r.keep }));
}

/** Per discovery: when it was first eaten and how many members want to keep it. */
export async function getDiscoveryStates(
  db: Db,
): Promise<Map<string, { firstEatenOn: string | null; keepCount: number; answered: number }>> {
  const [rows, feedback] = await Promise.all([
    db.select({ id: dishes.id, firstEatenOn: dishes.firstEatenOn }).from(dishes).where(eq(dishes.status, 'discovery')),
    db.select().from(discoveryFeedback),
  ]);
  return new Map(
    rows.map((d) => {
      const mine = feedback.filter((f) => f.dishId === d.id);
      return [d.id, { firstEatenOn: d.firstEatenOn, keepCount: mine.filter((f) => f.keep).length, answered: mine.length }];
    }),
  );
}

/** "Refaire la fiche": asks the AI to describe an existing dish again (keeps its name) and finds a new photo. */
export async function reenrichDish(db: Db, ai: Ai, dishId: string, photos: PhotoFinder = findPhoto): Promise<Dish> {
  const [current] = await db.select().from(dishes).where(eq(dishes.id, dishId));
  if (!current) throw new Error('Plat introuvable');
  const rules = await kosherRules(db);
  const e = await ai.enrichDish(current.name, rules);
  if (e.rejected) throw new KosherError(e.rejected.reason);
  if (e.needsReview) throw new Error('L’IA ne répond pas, réessaie plus tard');
  const check = checkKosher({ ...e, name: current.name }, rules);
  if (!check.ok) throw new KosherError(check.violations.map(describeViolation).join(' · '));
  const [row] = await db
    .update(dishes)
    .set({
      description: e.description,
      ingredients: e.ingredients,
      kosherCategory: e.kosherCategory,
      tags: e.tags,
      prepMinutes: e.prepMinutes,
      adaptationNote: e.adaptation.changed ? e.adaptation.note : null,
      photoUrl: (await photos(e.photoQuery || current.name)) ?? current.photoUrl,
      needsReview: false,
    })
    .where(eq(dishes.id, dishId))
    .returning();
  return row;
}
