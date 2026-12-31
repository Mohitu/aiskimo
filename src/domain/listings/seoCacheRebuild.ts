/**
 * Cron / post-scan rebuild of sitemap XML + alternatives candidate index into AISKIMO_CACHE.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import { buildAndStoreSitemaps, type SitemapBuildResult } from './sitemapCache';
import { buildAndStoreAltsCandidateIndex } from './altsCandidateIndex';

export type SeoCacheRebuildResult = {
  sitemap: SitemapBuildResult;
  alts: { keys: string[]; categories: number; kinds: number };
};

export async function rebuildSeoCaches(
  kv: CacheKv,
  origin: string,
  listings: Listing[],
  categories: string[],
): Promise<SeoCacheRebuildResult> {
  const sitemap = await buildAndStoreSitemaps(kv, origin, listings, categories);
  const alts = await buildAndStoreAltsCandidateIndex(kv, listings);
  return { sitemap, alts };
}
