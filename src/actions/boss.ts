'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import type { Settings } from '@/domain/settings';
import { nextWeekStart } from '@/domain/time';
import { appAi } from '@/services/app';
import { regenerateToken, requireBoss } from '@/services/identity';
import { updateSettings } from '@/services/settings';
import {
  acceptAlternative,
  dismissAlternative,
  lockWeek,
  proposeAlternative,
  regenerateWeek,
  releaseWeek,
  restoreMeal,
  setMealDish,
  type MealSnapshot,
} from '@/services/week';
import { dishes } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { log } from '@/lib/log';
import { catalogueShortfall, draftAndAnnounce } from '@/services/tick';
import { webPushSender } from '@/services/push';
import { notifyWeekLocked, notifyMenuReady } from '@/services/notifications';
import { env } from '@/lib/env';

function refreshViews() {
  revalidatePath('/');
  revalidatePath('/semaine');
  revalidatePath('/chef');
}

export async function acceptAlternativeAction(mealId: string): Promise<void> {
  const me = await requireBoss();
  await acceptAlternative(getDb(), mealId, me.id);
  refreshViews();
}

export async function dismissAlternativeAction(mealId: string): Promise<void> {
  await requireBoss();
  await dismissAlternative(getDb(), mealId);
  refreshViews();
}

export async function setMealDishAction(
  mealId: string,
  dishId: string | null,
): Promise<{ previousDishId: string | null; snapshot: MealSnapshot }> {
  const me = await requireBoss();
  const r = await setMealDish(getDb(), mealId, dishId || null, me.id);
  refreshViews();
  return r;
}

export async function lockWeekAction(weekId: string): Promise<void> {
  const me = await requireBoss();
  const db = getDb();
  if (await lockWeek(db, weekId, me.id)) await notifyWeekLocked(db, weekId);
  refreshViews();
}

export async function releaseWeekAction(weekId: string): Promise<void> {
  await requireBoss();
  const db = getDb();
  if (await releaseWeek(db, weekId)) await notifyMenuReady(db, weekId);
  refreshViews();
}

/** "Préparer le menu": draft next week without waiting for the scheduled time, once the catalogue can fill it. */
export async function generateDraftAction(): Promise<{ ok: true; weekId: string } | { ok: false; error: string }> {
  await requireBoss();
  const db = getDb();
  const ws = nextWeekStart(new Date());
  const missing = await catalogueShortfall(db, ws);
  if (missing > 0) {
    return { ok: false, error: `Ajoute encore ${missing} plat${missing > 1 ? 's' : ''} dans « Plats » pour remplir une semaine.` };
  }
  const { weekId } = await draftAndAnnounce(db, await appAi(db), ws, new Date(), webPushSender);
  refreshViews();
  return { ok: true, weekId };
}

/** "Refaire le menu" refuses too, while the catalogue can't fill a week. */
async function assertCatalogueReady(db: ReturnType<typeof getDb>) {
  const missing = await catalogueShortfall(db, nextWeekStart(new Date()));
  if (missing > 0) throw new Error(`Ajoute encore ${missing} plat${missing > 1 ? 's' : ''} dans « Plats » avant de refaire le menu.`);
}

export async function updateSettingsAction(patch: Partial<Settings>): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireBoss();
  try {
    await updateSettings(getDb(), patch);
    revalidatePath('/chef/reglages');
    return { ok: true };
  } catch {
    return { ok: false, error: 'Réglage invalide' };
  }
}

export async function regenerateLinkAction(memberId: string): Promise<string> {
  await requireBoss();
  const token = await regenerateToken(getDb(), memberId);
  return `${env().APP_URL.replace(/\/$/, '')}/m/${token}`;
}

/** "Refaire le menu" for a week not yet locked (e.g. after filling the catalogue). */
export async function regenerateWeekAction(weekId: string, extraText?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireBoss();
  const db = getDb();
  try {
    await assertCatalogueReady(db);
    await regenerateWeek(db, await appAi(db), weekId, new Date(), { text: String(extraText ?? ''), authorId: me.id });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur' };
  }
  refreshViews();
  return { ok: true };
}

/** "Une idée de l'IA" in the edit sheet: shown to the parent first, applied only if they tap it. */
export async function aiIdeaAction(
  mealId: string,
): Promise<{ dishId: string; name: string; photoUrl: string | null; reason: string } | null> {
  await requireBoss();
  const db = getDb();
  try {
    const idea = await proposeAlternative(db, await appAi(db), mealId);
    if (!idea) return null;
    const [dish] = await db.select().from(dishes).where(eq(dishes.id, idea.dishId));
    return dish ? { dishId: dish.id, name: dish.name, photoUrl: dish.photoUrl, reason: idea.reason } : null;
  } catch (error) {
    log.error('aiIdeaAction failed', { mealId, error: String(error) });
    return null;
  }
}

const idOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** "Annuler" after a change from the edit sheet: puts the meal back exactly as it was. */
export async function restoreMealAction(mealId: string, snapshot: MealSnapshot): Promise<void> {
  const me = await requireBoss();
  const changedAt = idOrNull(snapshot?.changedAt);
  await restoreMeal(
    getDb(),
    mealId,
    {
      dishId: idOrNull(snapshot?.dishId),
      emptyReason: idOrNull(snapshot?.emptyReason),
      alternativeDishId: idOrNull(snapshot?.alternativeDishId),
      alternativeReason: idOrNull(snapshot?.alternativeReason),
      changedAt: changedAt && !Number.isNaN(Date.parse(changedAt)) ? changedAt : null,
    },
    me.id,
  );
  refreshViews();
}
