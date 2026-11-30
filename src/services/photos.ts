import { log } from '@/lib/log';

export type PhotoFinder = (query: string) => Promise<string | null>;

export type PhotoResult = { url: string; thumbUrl: string; author: string; authorUrl: string; downloadLocation: string };

const PER_PAGE = 9;

type UnsplashPhoto = {
  urls?: { regular?: string; small?: string };
  user?: { name?: string; links?: { html?: string } };
  links?: { download_location?: string };
};

/** One page of portrait Unsplash photos for a dish ([] when there is no key, no result, or an error). */
export async function searchPhotos(query: string, page = 1, accessKey = process.env.UNSPLASH_ACCESS_KEY): Promise<PhotoResult[]> {
  if (!accessKey) return [];
  const url = new URL('https://api.unsplash.com/search/photos');
  url.searchParams.set('query', `${query} plat`);
  url.searchParams.set('per_page', String(PER_PAGE));
  url.searchParams.set('page', String(page));
  url.searchParams.set('orientation', 'portrait');
  url.searchParams.set('content_filter', 'high');
  try {
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Client-ID ${accessKey}`, 'Accept-Version': 'v1' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      log.warn('Unsplash search failed', { status: res.status, query });
      return [];
    }
    const data = (await res.json()) as { results?: UnsplashPhoto[] };
    return (data.results ?? [])
      .filter((r) => r.urls?.regular)
      .map((r) => ({
        url: r.urls!.regular!,
        thumbUrl: r.urls?.small ?? r.urls!.regular!,
        author: r.user?.name ?? 'Unsplash',
        authorUrl: r.user?.links?.html ?? 'https://unsplash.com',
        downloadLocation: r.links?.download_location ?? '',
      }));
  } catch (error) {
    log.warn('Unsplash search error', { query, error: String(error) });
    return [];
  }
}

/** First portrait Unsplash photo for a dish, or null (no key, no result, or error). */
export async function findPhoto(query: string, accessKey = process.env.UNSPLASH_ACCESS_KEY): Promise<string | null> {
  return (await searchPhotos(query, 1, accessKey))[0]?.url ?? null;
}

/** Tells Unsplash a photo was chosen (required by their API guidelines). Never throws. */
export async function trackPhotoDownload(downloadLocation: string, accessKey = process.env.UNSPLASH_ACCESS_KEY): Promise<void> {
  if (!accessKey || !downloadLocation) return;
  try {
    await fetch(downloadLocation, {
      headers: { Authorization: `Client-ID ${accessKey}`, 'Accept-Version': 'v1' },
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    log.warn('Unsplash download tracking failed', { error: String(error) });
  }
}
