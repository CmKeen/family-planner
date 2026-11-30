import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db } from './client';
import * as schema from './schema';

const TABLES = [
  'activity_events',
  'habits',
  'week_notes',
  'notification_log',
  'push_subscriptions',
  'discovery_feedback',
  'busy_evenings',
  'absences',
  'comments',
  'votes',
  'meals',
  'weeks',
  'dish_opinions',
  'dishes',
  'members',
  'settings',
];

let shared: Promise<Db> | undefined;

async function boot(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, '../../drizzle') });
  return db as unknown as Db;
}

/**
 * An empty, migrated in-memory Postgres. Booting PGlite is slow, so one instance is shared per
 * test file (tests in a file run sequentially) and wiped before each use.
 */
export async function createTestDb(): Promise<Db> {
  shared ??= boot();
  const db = await shared;
  await db.execute(sql.raw(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`));
  return db;
}
