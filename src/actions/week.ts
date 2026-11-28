'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { appAi } from '@/services/app';
import { requireMember } from '@/services/identity';
import { log } from '@/lib/log';
import { addComment, refreshAlternative, vote } from '@/services/week';

function refreshViews() {
  revalidatePath('/');
  revalidatePath('/semaine');
  revalidatePath('/chef');
}

/** Prepare an alternative for the boss; never let an AI hiccup break the member's reaction. */
async function safeRefresh(mealId: string, opts?: Parameters<typeof refreshAlternative>[3]) {
  const db = getDb();
  try {
    await refreshAlternative(db, await appAi(db), mealId, opts);
  } catch (error) {
    log.error('refreshAlternative failed', { mealId, error: String(error) });
  }
}

export async function voteAction(mealId: string, value: 'up' | 'down' | null): Promise<void> {
  const me = await requireMember();
  await vote(getDb(), mealId, me.id, value);
  if (value === 'down') await safeRefresh(mealId);
  refreshViews();
}

export async function commentAction(mealId: string, text: string): Promise<void> {
  const me = await requireMember();
  await addComment(getDb(), mealId, me.id, 'comment', text);
  refreshViews();
}

export async function suggestAction(mealId: string, text: string): Promise<void> {
  const me = await requireMember();
  await addComment(getDb(), mealId, me.id, 'suggestion', text);
  await safeRefresh(mealId, { suggestion: { text, memberId: me.id } });
  refreshViews();
}
