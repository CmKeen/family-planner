/**
 * Creates the family members and prints their personal links.
 * Usage: npm run setup:family -- "Maman:boss" "Papa:boss" "Léo:member" "Emma:member" [--regenerate]
 * CLI script: console output is intended here.
 */
import { eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { members } from '@/db/schema';
import { createMember, regenerateToken } from '@/services/identity';
import { env } from '@/lib/env';

const COLORS = ['#B5562F', '#3E6B48', '#C9A227', '#4A6FA5', '#8E4A7E', '#2B211A'];

async function main() {
  const args = process.argv.slice(2);
  const regenerate = args.includes('--regenerate');
  const specs = args.filter((a) => !a.startsWith('--'));
  if (specs.length === 0) {
    console.error('Usage: npm run setup:family -- "Maman:boss" "Papa:boss" "Léo:member" "Emma:member"');
    process.exit(1);
  }
  const db = getDb();
  const base = env().APP_URL.replace(/\/$/, '');

  for (const [i, spec] of specs.entries()) {
    const [name, role = 'member'] = spec.split(':');
    if (role !== 'boss' && role !== 'member') throw new Error(`Rôle invalide pour ${name}: ${role}`);
    const [existing] = await db.select().from(members).where(eq(members.name, name));
    let token: string;
    if (existing) {
      if (!regenerate) {
        console.warn(`${name} existe déjà (ajoute --regenerate pour un nouveau lien)`);
        continue;
      }
      token = await regenerateToken(db, existing.id);
    } else {
      token = (await createMember(db, { name, role, color: COLORS[i % COLORS.length] })).token;
    }
    console.info(`${name.padEnd(10)} ${role.padEnd(6)} ${base}/m/${token}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
