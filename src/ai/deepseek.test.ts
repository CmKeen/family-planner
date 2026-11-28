import { afterEach, describe, expect, it, vi } from 'vitest';
import { deepseekClient } from './deepseek';

afterEach(() => vi.unstubAllGlobals());

describe('deepseekClient', () => {
  it('deepseek client sends json_object and parses content', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":1}' } }] }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const out = await deepseekClient('key').completeJson('sys', 'user', 1000);
    expect(out).toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    const body = JSON.parse(init.body as string);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.model).toBe('deepseek-chat');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer key');
  });

  it('throws on HTTP error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));
    await expect(deepseekClient('key').completeJson('s', 'u', 1000)).rejects.toThrow(/500/);
  });
});
