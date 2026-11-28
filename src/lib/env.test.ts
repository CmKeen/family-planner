import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

describe('parseEnv', () => {
  it('accepts the minimal required variables', () => {
    const env = parseEnv({ DATABASE_URL: 'postgres://x', CRON_SECRET: 's', APP_URL: 'http://localhost:3000' });
    expect(env.DATABASE_URL).toBe('postgres://x');
    expect(env.DEEPSEEK_API_KEY).toBeUndefined();
  });

  it('throws naming the missing DATABASE_URL', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });
});
