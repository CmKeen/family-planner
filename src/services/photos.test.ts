import { afterEach, describe, expect, it, vi } from 'vitest';
import { findPhoto } from './photos';

afterEach(() => vi.unstubAllGlobals());

describe('findPhoto', () => {
  it('findPhoto returns null without key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await findPhoto('Tacos', undefined)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns the first portrait result', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ results: [{ urls: { regular: 'https://images.unsplash.com/x' } }] })),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await findPhoto('Tacos', 'k')).toBe('https://images.unsplash.com/x');
    const url = String((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(url).toContain('orientation=portrait');
    expect(url).toContain('query=Tacos');
  });

  it('returns null on HTTP error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 403 })));
    expect(await findPhoto('Tacos', 'k')).toBeNull();
  });
});
