'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import type { Slot } from '@/domain/types';
import { log } from '@/lib/log';
import { appAi } from '@/services/app';
import { requireMember } from '@/services/identity';
import { clearBusyEvening, declareAbsence, refreshAlternative, removeAbsence, setBusyEvening } from '@/services/week';

async function refreshMeals(mealIds: string[]) {
  const db = getDb();
  const ai = await appAi(db);
  for (const id of mealIds) {
    try {
      await refreshAlternative(db, ai, id);
    } catch (error) {
      log.error('refreshAlternative after absence failed', { mealId: id, error: String(error) });
    }
  }
  revalidatePath('/');
  revalidatePath('/semaine');
  revalidatePath('/chef');
  revalidatePath('/absences');
}

export async function setAbsenceAction(date: string, slot: Slot | null, absent: boolean, note?: string): Promise<void> {
  const me = await requireMember();
  const db = getDb();
  const affected = absent ? await declareAbsence(db, me.id, date, slot, note) : await removeAbsence(db, me.id, date, slot);
  await refreshMeals(affected);
}

export async function setBusyEveningAction(date: string, busy: boolean, note?: string): Promise<void> {
  const me = await requireMember();
  const db = getDb();
  const affected = busy ? await setBusyEvening(db, date, note ?? null, me.id) : await clearBusyEvening(db, date);
  await refreshMeals(affected);
}
