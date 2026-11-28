import { neon } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { env } from '@/lib/env';
import * as schema from './schema';

/** Shared database type: Neon in production, node-postgres locally, PGlite in unit tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let instance: Db | undefined;

export function isNeonUrl(url: string): boolean {
  return /\.neon\.tech|neon\.build/.test(url);
}

export function getDb(): Db {
  if (instance) return instance;
  const url = env().DATABASE_URL;
  instance = isNeonUrl(url)
    ? (drizzleNeon(neon(url), { schema }) as unknown as Db)
    : (drizzlePg(new Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX ?? 5) }), { schema }) as unknown as Db);
  return instance;
}
