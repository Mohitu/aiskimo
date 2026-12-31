import { describe, expect, it } from 'vitest';
import {
  getCachedSsrPage,
  mosaicCacheBucket,
  mosaicCacheRequest,
  ssrCacheHeaders,
} from './mosaicCache';

function memoryCache() {
  const store = new Map<string, string>();
  return {
    store,
    async match(req: RequestInfo) {
      const url = typeof req === 'string' ? req : req.url;
      const body = store.get(url);
      return body ? new Response(body) : undefined;
    },
    async put(req: RequestInfo, res: Response) {
      const url = typeof req === 'string' ? req : req.url;
      store.set(url, await res.text());
    },
  };
}

describe('SSR page cache HIT skips rebuild', () => {
  it('does not call build on the second lookup of the same key', async () => {
    const cache = memoryCache();
    const key = `page:home:${mosaicCacheBucket()}`;
    let builds = 0;
    const miss = await getCachedSsrPage(cache, key, () => {
      builds += 1;
      return '<html>home</html>';
    });
    const hit = await getCachedSsrPage(cache, key, () => {
      builds += 1;
      return '<html>SHOULD_NOT_BUILD</html>';
    });
    expect(miss.cacheStatus).toBe('MISS');
    expect(hit.cacheStatus).toBe('HIT');
    expect(hit.body).toBe('<html>home</html>');
    expect(builds).toBe(1);
    expect(mosaicCacheRequest(key).url).toContain(encodeURIComponent(key));
  });

  it('exposes HIT/MISS on x-aiskimo-cache and Server-Timing', () => {
    expect(ssrCacheHeaders('HIT')).toMatchObject({
      'x-aiskimo-cache': 'HIT',
      'server-timing': 'cache;desc=hit',
    });
    expect(ssrCacheHeaders('MISS')).toMatchObject({
      'x-aiskimo-cache': 'MISS',
      'server-timing': 'cache;desc=miss',
    });
  });
});
