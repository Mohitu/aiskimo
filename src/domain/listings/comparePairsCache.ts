/**
 * Precomputed compare / is-safe payloads for Workers KV (AISKIMO_CACHE).
 *
 * Request path prefers tiny per-pair / per-listing shards so we never parse the
 * full catalogue index on every hit:
 *   compare:v1:pair:<a>-vs-<b>
 *   compare:v1:listing:<slug>
 *
 * A light index (pairs + byListing only) remains for allow-checks / sitemap.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import type { CheckResult, DualTrustReport } from '@/domain/trust/types';
import {
  buildComparePairs,
  buildComparePeersByListing,
  comparePairKey,
  comparePath,
  type ComparePair,
} from './scalePages';

export const COMPARE_KV_PREFIX = 'compare:v1:';
export const COMPARE_KV_INDEX = `${COMPARE_KV_PREFIX}index`;
export const COMPARE_KV_PAIR_PREFIX = `${COMPARE_KV_PREFIX}pair:`;
export const COMPARE_KV_LISTING_PREFIX = `${COMPARE_KV_PREFIX}listing:`;

/** Light index: pair keys + peer slug map. No listing bodies. */
export type ComparePairsIndex = {
  pairs: string[];
  byListing: Record<string, string[]>;
  /** @deprecated Prefer shards; kept for older readers during rollout. */
  listings?: Record<string, Listing>;
};

export type CompareListingShard = {
  listing: Listing;
  peers: Listing[];
};

export type ComparePairShard = {
  a: Listing;
  b: Listing;
  related: Listing[];
};

const ISOLATE_TTL_MS = 5 * 60 * 1000;

type Memo = { at: number; index: ComparePairsIndex; set: Set<string> };
let memo: Memo | null = null;

/** Test helper. */
export function clearComparePairsMemo(): void {
  memo = null;
}

/** KV key for one allowed compare pair (canonical slug order). */
export function comparePairKvKey(aSlug: string, bSlug: string): string {
  const [left, right] = aSlug.localeCompare(bSlug) <= 0 ? [aSlug, bSlug] : [bSlug, aSlug];
  return `${COMPARE_KV_PAIR_PREFIX}${left}-vs-${right}`;
}

/** KV key for one listing shard (subject + peer bodies). */
export function compareListingKvKey(slug: string): string {
  return `${COMPARE_KV_LISTING_PREFIX}${slug}`;
}

/**
 * Slim listing that keeps check status/summary (needed by compare + is-safe)
 * while dropping bulky evidence payloads.
 */
export function slimListingForCompare(listing: Listing): Listing {
  const trust = listing.trust ? slimTrustForCompare(listing.trust) : undefined;
  return {
    id: listing.id,
    slug: listing.slug,
    name: listing.name,
    description: listing.description,
    url: listing.url,
    kind: listing.kind,
    categories: listing.categories,
    builtWith: listing.builtWith,
    submittedBy: listing.submittedBy,
    status: listing.status,
    host: listing.host,
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
    githubUrl: listing.githubUrl,
    mcpEndpoint: listing.mcpEndpoint,
    logoUrl: listing.logoUrl,
    trust,
  };
}

function slimTrustForCompare(report: DualTrustReport): DualTrustReport {
  return {
    ...report,
    checks: (report.checks ?? []).map(slimCheck),
    limitations: report.limitations?.length ? report.limitations.slice(0, 4) : [],
    security: {
      ...report.security,
      checks: [],
      summary: report.security.summary ? report.security.summary.slice(0, 240) : '',
    },
    trust: {
      ...report.trust,
      checks: [],
      summary: report.trust.summary ? report.trust.summary.slice(0, 240) : '',
    },
  };
}

function slimCheck(check: CheckResult): CheckResult {
  const evidence = check.evidence || {};
  const slim: Record<string, unknown> = {};
  if (evidence.incomplete === true) slim.incomplete = true;
  if (typeof evidence.highestSeverity === 'string') slim.highestSeverity = evidence.highestSeverity;
  if (Array.isArray(evidence.risky)) slim.risky = evidence.risky.slice(0, 8);
  if (Array.isArray(evidence.toolNames)) slim.toolNames = evidence.toolNames.slice(0, 8);
  return {
    ...check,
    summary: check.summary ? check.summary.slice(0, 280) : check.summary,
    evidence: slim,
  };
}

export function buildComparePairsIndex(listings: Listing[]): ComparePairsIndex {
  const pairs = buildComparePairs(listings);
  const byListing = buildComparePeersByListing(listings);
  return {
    pairs: pairs.map((p) => comparePairKey(p.a, p.b)),
    byListing,
  };
}

function buildShards(listings: Listing[]): {
  index: ComparePairsIndex;
  listingShards: Map<string, CompareListingShard>;
  pairShards: Map<string, ComparePairShard>;
} {
  const index = buildComparePairsIndex(listings);
  const bySlug = new Map(
    listings.filter((l) => l.status === 'published').map((l) => [l.slug, slimListingForCompare(l)]),
  );
  const listingShards = new Map<string, CompareListingShard>();
  for (const [slug, peers] of Object.entries(index.byListing)) {
    const subject = bySlug.get(slug);
    if (!subject) continue;
    listingShards.set(slug, {
      listing: subject,
      peers: peers.map((p) => bySlug.get(p)).filter((row): row is Listing => Boolean(row)),
    });
  }
  const pairShards = new Map<string, ComparePairShard>();
  for (const key of index.pairs) {
    const [aSlug, bSlug] = key.split('|');
    if (!aSlug || !bSlug) continue;
    const a = bySlug.get(aSlug);
    const b = bySlug.get(bSlug);
    if (!a || !b) continue;
    const relatedSlugs = (index.byListing[aSlug] ?? []).filter((s) => s !== bSlug).slice(0, 4);
    pairShards.set(comparePairKvKey(aSlug, bSlug), {
      a,
      b,
      related: relatedSlugs.map((s) => bySlug.get(s)).filter((row): row is Listing => Boolean(row)),
    });
  }
  return { index, listingShards, pairShards };
}

async function putBody(
  kv: CacheKv,
  key: string,
  body: string,
  meta: Record<string, string>,
  gate?: KvWriteGate,
): Promise<'put' | 'skip'> {
  if (gate) {
    const changed = await gate.putIfChanged(key, body, meta);
    return changed ? 'put' : 'skip';
  }
  await kv.put(key, body, { metadata: meta });
  return 'put';
}

export type CompareStoreResult = {
  keys: string[];
  pairs: number;
  listings: number;
  puts: number;
  skipped: number;
};

/**
 * Write light index (+ optional per-pair / per-listing shards).
 * Gated SEO rebuilds default to index-only to stay under Free-plan write caps.
 * Preview `writeRequestSpeedCachesOnly` passes `{ shards: true }`.
 */
export async function buildAndStoreComparePairsIndex(
  kv: CacheKv,
  listings: Listing[],
  gate?: KvWriteGate,
  opts?: { shards?: boolean },
): Promise<CompareStoreResult> {
  const writeShards = opts?.shards === true || (!gate && opts?.shards !== false);
  const built = buildShards(listings);
  const builtAt = new Date().toISOString();
  const keys: string[] = [];
  let puts = 0;
  let skipped = 0;

  const indexBody = JSON.stringify(built.index);
  const indexResult = await putBody(
    kv,
    COMPARE_KV_INDEX,
    indexBody,
    { builtAt, n: String(built.index.pairs.length), kind: 'compare-index' },
    gate,
  );
  keys.push(COMPARE_KV_INDEX);
  if (indexResult === 'put') puts += 1;
  else skipped += 1;

  if (writeShards) {
    for (const [slug, shard] of built.listingShards) {
      const key = compareListingKvKey(slug);
      const result = await putBody(
        kv,
        key,
        JSON.stringify(shard),
        { builtAt, kind: 'compare-listing', slug },
        gate,
      );
      keys.push(key);
      if (result === 'put') puts += 1;
      else skipped += 1;
    }
    for (const [key, shard] of built.pairShards) {
      const result = await putBody(
        kv,
        key,
        JSON.stringify(shard),
        { builtAt, kind: 'compare-pair' },
        gate,
      );
      keys.push(key);
      if (result === 'put') puts += 1;
      else skipped += 1;
    }
  }

  memo = { at: Date.now(), index: built.index, set: new Set(built.index.pairs) };
  return {
    keys,
    pairs: built.index.pairs.length,
    listings: built.listingShards.size,
    puts,
    skipped,
  };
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
      listings: parsed.listings && typeof parsed.listings === 'object' ? parsed.listings : undefined,
    };
    memo = { at: now, index, set: new Set(index.pairs) };
    return memo;
  } catch {
    return null;
  }
}

/** True when the pair is allowed. Prefer pair shard existence; fall back to light index. */
export async function isAllowedComparePairFromKv(
  kv: CacheKv | undefined,
  aSlug: string,
  bSlug: string,
): Promise<boolean | null> {
  if (!kv) return null;
  const pairKey = comparePairKvKey(aSlug, bSlug);
  const pairRaw = await kv.get(pairKey);
  if (pairRaw) return true;
  const hit = await readIndex(kv);
  if (!hit) return null;
  return hit.set.has(comparePairKey(aSlug, bSlug));
}

/** Load one listing shard (subject + peer bodies). Null when missing. */
export async function loadCompareListingShard(
  kv: CacheKv | undefined,
  slug: string,
): Promise<CompareListingShard | null> {
  if (!kv || !slug) return null;
  const raw = await kv.get(compareListingKvKey(slug));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CompareListingShard;
    if (!parsed?.listing?.slug) return null;
    return {
      listing: parsed.listing,
      peers: Array.isArray(parsed.peers) ? parsed.peers : [],
    };
  } catch {
    return null;
  }
}

/** Load one pair shard for zero-DB compare render. Null when missing / disallowed. */
export async function loadComparePairShard(
  kv: CacheKv | undefined,
  aSlug: string,
  bSlug: string,
): Promise<ComparePairShard | null> {
  if (!kv) return null;
  const raw = await kv.get(comparePairKvKey(aSlug, bSlug));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ComparePairShard;
    if (!parsed?.a?.slug || !parsed?.b?.slug) return null;
    return {
      a: parsed.a,
      b: parsed.b,
      related: Array.isArray(parsed.related) ? parsed.related : [],
    };
  } catch {
    return null;
  }
}

/** Peer slugs for one listing from the light index (or listing shard). */
export async function loadComparePeerSlugs(
  kv: CacheKv | undefined,
  slug: string,
): Promise<string[] | null> {
  if (!kv) return null;
  const shard = await loadCompareListingShard(kv, slug);
  if (shard) return shard.peers.map((p) => p.slug);
  const hit = await readIndex(kv);
  if (!hit) return null;
  return hit.index.byListing[slug] ?? [];
}

/**
 * Hydrate listings for the given slugs from listing shards (or legacy index bodies).
 * Returns null when nothing is available; missing slugs are omitted.
 */
export async function loadCompareListingsBySlug(
  kv: CacheKv | undefined,
  slugs: string[],
): Promise<Listing[] | null> {
  if (!kv) return null;
  const out: Listing[] = [];
  const seen = new Set<string>();
  let any = false;
  for (const slug of slugs) {
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const shard = await loadCompareListingShard(kv, slug);
    if (shard) {
      any = true;
      out.push(shard.listing);
      continue;
    }
  }
  if (any) return out;
  const hit = await readIndex(kv);
  if (!hit?.index.listings) return null;
  for (const slug of slugs) {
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

/** Path used when naming pair shards (matches public compare URLs). */
export function comparePairShardPath(a: string, b: string): string {
  return comparePath(a, b);
}
