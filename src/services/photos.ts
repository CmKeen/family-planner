import { log } from '@/lib/log';

export type PhotoFinder = (query: string) => Promise<string | null>;

/** First portrait Unsplash photo for a dish, or null (no key, no result, or error). */
export async function findPhoto(query: string, accessKey = process.env.UNSPLASH_ACCESS_KEY): Promise<string | null> {
  if (!accessKey) return null;
  const url = new URL('https://api.unsplash.com/search/photos');
  url.searchParams.set('query', `${query} plat`);
  url.searchParams.set('per_page', '1');
  url.searchParams.set('orientation', 'portrait');
  url.searchParams.set('content_filter', 'high');
  try {
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Client-ID ${accessKey}`, 'Accept-Version': 'v1' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      log.warn('Unsplash search failed', { status: res.status, query });
      return null;
    }
    const data = (await res.json()) as { results?: { urls?: { regular?: string } }[] };
    return data.results?.[0]?.urls?.regular ?? null;
  } catch (error) {
    log.warn('Unsplash search error', { query, error: String(error) });
    return null;
  }
}
