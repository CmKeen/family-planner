'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import { promoteToClassic, setDiscoveryFeedback } from '@/services/catalogue';
import { requireBoss, requireMember } from '@/services/identity';

export async function discoveryFeedbackAction(dishId: string, keep: boolean): Promise<void> {
  const me = await requireMember();
  await setDiscoveryFeedback(getDb(), dishId, me.id, keep);
  revalidatePath(`/decouverte/${dishId}`);
}

export async function makeClassicAction(dishId: string): Promise<void> {
  await requireBoss();
  await promoteToClassic(getDb(), dishId);
  revalidatePath(`/decouverte/${dishId}`);
  revalidatePath('/catalogue');
}
