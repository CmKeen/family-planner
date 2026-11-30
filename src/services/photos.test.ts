import { afterEach, describe, expect, it, vi } from 'vitest';
import { findPhoto, searchPhotos, trackPhotoDownload } from './photos';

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

describe('searchPhotos', () => {
  const result = {
    urls: { regular: 'https://img/regular', small: 'https://img/small' },
    user: { name: 'Ana', links: { html: 'https://unsplash.com/@ana' } },
    links: { download_location: 'https://api.unsplash.com/photos/x/download' },
  };

  it('searchPhotos asks for 9 per page and maps results', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ results: [result] })));
    vi.stubGlobal('fetch', fetchMock);
    expect(await searchPhotos('Tacos', 2, 'k')).toEqual([
      {
        url: 'https://img/regular',
        thumbUrl: 'https://img/small',
        author: 'Ana',
        authorUrl: 'https://unsplash.com/@ana',
        downloadLocation: 'https://api.unsplash.com/photos/x/download',
      },
    ]);
    const url = String((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(url).toContain('per_page=9');
    expect(url).toContain('page=2');
  });

  it('searchPhotos returns [] on HTTP error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })));
    expect(await searchPhotos('Tacos', 1, 'k')).toEqual([]);
  });

  it('trackPhotoDownload calls the download location with the client id', async () => {
    const fetchMock = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    await trackPhotoDownload('https://api.unsplash.com/photos/x/download', 'k');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.unsplash.com/photos/x/download');
    expect((init.headers as Record<string, string>).Authorization).toBe('Client-ID k');
  });
});
