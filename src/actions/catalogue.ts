'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { parseDishPatch } from '@/domain/dishPatch';
import { parseDishList } from '@/domain/text';
import type { Opinion } from '@/domain/types';
import { appAi } from '@/services/app';
import {
  addAiDiscoveries,
  addDishesByName,
  archiveDish,
  promoteToClassic,
  reenrichDish,
  setOpinion,
  updateDish,
  type DishPatch,
} from '@/services/catalogue';
import { requireBoss, requireMember } from '@/services/identity';

export type AddDishesResult = { added: string[]; rejected: { name: string; reason: string }[]; duplicates: string[] };

export async function addDishesAction(text: string, status: 'classic' | 'discovery'): Promise<AddDishesResult> {
  const me = await requireMember();
  // Only bosses add classics directly; anyone can add a discovery.
  const effective = status === 'classic' && me.role !== 'boss' ? 'discovery' : status;
  const db = getDb();
  const r = await addDishesByName(db, await appAi(db), parseDishList(text), { status: effective, createdBy: me.id });
  revalidatePath('/catalogue');
  return { added: r.added.map((d) => d.name), rejected: r.rejected, duplicates: r.duplicates };
}

export async function suggestDiscoveriesAction(count = 3): Promise<string[]> {
  await requireBoss();
  const db = getDb();
  const added = await addAiDiscoveries(db, await appAi(db), count);
  revalidatePath('/catalogue');
  return added.map((d) => d.name);
}

export async function setOpinionAction(dishId: string, value: Opinion | null): Promise<void> {
  const me = await requireMember();
  await setOpinion(getDb(), me.id, dishId, value);
  revalidatePath('/catalogue');
}

export async function archiveDishAction(dishId: string): Promise<void> {
  await requireBoss();
  await archiveDish(getDb(), dishId);
  revalidatePath('/catalogue');
}

export async function promoteDishAction(dishId: string): Promise<void> {
  await requireBoss();
  await promoteToClassic(getDb(), dishId);
  revalidatePath('/catalogue');
}

export async function updateDishAction(dishId: string, input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireBoss();
  const parsed = parseDishPatch(input);
  if (!parsed.ok) return parsed;
  try {
    await updateDish(getDb(), dishId, parsed.patch as DishPatch);
    revalidatePath('/catalogue');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur' };
  }
}

export async function reenrichDishAction(dishId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireBoss();
  const db = getDb();
  try {
    await reenrichDish(db, await appAi(db), dishId);
    revalidatePath('/catalogue');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur' };
  }
}
