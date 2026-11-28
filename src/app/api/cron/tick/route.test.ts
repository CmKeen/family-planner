import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/tick', () => ({ runTick: vi.fn(async () => ['draft:2026-12-07']) }));
vi.mock('@/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@/services/app', () => ({ appAi: async () => ({}) }));

import { GET } from './route';

describe('GET /api/cron/tick', () => {
  it('401 without bearer', async () => {
    process.env.CRON_SECRET = 'secret';
    expect((await GET(new Request('http://x/api/cron/tick'))).status).toBe(401);
    expect((await GET(new Request('http://x/api/cron/tick', { headers: { Authorization: 'Bearer nope' } }))).status).toBe(401);
  });

  it('runs the tick with the right bearer', async () => {
    process.env.CRON_SECRET = 'secret';
    const res = await GET(new Request('http://x/api/cron/tick', { headers: { Authorization: 'Bearer secret' } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ actions: ['draft:2026-12-07'] });
  });
});
