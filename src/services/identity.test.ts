import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { members } from '@/db/schema';
import {
  createMember,
  ForbiddenError,
  memberFromToken,
  regenerateToken,
  requireBoss,
  requireMember,
  UnauthorizedError,
} from './identity';

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

describe('identity', () => {
  it('token round-trips to member', async () => {
    const { member, token } = await createMember(db, { name: 'Léo', role: 'member', color: '#000' });
    expect((await memberFromToken(db, token))?.id).toBe(member.id);
    expect(await memberFromToken(db, 'nope')).toBeNull();
    expect(token.length).toBeGreaterThanOrEqual(40);
  });

  it('stored hash is not the token', async () => {
    const { token } = await createMember(db, { name: 'Léo', role: 'member', color: '#000' });
    const [row] = await db.select().from(members);
    expect(row.tokenHash).not.toBe(token);
    expect(row.tokenHash).toHaveLength(64);
  });

  it('regenerate invalidates old token', async () => {
    const { member, token } = await createMember(db, { name: 'Léo', role: 'member', color: '#000' });
    const fresh = await regenerateToken(db, member.id);
    expect(await memberFromToken(db, token)).toBeNull();
    expect((await memberFromToken(db, fresh))?.id).toBe(member.id);
  });

  it('requireBoss rejects member', async () => {
    const { member } = await createMember(db, { name: 'Léo', role: 'member', color: '#000' });
    await expect(requireBoss(async () => member)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('requireBoss accepts either boss', async () => {
    const mum = await createMember(db, { name: 'Maman', role: 'boss', color: '#000' });
    const dad = await createMember(db, { name: 'Papa', role: 'boss', color: '#111' });
    expect((await requireBoss(async () => mum.member)).id).toBe(mum.member.id);
    expect((await requireBoss(async () => dad.member)).id).toBe(dad.member.id);
  });

  it('requireMember rejects anonymous', async () => {
    await expect(requireMember(async () => null)).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
