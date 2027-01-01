/**
 * Cron / post-scan rebuild of sitemap XML + alternatives candidate index into AISKIMO_CACHE.
 * Hash-gated puts; Free-plan KV write budget aware.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import { buildAndStoreSitemaps, type SitemapBuildResult } from './sitemapCache';
import { buildAndStoreAltsCandidateIndex } from './altsCandidateIndex';
import { buildAndStoreOrderedListIds } from './listOrderedIds';
import {
  COMPARE_KV_INDEX,
  buildAndStoreComparePairsIndex,
} from './comparePairsCache';
import {
  HOME_KV_HTML,
  LLMS_FULL_KV_PREFIX,
  LLMS_KV_TXT,
  buildAndStoreTextPages,
  llmsFullKvKey,
} from './textPageCache';
import {
  SCALE_HUB_KV_HTML,
  buildAndStoreScaleHubs,
} from './scaleHubCache';
import type { SitemapArchiveCounts } from './sitemap';
import {
  KV_FREE_WRITES_PER_DAY,
  SEO_CACHE_MAX_WRITES_PER_REBUILD,
  SEO_CACHE_WRITE_WARN,
  SEO_REBUILD_DEBOUNCE_MS,
  openKvWriteGate,
} from './kvWriteGate';
import { listIndexableGaugeDayKeys } from './threatGauge';

/**
 * New request-path speed caches only (safe to populate on shared prod KV for preview).
 * Does not touch sitemap:v1:*, alts:v1:*, lists:v1:*, or seo:v1:* that production reads.
 *
 * Keys written:
 * - compare:v1:index  (light pairs + byListing; no listing bodies)
 * - compare:v1:listing:<slug>  (subject + peer bodies for is-safe)
 * - compare:v1:pair:<a>-vs-<b>  (both sides + related peers for compare)
 * - text:v1:home:html
 * - text:v1:llms.txt
 * - text:v1:llms-full:<page>  (one key per llms-full page)
 * - text:v1:scale-hubs:html  (category permissions + permission tag page 1)
 */
export const REQUEST_SPEED_CACHE_KEYS = {
  compareIndex: COMPARE_KV_INDEX,
  compareListingPrefix: 'compare:v1:listing:',
  comparePairPrefix: 'compare:v1:pair:',
  homeHtml: HOME_KV_HTML,
  llmsTxt: LLMS_KV_TXT,
  llmsFullPrefix: LLMS_FULL_KV_PREFIX,
  scaleHubsHtml: SCALE_HUB_KV_HTML,
} as const;

export type SeoCacheRebuildResult = {
  sitemap: SitemapBuildResult;
  alts: { keys: string[]; categories: number; kinds: number; puts: number; skipped: number };
  lists: { keys: string[]; puts: number; skipped: number; lists: number };
  compare: { keys: string[]; pairs: number; puts: number; skipped: number };
  text: { keys: string[]; puts: number; skipped: number; llmsFullPages: number };
  scaleHubs: { keys: string[]; puts: number; skipped: number; paths: number };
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
      scaleHubs: { keys: [], puts: 0, skipped: 0, paths: 0 },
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
  // Index-only under the SEO write gate (shards would blow Free-plan KV puts).
  const compare = await buildAndStoreComparePairsIndex(kv, listings, opened.gate, {
    shards: false,
  });
  const text = await buildAndStoreTextPages(kv, origin, listings, opened.gate);
  const scaleHubs = await buildAndStoreScaleHubs(kv, origin, listings, opened.gate);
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
    scaleHubs,
    totalPuts: fin.puts,
    skipped: fin.skipped,
    writesToday: fin.writesToday,
    warned: fin.warned,
    debounced: false,
    gaugeDays: gaugeDays.length,
  };
}

export type RequestSpeedCacheWriteResult = {
  keys: string[];
  comparePairs: number;
  compareListings: number;
  llmsFullPages: number;
  scaleHubPaths: number;
  puts: number;
};

/**
 * Preview / timing helper: write compare shards + home/llms + scale-hub caches.
 * Never opens the SEO write gate and never puts sitemap/alts/lists/seo meta.
 */
export async function writeRequestSpeedCachesOnly(
  kv: CacheKv,
  origin: string,
  listings: Listing[],
): Promise<RequestSpeedCacheWriteResult> {
  const compare = await buildAndStoreComparePairsIndex(kv, listings, undefined, {
    shards: true,
  });
  const text = await buildAndStoreTextPages(kv, origin, listings);
  const scaleHubs = await buildAndStoreScaleHubs(kv, origin, listings);
  const keys = [...compare.keys, ...text.keys, ...scaleHubs.keys];
  return {
    keys,
    comparePairs: compare.pairs,
    compareListings: compare.listings,
    llmsFullPages: text.llmsFullPages,
    scaleHubPaths: scaleHubs.paths,
    puts: compare.puts + text.puts + scaleHubs.puts,
  };
}

/** Concrete llms-full key for a 1-based page (same helper the cron uses). */
export { llmsFullKvKey };
