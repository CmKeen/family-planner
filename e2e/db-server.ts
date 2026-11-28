/**
 * Local Postgres for end-to-end tests and demos, with no Docker: PGlite served over the Postgres
 * wire protocol, migrated and seeded with a family, a catalogue and an open week.
 * Writes the members' personal tokens to e2e/.tokens.json.
 * CLI script: console output is intended.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createAi } from '../src/ai';
import type { Db } from '../src/db/client';
import * as schema from '../src/db/schema';
import { seedCatalog, seedFamily } from '../src/services/fixtures';
import { createDraft } from '../src/services/week';
import { nextWeekStart } from '../src/domain/time';

const PORT = Number(process.env.E2E_DB_PORT ?? 5433);

async function main() {
  const pg = new PGlite();
  const db = drizzle(pg, { schema }) as unknown as Db;
  await migrate(drizzle(pg, { schema }), { migrationsFolder: path.resolve(__dirname, '../drizzle') });
  const fam = await seedFamily(db);
  await seedCatalog(db);
  const now = new Date();
  await createDraft(db, createAi(null), nextWeekStart(now), now);
  writeFileSync(path.resolve(__dirname, '.tokens.json'), JSON.stringify(fam.tokens, null, 2));

  const server = new PGLiteSocketServer({ db: pg, port: PORT, host: '127.0.0.1', maxConnections: 20 });
  await server.start();
  console.info(`e2e database ready on postgres://postgres@127.0.0.1:${PORT}/postgres`);
  const stop = async () => {
    await server.stop();
    await pg.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
