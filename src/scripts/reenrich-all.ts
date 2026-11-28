/**
 * Re-describes every active dish with the current AI instructions and refreshes its photo.
 * Usage: DEEPSEEK_API_KEY=… UNSPLASH_ACCESS_KEY=… npx tsx --env-file=.env.local src/scripts/reenrich-all.ts
 * CLI script: console output is intended.
 */
import { ne } from 'drizzle-orm';
import { createAi } from '@/ai';
import { deepseekClient } from '@/ai/deepseek';
import { getDb } from '@/db/client';
import { dishes, members } from '@/db/schema';
import { reenrichDish } from '@/services/catalogue';

async function main() {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new Error('DEEPSEEK_API_KEY missing');
  const db = getDb();
  const names = Object.fromEntries((await db.select().from(members)).map((m) => [m.id, m.name]));
  const ai = createAi(deepseekClient(key), names);
  for (const d of await db.select().from(dishes).where(ne(dishes.status, 'archived'))) {
    try {
      const r = await reenrichDish(db, ai, d.id);
      console.info(`✓ ${r.name} [${r.kosherCategory}] ${r.description}`);
    } catch (e) {
      console.warn(`✗ ${d.name}: ${e instanceof Error ? e.message : e}`);
    }
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error(e);
  process.exit(1);
});
