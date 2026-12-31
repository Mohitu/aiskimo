/**
 * Precomputed ordered listing-id lists for crawlable index pages.
 * One KV key holds all facet maps (Free-plan write budget); request handlers
 * paginate by slicing ids then hydrate only that page from Postgres.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import { sortByTrustScore } from './mosaic';
import { DIRECTORY_PAGE_SIZE, paginateSlice } from './pagination';
import { USE_TAGS, filterByUseTag, type UseTag } from './useTags';

/** Consolidated ordered-id index (ids only — not full listing payloads). */
export const LIST_ORDERED_IDS_KV_KEY = 'lists:v1:ordered-ids';

export type OrderedListIdsIndex = {
  /** Trust-ranked published catalogue ids (directory). */
  directory: string[];
  /** use-tag → ordered listing ids */
  use: Record<string, string[]>;
  /** category → ordered listing ids */
  category: Record<string, string[]>;
  /** built-with tool (lowercase) → ordered listing ids */
  builtWith: Record<string, string[]>;
};

const ISOLATE_TTL_MS = 5 * 60 * 1000;

type Memo = { at: number; index: OrderedListIdsIndex };
let memo: Memo | null = null;

/** Test helper. */
export function clearOrderedListIdsMemo(): void {
  memo = null;
}

/**
 * Build ordered id lists once at cron time. Ranking matches request-path
 * `sortByTrustScore` so pages stay stable without per-request catalogue sorts.
 */
export function buildOrderedListIdsIndex(listings: Listing[]): OrderedListIdsIndex {
  const published = listings.filter((l) => l.status === 'published');
  const ranked = sortByTrustScore(published);

  const directory = ranked.map((l) => l.id);

  const use: Record<string, string[]> = {};
  for (const tag of USE_TAGS) {
    const matched = sortByTrustScore(filterByUseTag(ranked, tag as UseTag));
    if (matched.length) use[tag] = matched.map((l) => l.id);
  }

  const category: Record<string, string[]> = {};
  for (const l of ranked) {
    for (const c of l.categories) {
      (category[c] ??= []).push(l.id);
    }
  }

  const builtWith: Record<string, string[]> = {};
  for (const l of ranked) {
    for (const tool of l.builtWith) {
      const key = tool.trim().toLowerCase();
      if (!key) continue;
      (builtWith[key] ??= []).push(l.id);
    }
  }

  return { directory, use, category, builtWith };
}

export async function buildAndStoreOrderedListIds(
  kv: CacheKv,
  listings: Listing[],
  gate?: KvWriteGate,
): Promise<{ keys: string[]; puts: number; skipped: number; lists: number }> {
  const index = buildOrderedListIdsIndex(listings);
  const body = JSON.stringify(index);
  const builtAt = new Date().toISOString();
  const listCount =
    1 +
    Object.keys(index.use).length +
    Object.keys(index.category).length +
    Object.keys(index.builtWith).length;

  let puts = 0;
  let skipped = 0;
  if (gate) {
    const changed = await gate.putIfChanged(LIST_ORDERED_IDS_KV_KEY, body, {
      builtAt,
      n: String(listCount),
    });
    if (changed) puts = 1;
    else skipped = 1;
  } else {
    await kv.put(LIST_ORDERED_IDS_KV_KEY, body, {
      metadata: { builtAt, n: String(listCount) },
    });
    puts = 1;
  }

  memo = { at: Date.now(), index };
  return { keys: [LIST_ORDERED_IDS_KV_KEY], puts, skipped, lists: listCount };
}

export async function loadOrderedListIdsIndex(
  kv: CacheKv | undefined,
): Promise<OrderedListIdsIndex | null> {
  if (!kv) return null;
  const now = Date.now();
  if (memo && now - memo.at < ISOLATE_TTL_MS) return memo.index;

  const raw = await kv.get(LIST_ORDERED_IDS_KV_KEY);
  if (!raw) {
    memo = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as OrderedListIdsIndex;
    if (!parsed || typeof parsed !== 'object') return null;
    const index: OrderedListIdsIndex = {
      directory: Array.isArray(parsed.directory) ? parsed.directory : [],
      use: parsed.use && typeof parsed.use === 'object' ? parsed.use : {},
      category: parsed.category && typeof parsed.category === 'object' ? parsed.category : {},
      builtWith: parsed.builtWith && typeof parsed.builtWith === 'object' ? parsed.builtWith : {},
    };
    memo = { at: now, index };
    return index;
  } catch {
    return null;
  }
}

/** Slice a precomputed id list for a 1-based page. */
export function sliceOrderedIds(
  ids: string[],
  page: number,
  pageSize = DIRECTORY_PAGE_SIZE,
): { pageIds: string[]; total: number } {
  return { pageIds: paginateSlice(ids, page, pageSize), total: ids.length };
}

/**
 * CPU-budget helper: resolving a page from ordered ids must not walk the
 * full catalogue beyond building a Map of requested ids.
 */
export function hydrateListingsByOrderedIds(
  catalogueById: Map<string, Listing>,
  pageIds: string[],
): Listing[] {
  const out: Listing[] = [];
  for (const id of pageIds) {
    const row = catalogueById.get(id);
    if (row) out.push(row);
  }
  return out;
}
