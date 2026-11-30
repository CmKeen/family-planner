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
import { searchPhotos, trackPhotoDownload, type PhotoResult } from '@/services/photos';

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

export async function searchPhotosAction(query: string, page: number): Promise<PhotoResult[]> {
  await requireBoss();
  const q = query.trim().slice(0, 80);
  if (!q) return [];
  return searchPhotos(q, Math.max(1, Math.min(20, Math.floor(page) || 1)));
}

/** Only Unsplash addresses are accepted: the photo comes from the browser, and the download ping carries our key. */
function isUnsplash(url: string, host: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === host;
  } catch {
    return false;
  }
}

export async function choosePhotoAction(dishId: string, photo: PhotoResult): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireBoss();
  if (!isUnsplash(photo.url, 'images.unsplash.com')) return { ok: false, error: 'Photo invalide' };
  try {
    await updateDish(getDb(), dishId, { photoUrl: photo.url });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur' };
  }
  if (isUnsplash(photo.downloadLocation, 'api.unsplash.com')) await trackPhotoDownload(photo.downloadLocation);
  revalidatePath('/catalogue');
  revalidatePath('/semaine');
  revalidatePath('/');
  return { ok: true };
}
