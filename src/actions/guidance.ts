'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { WEEKDAYS, type Slot, type Weekday } from '@/domain/types';
import { addNote, deleteNote, NoteError, saveHabit } from '@/services/guidance';
import { requireBoss, requireMember } from '@/services/identity';

function refreshViews() {
  revalidatePath('/semaine');
  revalidatePath('/chef');
  revalidatePath('/chef/reglages');
}

export async function addNoteAction(text: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireMember();
  try {
    await addNote(getDb(), me.id, String(text ?? ''));
  } catch (e) {
    if (e instanceof NoteError) return { ok: false, error: e.message };
    throw e;
  }
  refreshViews();
  return { ok: true };
}

export async function deleteNoteAction(noteId: string): Promise<void> {
  const me = await requireMember();
  await deleteNote(getDb(), noteId, me);
  refreshViews();
}

export async function saveHabitAction(input: {
  weekday: Weekday;
  slot: Slot;
  text: string;
  pinnedDishId: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireBoss();
  if (!WEEKDAYS.includes(input.weekday) || (input.slot !== 'lunch' && input.slot !== 'dinner')) {
    return { ok: false, error: 'Repas inconnu' };
  }
  try {
    await saveHabit(getDb(), { ...input, text: String(input.text ?? ''), pinnedDishId: input.pinnedDishId || null }, me.id);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur' };
  }
  refreshViews();
  return { ok: true };
}
