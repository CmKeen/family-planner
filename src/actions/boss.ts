'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import type { Settings } from '@/domain/settings';
import { nextWeekStart } from '@/domain/time';
import { appAi } from '@/services/app';
import { regenerateToken, requireBoss } from '@/services/identity';
import { updateSettings } from '@/services/settings';
import { acceptAlternative, createDraft, dismissAlternative, lockWeek, releaseWeek, setMealDish } from '@/services/week';
import { notifyWeekLocked, notifyMenuReady } from '@/services/notifications';
import { env } from '@/lib/env';

function refreshViews() {
  revalidatePath('/');
  revalidatePath('/semaine');
  revalidatePath('/chef');
}

export async function acceptAlternativeAction(mealId: string): Promise<void> {
  await requireBoss();
  await acceptAlternative(getDb(), mealId);
  refreshViews();
}

export async function dismissAlternativeAction(mealId: string): Promise<void> {
  await requireBoss();
  await dismissAlternative(getDb(), mealId);
  refreshViews();
}

export async function setMealDishAction(mealId: string, dishId: string | null): Promise<void> {
  await requireBoss();
  await setMealDish(getDb(), mealId, dishId);
  refreshViews();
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
  await releaseWeek(db, weekId);
  await notifyMenuReady(db, weekId);
  refreshViews();
}

/** "Générer maintenant": draft next week without waiting for the scheduled time. */
export async function generateDraftAction(): Promise<string> {
  await requireBoss();
  const db = getDb();
  const week = await createDraft(db, await appAi(db), nextWeekStart(new Date()), new Date());
  if (week.status === 'open') await notifyMenuReady(db, week.id);
  refreshViews();
  return week.id;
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
