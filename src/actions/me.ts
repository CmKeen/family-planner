'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db/client';
import type { NotifyPrefs } from '@/db/schema';
import { requireMember } from '@/services/identity';
import { setNotifyPrefs } from '@/services/push';

export async function setNotifyPrefsAction(prefs: Partial<NotifyPrefs>): Promise<NotifyPrefs> {
  const me = await requireMember();
  const next = await setNotifyPrefs(getDb(), me.id, prefs);
  revalidatePath('/moi');
  return next;
}
