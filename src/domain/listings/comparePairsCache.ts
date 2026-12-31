/**
 * Precomputed allowed compare pairs for Workers KV (AISKIMO_CACHE).
 * Built on sitemap/SEO cron so compare / is-safe never scan the full catalogue.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import { slimListingForAlts } from './altsCandidateIndex';
import {
  buildComparePairs,
  buildComparePeersByListing,
  comparePairKey,
  type ComparePair,
} from './scalePages';

export const COMPARE_KV_PREFIX = 'compare:v1:';
export const COMPARE_KV_INDEX = `${COMPARE_KV_PREFIX}index`;

export type ComparePairsIndex = {
  /** Sorted `left|right` keys for the capped compare catalogue. */
  pairs: string[];
  /** Listing slug → peer slugs (most related first, already capped). */
  byListing: Record<string, string[]>;
  /**
   * Slim listing bodies for every slug in byListing (and its peers).
   * Enough for is-safe / compare peer tiles without Postgres.
   */
  listings: Record<string, Listing>;
};

const ISOLATE_TTL_MS = 5 * 60 * 1000;

type Memo = { at: number; index: ComparePairsIndex; set: Set<string> };
let memo: Memo | null = null;

/** Test helper. */
export function clearComparePairsMemo(): void {
  memo = null;
}

export function buildComparePairsIndex(listings: Listing[]): ComparePairsIndex {
  const pairs = buildComparePairs(listings);
  const byListing = buildComparePeersByListing(listings);
  const bySlug = new Map(listings.map((l) => [l.slug, l]));
  const needed = new Set<string>();
  for (const [slug, peers] of Object.entries(byListing)) {
    needed.add(slug);
    for (const p of peers) needed.add(p);
  }
  for (const key of pairs.map((p) => comparePairKey(p.a, p.b))) {
    const [a, b] = key.split('|');
    if (a) needed.add(a);
    if (b) needed.add(b);
  }
  const slim: Record<string, Listing> = {};
  for (const slug of needed) {
    const row = bySlug.get(slug);
    if (row) slim[slug] = slimListingForAlts(row);
  }
  return {
    pairs: pairs.map((p) => comparePairKey(p.a, p.b)),
    byListing,
    listings: slim,
  };
}

export async function buildAndStoreComparePairsIndex(
  kv: CacheKv,
  listings: Listing[],
  gate?: KvWriteGate,
): Promise<{ keys: string[]; pairs: number; puts: number; skipped: number }> {
  const index = buildComparePairsIndex(listings);
  const body = JSON.stringify(index);
  const builtAt = new Date().toISOString();
  let puts = 0;
  let skipped = 0;
  if (gate) {
    const changed = await gate.putIfChanged(COMPARE_KV_INDEX, body, {
      builtAt,
      n: String(index.pairs.length),
    });
    if (changed) puts = 1;
    else skipped = 1;
  } else {
    await kv.put(COMPARE_KV_INDEX, body, {
      metadata: { builtAt, n: String(index.pairs.length) },
    });
    puts = 1;
  }
  memo = { at: Date.now(), index, set: new Set(index.pairs) };
  return { keys: [COMPARE_KV_INDEX], pairs: index.pairs.length, puts, skipped };
}

async function readIndex(kv: CacheKv): Promise<Memo | null> {
  const now = Date.now();
  if (memo && now - memo.at < ISOLATE_TTL_MS) return memo;
  const raw = await kv.get(COMPARE_KV_INDEX);
  if (!raw) {
    memo = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as ComparePairsIndex;
    if (!Array.isArray(parsed?.pairs) || typeof parsed.byListing !== 'object') return null;
    const index: ComparePairsIndex = {
      pairs: parsed.pairs,
      byListing: parsed.byListing ?? {},
      listings: parsed.listings && typeof parsed.listings === 'object' ? parsed.listings : {},
    };
    memo = { at: now, index, set: new Set(index.pairs) };
    return memo;
  } catch {
    return null;
  }
}

/** True when the pair is in the precomputed catalogue (no full pool required). */
export async function isAllowedComparePairFromKv(
  kv: CacheKv | undefined,
  aSlug: string,
  bSlug: string,
): Promise<boolean | null> {
  if (!kv) return null;
  const hit = await readIndex(kv);
  if (!hit) return null;
  return hit.set.has(comparePairKey(aSlug, bSlug));
}

/** Peer slugs for one listing from the precomputed index. */
export async function loadComparePeerSlugs(
  kv: CacheKv | undefined,
  slug: string,
): Promise<string[] | null> {
  if (!kv) return null;
  const hit = await readIndex(kv);
  if (!hit) return null;
  return hit.index.byListing[slug] ?? [];
}

/**
 * Hydrate slim listings for the given slugs from the compare KV index.
 * Returns null when the index is missing; missing slugs are omitted.
 */
export async function loadCompareListingsBySlug(
  kv: CacheKv | undefined,
  slugs: string[],
): Promise<Listing[] | null> {
  if (!kv) return null;
  const hit = await readIndex(kv);
  if (!hit) return null;
  const out: Listing[] = [];
  const seen = new Set<string>();
  for (const slug of slugs) {
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const row = hit.index.listings[slug];
    if (row) out.push(row);
  }
  return out;
}

export async function loadComparePairsIndex(
  kv: CacheKv | undefined,
): Promise<ComparePairsIndex | null> {
  if (!kv) return null;
  const hit = await readIndex(kv);
  return hit?.index ?? null;
}

/** Convert stored pairs back to ComparePair objects (for tests / debugging). */
export function pairsFromIndex(index: ComparePairsIndex): ComparePair[] {
  return index.pairs.map((key) => {
    const [a, b] = key.split('|');
    return { a: a!, b: b! };
  });
}
