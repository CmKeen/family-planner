import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { settings as settingsTable } from '@/db/schema';
import { DEFAULT_SETTINGS, SettingsSchema, type Settings } from '@/domain/settings';

export async function getSettings(db: Db): Promise<Settings> {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.id, 1));
  if (!row) return DEFAULT_SETTINGS;
  // Merge onto defaults so settings added in later versions get their default value.
  const parsed = SettingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...(row.data as object) });
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function updateSettings(db: Db, patch: Partial<Settings>): Promise<Settings> {
  const merged = SettingsSchema.parse({ ...(await getSettings(db)), ...patch });
  await db
    .insert(settingsTable)
    .values({ id: 1, data: merged })
    .onConflictDoUpdate({ target: settingsTable.id, set: { data: merged } });
  return merged;
}
