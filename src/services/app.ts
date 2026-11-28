import { getAi, type Ai } from '@/ai';
import type { Db } from '@/db/client';
import { members } from '@/db/schema';
import { getSettings } from './settings';

/** The configured AI, briefed with the family's first names. */
export async function appAi(db: Db): Promise<Ai> {
  const [settings, rows] = await Promise.all([getSettings(db), db.select().from(members)]);
  return getAi(settings, Object.fromEntries(rows.map((m) => [m.id, m.name])));
}
