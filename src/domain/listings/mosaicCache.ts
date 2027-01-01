/**
 * Edge Cache API helpers for SSR page HTML.
 * Lookups happen *before* DB work so hits skip Postgres entirely.
 */

/**
 * Bump when SSR HTML, DESIGN_CSS, or served UI scripts change.
 * Included in Cache API + text KV keys so a new deploy never serves old design HTML.
 */
export const SSR_DESIGN_CACHE_VERSION = 'v6';

/** Edge Cache API TTL for SSR HTML (~10 minutes). */
export const SSR_CACHE_TTL_SECONDS = 600;

/** Longer edge TTL for compare / is-safe / hubs / alternatives. */
export const EDGE_HTML_TTL_SECONDS = 3600;

export type MosaicCacheStorage = {
  match(request: RequestInfo): Promise<Response | undefined>;
  put(request: RequestInfo, response: Response): Promise<void>;
};

/** Stable internal URL key for Cache API entries. */
export function mosaicCacheRequest(key: string): Request {
  return new Request(`https://aiskimo-ssr-cache.internal/${encodeURIComponent(key)}`);
}

/** Time-bucket so keys rotate with TTL without needing invalidation writes. */
export function mosaicCacheBucket(nowMs = Date.now(), ttlSeconds = SSR_CACHE_TTL_SECONDS): number {
  return Math.floor(nowMs / (ttlSeconds * 1000));
}

/**
 * Optional per-deploy id (Workers version metadata or AISKIMO_DEPLOY_ID).
 * Combined with {@link SSR_DESIGN_CACHE_VERSION} so each upload gets a fresh key space.
 */
export function ssrDesignCacheToken(deployId?: string | null): string {
  const id = (deployId || '').trim();
  return id ? `${SSR_DESIGN_CACHE_VERSION}.${id}` : SSR_DESIGN_CACHE_VERSION;
}

/** Cache API / logical key for an SSR page: parts + design/deploy version + time bucket. */
export function ssrPageCacheKey(
  parts: Array<string | number>,
  opts?: { nowMs?: number; deployId?: string | null; ttlSeconds?: number },
): string {
  return [
    ...parts.map(String),
    ssrDesignCacheToken(opts?.deployId),
    String(mosaicCacheBucket(opts?.nowMs, opts?.ttlSeconds)),
  ].join(':');
}

export const MOSAIC_CACHE_TTL_SECONDS = SSR_CACHE_TTL_SECONDS;

/**
 * Return cached mosaic HTML or build + store for TTL seconds.
 * Prefer {@link getCachedSsrPage} for full-page caching that skips DB.
 */
export async function getCachedMosaicHtml(
  cache: MosaicCacheStorage | undefined,
  key: string,
  build: () => string,
  ttlSeconds = SSR_CACHE_TTL_SECONDS,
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
    /* ignore */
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
    /* ignore */
  }
  return html;
}

export type CachedSsrPageResult = {
  body: string;
  cacheStatus: 'HIT' | 'MISS';
};

/**
 * Full-page SSR cache. On HIT, `build` is never called (caller must not hit DB first).
 */
export async function getCachedSsrPage(
  cache: MosaicCacheStorage | undefined,
  key: string,
  build: () => string | Promise<string>,
  ttlSeconds = SSR_CACHE_TTL_SECONDS,
): Promise<CachedSsrPageResult> {
  if (!cache) {
    return { body: await build(), cacheStatus: 'MISS' };
  }
  const req = mosaicCacheRequest(key);
  try {
    const hit = await cache.match(req);
    if (hit) {
      const text = await hit.text();
      if (text) return { body: text, cacheStatus: 'HIT' };
    }
  } catch {
    /* ignore */
  }

  const body = await build();
  try {
    await cache.put(
      req,
      new Response(body, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': `public, max-age=${ttlSeconds}`,
          'x-aiskimo-cache': 'MISS',
        },
      }),
    );
  } catch {
    /* ignore */
  }
  return { body, cacheStatus: 'MISS' };
}

export function ssrCacheHeaders(cacheStatus: 'HIT' | 'MISS', cacheSeconds = 60): Record<string, string> {
  return {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': `public, max-age=${cacheSeconds}`,
    'x-aiskimo-cache': cacheStatus,
    'server-timing': `cache;desc=${cacheStatus.toLowerCase()}`,
  };
}

/**
 * CDN-friendly headers for hot SSR routes (compare, is-safe, hubs, alternatives).
 * Browser keeps a short max-age; edge holds s-maxage with SWR.
 */
export function ssrEdgeCacheHeaders(
  cacheStatus: 'HIT' | 'MISS',
  opts?: { noindex?: boolean; serverTiming?: string; ttlSeconds?: number; swrSeconds?: number },
): Record<string, string> {
  const sMax = opts?.ttlSeconds ?? EDGE_HTML_TTL_SECONDS;
  const swr = opts?.swrSeconds ?? 86400;
  const headers: Record<string, string> = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': `public, max-age=60, s-maxage=${sMax}, stale-while-revalidate=${swr}`,
    'x-aiskimo-cache': cacheStatus,
  };
  if (opts?.noindex) headers['X-Robots-Tag'] = 'noindex, follow';
  if (opts?.serverTiming) headers['server-timing'] = opts.serverTiming;
  else headers['server-timing'] = `cache;desc=${cacheStatus.toLowerCase()}`;
  return headers;
}
