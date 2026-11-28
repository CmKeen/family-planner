import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { members, type Member } from '@/db/schema';

export const COOKIE_NAME = 'fm_token';
export const COOKIE_MAX_AGE = 400 * 24 * 60 * 60; // the browser maximum

export class UnauthorizedError extends Error {
  constructor() {
    super('Non identifié');
  }
}
export class ForbiddenError extends Error {
  constructor() {
    super('Réservé aux parents');
  }
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

export async function createMember(
  db: Db,
  input: { name: string; role: 'boss' | 'member'; color: string },
): Promise<{ member: Member; token: string }> {
  const token = newToken();
  const [member] = await db
    .insert(members)
    .values({ ...input, tokenHash: hash(token) })
    .returning();
  return { member, token };
}

export async function memberFromToken(db: Db, token: string): Promise<Member | null> {
  if (!token) return null;
  const [m] = await db.select().from(members).where(eq(members.tokenHash, hash(token)));
  return m ?? null;
}

export async function regenerateToken(db: Db, memberId: string): Promise<string> {
  const token = newToken();
  await db.update(members).set({ tokenHash: hash(token) }).where(eq(members.id, memberId));
  return token;
}

export type MemberResolver = () => Promise<Member | null>;

/** The member identified by this phone's cookie, or null. */
export async function getCurrentMember(): Promise<Member | null> {
  const { cookies } = await import('next/headers');
  const { getDb } = await import('@/db/client');
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  return token ? memberFromToken(getDb(), token) : null;
}

export async function requireMember(resolve: MemberResolver = getCurrentMember): Promise<Member> {
  const m = await resolve();
  if (!m) throw new UnauthorizedError();
  return m;
}

export async function requireBoss(resolve: MemberResolver = getCurrentMember): Promise<Member> {
  const m = await requireMember(resolve);
  if (m.role !== 'boss') throw new ForbiddenError();
  return m;
}
