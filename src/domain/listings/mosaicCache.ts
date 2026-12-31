/**
 * Edge Cache API helper for mosaic HTML fragments.
 * Avoids AISKIMO_CACHE KV writes (Free-plan write budget).
 */

export const MOSAIC_CACHE_TTL_SECONDS = 300;

export type MosaicCacheStorage = {
  match(request: RequestInfo): Promise<Response | undefined>;
  put(request: RequestInfo, response: Response): Promise<void>;
};

/** Stable internal URL key for Cache API entries. */
export function mosaicCacheRequest(key: string): Request {
  return new Request(`https://aiskimo-mosaic-cache.internal/${encodeURIComponent(key)}`);
}

/**
 * Return cached mosaic HTML or build + store for TTL seconds.
 * Failures fall through to a fresh build (never throw for cache misses).
 */
export async function getCachedMosaicHtml(
  cache: MosaicCacheStorage | undefined,
  key: string,
  build: () => string,
  ttlSeconds = MOSAIC_CACHE_TTL_SECONDS,
): Promise<string> {
  if (!cache) return build();
  const req = mosaicCacheRequest(key);
  try {
    const hit = await cache.match(req);
    if (hit) {
      const text = await hit.text();
      if (text) return text;
    }
  } catch {
    // ignore cache read errors
  }

  const html = build();
  try {
    await cache.put(
      req,
      new Response(html, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': `public, max-age=${ttlSeconds}`,
        },
      }),
    );
  } catch {
    // ignore cache write errors
  }
  return html;
}

/** Time-bucket so keys rotate with TTL without needing invalidation writes. */
export function mosaicCacheBucket(nowMs = Date.now(), ttlSeconds = MOSAIC_CACHE_TTL_SECONDS): number {
  return Math.floor(nowMs / (ttlSeconds * 1000));
}
