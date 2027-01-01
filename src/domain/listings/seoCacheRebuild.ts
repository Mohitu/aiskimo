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
  SEO_META_KEY,
  SEO_REBUILD_DEBOUNCE_MS,
  openKvWriteGate,
} from './kvWriteGate';
import { listIndexableGaugeDayKeys } from './threatGauge';

/**
 * New request-path speed caches only (safe to populate on shared prod KV for preview).
 * Does not touch sitemap:v1:*, alts:v1:*, lists:v1:*, or seo:v1:* that production reads.
 *
 * Keys written:
 * - compare:v2:index  (pairs + byListing + catalogue generation; no listing bodies)
 * - compare:v2:listing-b:<0-31>  (is-safe shards, hash buckets)
 * - compare:v2:pair-b:<0-31>  (compare shards, hash buckets)
 * - text:<designVersion>[.<deployId>]:home:html
 * - text:<designVersion>[.<deployId>]:llms.txt
 * - text:<designVersion>[.<deployId>]:llms-full:<page>  (one key per llms-full page)
 * - text:<designVersion>[.<deployId>]:scale-hubs:html  (category permissions + permission tag page 1)
 */
export const REQUEST_SPEED_CACHE_KEYS = {
  compareIndex: COMPARE_KV_INDEX,
  compareListingPrefix: 'compare:v2:listing-b:',
  comparePairPrefix: 'compare:v2:pair-b:',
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
    deployId?: string | null;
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
  // Hash-bucketed shards: ~65 compare keys, gated so unchanged buckets skip.
  const compare = await buildAndStoreComparePairsIndex(kv, listings, opened.gate, {
    shards: true,
  });
  const text = await buildAndStoreTextPages(kv, origin, listings, opened.gate, opts?.deployId);
  const scaleHubs = await buildAndStoreScaleHubs(kv, origin, listings, opened.gate, opts?.deployId);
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
  skipped: number;
  writesToday: number;
  capped: boolean;
  gen: string;
};

/** Per-run ceiling so a preview fill cannot eat the Free-plan day by itself. */
export const REQUEST_SPEED_MAX_WRITES_PER_FILL = 120;

/**
 * Preview / timing helper: write compare buckets + home/llms + scale-hub caches.
 * Hash-skips unchanged bodies. Never puts sitemap/alts/lists/seo meta.
 * Reads seo:v1:meta (read-only) and refuses the fill when remaining daily
 * writes would drop below the Free-plan cap.
 */
export async function writeRequestSpeedCachesOnly(
  kv: CacheKv,
  origin: string,
  listings: Listing[],
  opts?: { now?: Date; deployId?: string | null },
): Promise<RequestSpeedCacheWriteResult> {
  const now = opts?.now ?? new Date();
  const day = now.toISOString().slice(0, 10);
  let writesToday = 0;
  try {
    const metaRaw = await kv.get(SEO_META_KEY);
    if (metaRaw) {
      const parsed = JSON.parse(metaRaw) as { day?: string; writesToday?: number };
      if (parsed?.day === day) writesToday = Number(parsed.writesToday) || 0;
    }
  } catch {
    writesToday = 0;
  }
  const remaining = Math.max(0, KV_FREE_WRITES_PER_DAY - writesToday);
  if (remaining < 1) {
    return {
      keys: [],
      comparePairs: 0,
      compareListings: 0,
      llmsFullPages: 0,
      scaleHubPaths: 0,
      puts: 0,
      skipped: 0,
      writesToday,
      capped: true,
      gen: '',
    };
  }

  const compare = await buildAndStoreComparePairsIndex(kv, listings, undefined, {
    shards: true,
  });
  const text = await buildAndStoreTextPages(kv, origin, listings, undefined, opts?.deployId);
  const scaleHubs = await buildAndStoreScaleHubs(kv, origin, listings, undefined, opts?.deployId);
  const puts = compare.puts + text.puts + scaleHubs.puts;
  const skipped = compare.skipped + text.skipped + scaleHubs.skipped;
  const keys = [...compare.keys, ...text.keys, ...scaleHubs.keys];
  if (puts > REQUEST_SPEED_MAX_WRITES_PER_FILL || writesToday + puts > KV_FREE_WRITES_PER_DAY) {
    console.warn(
      JSON.stringify({
        kind: 'request_speed_write_cap',
        puts,
        writesToday,
        cap: REQUEST_SPEED_MAX_WRITES_PER_FILL,
      }),
    );
  }
  return {
    keys,
    comparePairs: compare.pairs,
    compareListings: compare.listings,
    llmsFullPages: text.llmsFullPages,
    scaleHubPaths: scaleHubs.paths,
    puts,
    skipped,
    writesToday: writesToday + puts,
    capped: puts > REQUEST_SPEED_MAX_WRITES_PER_FILL || writesToday + puts > KV_FREE_WRITES_PER_DAY,
    gen: compare.gen,
  };
}

/** Concrete llms-full key for a 1-based page (same helper the cron uses). */
export { llmsFullKvKey };
