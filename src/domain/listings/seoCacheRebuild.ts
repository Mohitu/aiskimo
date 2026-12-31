/**
 * Cron / post-scan rebuild of sitemap XML + alternatives candidate index into AISKIMO_CACHE.
 * Hash-gated puts; Free-plan KV write budget aware.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import { buildAndStoreSitemaps, type SitemapBuildResult } from './sitemapCache';
import { buildAndStoreAltsCandidateIndex } from './altsCandidateIndex';
import { buildAndStoreOrderedListIds } from './listOrderedIds';
import { buildAndStoreComparePairsIndex } from './comparePairsCache';
import { buildAndStoreTextPages } from './textPageCache';
import type { SitemapArchiveCounts } from './sitemap';
import {
  KV_FREE_WRITES_PER_DAY,
  SEO_CACHE_MAX_WRITES_PER_REBUILD,
  SEO_CACHE_WRITE_WARN,
  SEO_REBUILD_DEBOUNCE_MS,
  openKvWriteGate,
} from './kvWriteGate';
import { listIndexableGaugeDayKeys } from './threatGauge';

export type SeoCacheRebuildResult = {
  sitemap: SitemapBuildResult;
  alts: { keys: string[]; categories: number; kinds: number; puts: number; skipped: number };
  lists: { keys: string[]; puts: number; skipped: number; lists: number };
  compare: { keys: string[]; pairs: number; puts: number; skipped: number };
  text: { keys: string[]; puts: number; skipped: number; llmsFullPages: number };
  /** Total KV puts this run (content + manifest + meta when changed; 0 on no-op). */
  totalPuts: number;
  skipped: number;
  writesToday: number;
  warned: boolean;
  debounced: boolean;
  gaugeDays: number;
};

export {
  KV_FREE_WRITES_PER_DAY,
  SEO_CACHE_MAX_WRITES_PER_REBUILD,
  SEO_CACHE_WRITE_WARN,
  SEO_REBUILD_DEBOUNCE_MS,
};

/**
 * Rebuild SEO caches. When `debounce` is true, skip if last rebuild was within 15 minutes.
 * No-change rebuild performs 0 puts (manifest and meta untouched).
 */
export async function rebuildSeoCaches(
  kv: CacheKv,
  origin: string,
  listings: Listing[],
  categories: string[],
  opts?: {
    debounce?: boolean;
    now?: Date;
    archiveCounts?: SitemapArchiveCounts;
    gaugeDays?: string[];
  },
): Promise<SeoCacheRebuildResult> {
  const opened = await openKvWriteGate(kv, opts?.now ?? new Date());
  if (opts?.debounce && opened.shouldDebounce(SEO_REBUILD_DEBOUNCE_MS)) {
    return {
      sitemap: {
        keys: [],
        childPaths: opened.meta.childPaths ?? [],
        builtAt: opened.meta.builtAt ?? '',
        etag: opened.meta.etag ?? '',
        puts: 0,
        skipped: 0,
      },
      alts: { keys: [], categories: 0, kinds: 0, puts: 0, skipped: 0 },
      lists: { keys: [], puts: 0, skipped: 0, lists: 0 },
      compare: { keys: [], pairs: 0, puts: 0, skipped: 0 },
      text: { keys: [], puts: 0, skipped: 0, llmsFullPages: 0 },
      totalPuts: 0,
      skipped: 0,
      writesToday: opened.meta.writesToday,
      warned: opened.meta.writesToday >= SEO_CACHE_WRITE_WARN,
      debounced: true,
      gaugeDays: opts?.gaugeDays?.length ?? 0,
    };
  }

  const gaugeDays =
    opts?.gaugeDays ?? (await listIndexableGaugeDayKeys(kv, { limit: 366 }));

  const sitemap = await buildAndStoreSitemaps(
    kv,
    origin,
    listings,
    categories,
    opened.gate,
    { archiveCounts: opts?.archiveCounts, gaugeDays },
  );
  const alts = await buildAndStoreAltsCandidateIndex(kv, listings, opened.gate);
  const lists = await buildAndStoreOrderedListIds(kv, listings, opened.gate);
  const compare = await buildAndStoreComparePairsIndex(kv, listings, opened.gate);
  const text = await buildAndStoreTextPages(kv, origin, listings, opened.gate);
  const fin = await opened.finalize({
    builtAt: sitemap.builtAt,
    childPaths: sitemap.childPaths,
    etag: sitemap.etag,
    published: listings.filter((l) => l.status === 'published').length,
  });

  return {
    sitemap,
    alts,
    lists,
    compare,
    text,
    totalPuts: fin.puts,
    skipped: fin.skipped,
    writesToday: fin.writesToday,
    warned: fin.warned,
    debounced: false,
    gaugeDays: gaugeDays.length,
  };
}
