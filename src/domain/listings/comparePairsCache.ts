/**
 * Precomputed compare / is-safe payloads for Workers KV (AISKIMO_CACHE).
 *
 * Free-plan KV is 1,000 writes/day, so we do not store one key per pair/listing.
 * Bodies live in hash buckets; a small index carries the catalogue generation:
 *   compare:v2:index
 *   compare:v2:listing-b:<0..31>
 *   compare:v2:pair-b:<0..31>
 *
 * Readers treat a missing, expired, or generation-mismatched bucket as stale
 * and fall back to DB. Disallowed / removed slugs are decided from the index,
 * never from leftover bucket bodies.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import { contentHash } from './kvWriteGate';
import type { CheckResult, DualTrustReport } from '@/domain/trust/types';
import {
  buildComparePairs,
  buildComparePeersByListing,
  comparePairKey,
  comparePath,
  type ComparePair,
} from './scalePages';

export const COMPARE_KV_PREFIX = 'compare:v2:';
export const COMPARE_KV_INDEX = `${COMPARE_KV_PREFIX}index`;
export const COMPARE_KV_LISTING_BUCKET_PREFIX = `${COMPARE_KV_PREFIX}listing-b:`;
export const COMPARE_KV_PAIR_BUCKET_PREFIX = `${COMPARE_KV_PREFIX}pair-b:`;
/** @deprecated v1 per-slug / per-pair keys; readers ignore them. */
export const COMPARE_KV_PAIR_PREFIX = `${COMPARE_KV_PREFIX}pair:`;
/** @deprecated v1 per-slug keys; readers ignore them. */
export const COMPARE_KV_LISTING_PREFIX = `${COMPARE_KV_PREFIX}listing:`;

export const COMPARE_LISTING_BUCKETS = 32;
export const COMPARE_PAIR_BUCKETS = 32;
/** KV expirationTtl. Missing/expired keys fall back to DB. */
export const COMPARE_KV_TTL_SECONDS = 48 * 60 * 60;
/** Isolate memo for the light index (short so score changes show up quickly). */
const ISOLATE_TTL_MS = 60 * 1000;

export type ComparePairsIndex = {
  gen: string;
  builtAt: string;
  ttlSeconds: number;
  pairs: string[];
  byListing: Record<string, string[]>;
  published: string[];
  /** Per-slug body hash so one rescan rewrites only touched buckets. */
  listingHashes: Record<string, string>;
  pairHashes: Record<string, string>;
  /** @deprecated Prefer buckets; kept for older readers during rollout. */
  listings?: Record<string, Listing>;
};

export type CompareListingShard = {
  listing: Listing;
  peers: Listing[];
  hash: string;
};

export type ComparePairShard = {
  a: Listing;
  b: Listing;
  related: Listing[];
  hash: string;
};

type ListingBucket = { entries: Record<string, CompareListingShard> };
type PairBucket = { entries: Record<string, ComparePairShard> };

export type CompareShardLoad<T> =
  | { status: 'hit'; gen: string; value: T }
  | { status: 'disallowed'; gen: string }
  | { status: 'stale'; gen: string | null }
  | { status: 'miss'; gen: string | null };

const ISOLATE_BUCKET_TTL_MS = 60 * 1000;

type Memo = { at: number; index: ComparePairsIndex; set: Set<string>; published: Set<string> };
let memo: Memo | null = null;
const listingBucketMemo = new Map<string, { at: number; bucket: ListingBucket }>();
const pairBucketMemo = new Map<string, { at: number; bucket: PairBucket }>();

/** Test helper. */
export function clearComparePairsMemo(): void {
  memo = null;
  listingBucketMemo.clear();
  pairBucketMemo.clear();
}

/** Stable bucket id 0..n-1 (FNV-1a). */
export function compareBucketIndex(key: string, buckets: number): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % buckets;
}

export function compareListingBucketKey(slug: string): string {
  return `${COMPARE_KV_LISTING_BUCKET_PREFIX}${compareBucketIndex(slug, COMPARE_LISTING_BUCKETS)}`;
}

export function comparePairBucketKey(aSlug: string, bSlug: string): string {
  const [left, right] = aSlug.localeCompare(bSlug) <= 0 ? [aSlug, bSlug] : [bSlug, aSlug];
  return `${COMPARE_KV_PAIR_BUCKET_PREFIX}${compareBucketIndex(`${left}|${right}`, COMPARE_PAIR_BUCKETS)}`;
}

/** Canonical pair body id inside a bucket. */
export function comparePairEntryId(aSlug: string, bSlug: string): string {
  const [left, right] = aSlug.localeCompare(bSlug) <= 0 ? [aSlug, bSlug] : [bSlug, aSlug];
  return `${left}|${right}`;
}

/** @deprecated Use comparePairBucketKey. Kept so older tests can name a pair. */
export function comparePairKvKey(aSlug: string, bSlug: string): string {
  return comparePairBucketKey(aSlug, bSlug);
}

/** @deprecated Use compareListingBucketKey. */
export function compareListingKvKey(slug: string): string {
  return compareListingBucketKey(slug);
}

/** Generation fingerprint: published slugs + scores + checked/updated times. */
export function catalogueGeneration(listings: Listing[]): string {
  const rows = listings
    .filter((l) => l.status === 'published')
    .map((l) =>
      [
        l.slug,
        l.updatedAt,
        l.trust?.checkedAt ?? '',
        l.trust?.security.score ?? '',
        l.trust?.trust.score ?? '',
        l.trust?.label ?? '',
      ].join('|'),
    )
    .sort();
  return contentHash(rows.join('\n'));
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

export function buildComparePairsIndex(listings: Listing[], builtAt = new Date().toISOString()): ComparePairsIndex {
  const published = listings.filter((l) => l.status === 'published');
  const pairs = buildComparePairs(listings);
  const byListing = buildComparePeersByListing(listings);
  return {
    gen: catalogueGeneration(listings),
    builtAt,
    ttlSeconds: COMPARE_KV_TTL_SECONDS,
    pairs: pairs.map((p) => comparePairKey(p.a, p.b)),
    byListing,
    published: published.map((l) => l.slug).sort(),
    listingHashes: {},
    pairHashes: {},
  };
}

function buildBuckets(listings: Listing[], builtAt: string): {
  index: ComparePairsIndex;
  listingBuckets: ListingBucket[];
  pairBuckets: PairBucket[];
  listingCount: number;
  pairCount: number;
} {
  const index = buildComparePairsIndex(listings, builtAt);
  const bySlug = new Map(
    listings.filter((l) => l.status === 'published').map((l) => [l.slug, slimListingForCompare(l)]),
  );
  const listingBuckets: ListingBucket[] = Array.from({ length: COMPARE_LISTING_BUCKETS }, () => ({
    entries: {},
  }));
  const putListing = (slug: string, peers: Listing[]) => {
    const subject = bySlug.get(slug);
    if (!subject) return;
    const shard: CompareListingShard = { listing: subject, peers, hash: '' };
    shard.hash = contentHash(JSON.stringify({ listing: shard.listing, peers: shard.peers }));
    index.listingHashes[slug] = shard.hash;
    listingBuckets[compareBucketIndex(slug, COMPARE_LISTING_BUCKETS)]!.entries[slug] = shard;
  };
  for (const [slug, peers] of Object.entries(index.byListing)) {
    putListing(
      slug,
      peers.map((p) => bySlug.get(p)).filter((row): row is Listing => Boolean(row)),
    );
  }
  for (const slug of index.published) {
    if (index.listingHashes[slug]) continue;
    putListing(slug, []);
  }
  const pairBuckets: PairBucket[] = Array.from({ length: COMPARE_PAIR_BUCKETS }, () => ({
    entries: {},
  }));
  for (const key of index.pairs) {
    const [aSlug, bSlug] = key.split('|');
    if (!aSlug || !bSlug) continue;
    const a = bySlug.get(aSlug);
    const b = bySlug.get(bSlug);
    if (!a || !b) continue;
    const relatedSlugs = (index.byListing[aSlug] ?? []).filter((s) => s !== bSlug).slice(0, 4);
    const id = comparePairEntryId(aSlug, bSlug);
    const shard: ComparePairShard = {
      a,
      b,
      related: relatedSlugs.map((s) => bySlug.get(s)).filter((row): row is Listing => Boolean(row)),
      hash: '',
    };
    shard.hash = contentHash(JSON.stringify({ a: shard.a, b: shard.b, related: shard.related }));
    index.pairHashes[id] = shard.hash;
    pairBuckets[compareBucketIndex(id, COMPARE_PAIR_BUCKETS)]!.entries[id] = shard;
  }
  const listingCount = listingBuckets.reduce((n, b) => n + Object.keys(b.entries).length, 0);
  const pairCount = pairBuckets.reduce((n, b) => n + Object.keys(b.entries).length, 0);
  return { index, listingBuckets, pairBuckets, listingCount, pairCount };
}

async function putBody(
  kv: CacheKv,
  key: string,
  body: string,
  meta: Record<string, string>,
  gate?: KvWriteGate,
  force = false,
): Promise<'put' | 'skip'> {
  if (!force && gate) {
    const changed = await gate.putIfChanged(key, body, meta, {
      expirationTtl: COMPARE_KV_TTL_SECONDS,
    });
    return changed ? 'put' : 'skip';
  }
  if (!force) {
    const existing = await kv.get(key);
    if (existing === body) return 'skip';
  }
  await kv.put(key, body, { metadata: meta, expirationTtl: COMPARE_KV_TTL_SECONDS });
  return 'put';
}

export type CompareStoreResult = {
  keys: string[];
  pairs: number;
  listings: number;
  puts: number;
  skipped: number;
  gen: string;
};

/**
 * Write light index plus listing/pair buckets.
 * `shards: false` writes the index only (legacy callers).
 */
export async function buildAndStoreComparePairsIndex(
  kv: CacheKv,
  listings: Listing[],
  gate?: KvWriteGate,
  opts?: { shards?: boolean },
): Promise<CompareStoreResult> {
  const writeShards = opts?.shards !== false;
  const gen = catalogueGeneration(listings);
  let builtAt = new Date().toISOString();
  let refreshTtl = false;
  try {
    const prevRaw = await kv.get(COMPARE_KV_INDEX);
    if (prevRaw) {
      const prev = JSON.parse(prevRaw) as ComparePairsIndex;
      const ageMs = Date.now() - Date.parse(prev.builtAt || '');
      if (Number.isFinite(ageMs) && ageMs >= 24 * 60 * 60 * 1000) refreshTtl = true;
      // Reuse builtAt so unchanged bodies skip; refresh TTL once a day.
      else if (prev?.gen === gen && Number.isFinite(ageMs)) {
        builtAt = prev.builtAt;
      }
    }
  } catch {
    /* rebuild builtAt */
  }
  const built = buildBuckets(listings, builtAt);
  const keys: string[] = [];
  let puts = 0;
  let skipped = 0;

  const indexBody = JSON.stringify(built.index);
  const indexResult = await putBody(
    kv,
    COMPARE_KV_INDEX,
    indexBody,
    { builtAt, n: String(built.index.pairs.length), kind: 'compare-index', gen: built.index.gen },
    gate,
    refreshTtl,
  );
  keys.push(COMPARE_KV_INDEX);
  if (indexResult === 'put') puts += 1;
  else skipped += 1;

  if (writeShards) {
    for (let i = 0; i < COMPARE_LISTING_BUCKETS; i++) {
      const key = `${COMPARE_KV_LISTING_BUCKET_PREFIX}${i}`;
      const result = await putBody(
        kv,
        key,
        JSON.stringify(built.listingBuckets[i]),
        { builtAt, kind: 'compare-listing-bucket', gen: built.index.gen },
        gate,
        refreshTtl,
      );
      keys.push(key);
      if (result === 'put') puts += 1;
      else skipped += 1;
    }
    for (let i = 0; i < COMPARE_PAIR_BUCKETS; i++) {
      const key = `${COMPARE_KV_PAIR_BUCKET_PREFIX}${i}`;
      const result = await putBody(
        kv,
        key,
        JSON.stringify(built.pairBuckets[i]),
        { builtAt, kind: 'compare-pair-bucket', gen: built.index.gen },
        gate,
        refreshTtl,
      );
      keys.push(key);
      if (result === 'put') puts += 1;
      else skipped += 1;
    }
  }

  memo = {
    at: Date.now(),
    index: built.index,
    set: new Set(built.index.pairs),
    published: new Set(built.index.published),
  };
  listingBucketMemo.clear();
  pairBucketMemo.clear();
  return {
    keys,
    pairs: built.pairCount,
    listings: built.listingCount,
    puts,
    skipped,
    gen: built.index.gen,
  };
}

function indexExpired(index: ComparePairsIndex, now = Date.now()): boolean {
  const built = Date.parse(index.builtAt);
  if (!Number.isFinite(built)) return true;
  const ttlMs = (index.ttlSeconds || COMPARE_KV_TTL_SECONDS) * 1000;
  return now - built > ttlMs;
}

async function readIndex(kv: CacheKv): Promise<Memo | null> {
  const now = Date.now();
  if (memo && now - memo.at < ISOLATE_TTL_MS) {
    if (indexExpired(memo.index, now)) {
      memo = null;
      return null;
    }
    return memo;
  }
  const raw = await kv.get(COMPARE_KV_INDEX);
  if (!raw) {
    memo = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as ComparePairsIndex;
    if (!Array.isArray(parsed?.pairs) || typeof parsed.byListing !== 'object') return null;
    const index: ComparePairsIndex = {
      gen: typeof parsed.gen === 'string' ? parsed.gen : '',
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : '',
      ttlSeconds: Number(parsed.ttlSeconds) || COMPARE_KV_TTL_SECONDS,
      pairs: parsed.pairs,
      byListing: parsed.byListing ?? {},
      published: Array.isArray(parsed.published) ? parsed.published : Object.keys(parsed.byListing ?? {}),
      listingHashes: parsed.listingHashes && typeof parsed.listingHashes === 'object' ? parsed.listingHashes : {},
      pairHashes: parsed.pairHashes && typeof parsed.pairHashes === 'object' ? parsed.pairHashes : {},
      listings: parsed.listings && typeof parsed.listings === 'object' ? parsed.listings : undefined,
    };
    if (!index.gen || indexExpired(index, now)) {
      memo = null;
      return null;
    }
    memo = {
      at: now,
      index,
      set: new Set(index.pairs),
      published: new Set(index.published),
    };
    return memo;
  } catch {
    return null;
  }
}

async function readListingBucket(kv: CacheKv, key: string): Promise<ListingBucket | null> {
  const now = Date.now();
  const hit = listingBucketMemo.get(key);
  if (hit && now - hit.at < ISOLATE_BUCKET_TTL_MS) return hit.bucket;
  const raw = await kv.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ListingBucket;
    if (!parsed || typeof parsed.entries !== 'object') return null;
    listingBucketMemo.set(key, { at: now, bucket: parsed });
    return parsed;
  } catch {
    return null;
  }
}

async function readPairBucket(kv: CacheKv, key: string): Promise<PairBucket | null> {
  const now = Date.now();
  const hit = pairBucketMemo.get(key);
  if (hit && now - hit.at < ISOLATE_BUCKET_TTL_MS) return hit.bucket;
  const raw = await kv.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PairBucket;
    if (!parsed || typeof parsed.entries !== 'object') return null;
    pairBucketMemo.set(key, { at: now, bucket: parsed });
    return parsed;
  } catch {
    return null;
  }
}

/** Current catalogue generation from the index, or null when missing/stale. */
export async function loadCompareGeneration(kv: CacheKv | undefined): Promise<string | null> {
  if (!kv) return null;
  const hit = await readIndex(kv);
  return hit?.index.gen ?? null;
}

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

export async function loadCompareListingShardDetailed(
  kv: CacheKv | undefined,
  slug: string,
): Promise<CompareShardLoad<CompareListingShard>> {
  if (!kv || !slug) return { status: 'miss', gen: null };
  const hit = await readIndex(kv);
  if (!hit) return { status: 'stale', gen: null };
  if (!hit.published.has(slug)) return { status: 'disallowed', gen: hit.index.gen };
  const bucket = await readListingBucket(kv, compareListingBucketKey(slug));
  if (!bucket) return { status: 'stale', gen: hit.index.gen };
  const shard = bucket.entries[slug];
  if (!shard?.listing?.slug) return { status: 'stale', gen: hit.index.gen };
  if (hit.index.listingHashes[slug] && shard.hash !== hit.index.listingHashes[slug]) {
    return { status: 'stale', gen: hit.index.gen };
  }
  return {
    status: 'hit',
    gen: hit.index.gen,
    value: {
      listing: shard.listing,
      peers: Array.isArray(shard.peers) ? shard.peers : [],
      hash: shard.hash || '',
    },
  };
}

export async function loadComparePairShardDetailed(
  kv: CacheKv | undefined,
  aSlug: string,
  bSlug: string,
): Promise<CompareShardLoad<ComparePairShard>> {
  if (!kv) return { status: 'miss', gen: null };
  const hit = await readIndex(kv);
  if (!hit) return { status: 'stale', gen: null };
  if (!hit.set.has(comparePairKey(aSlug, bSlug))) {
    return { status: 'disallowed', gen: hit.index.gen };
  }
  const bucket = await readPairBucket(kv, comparePairBucketKey(aSlug, bSlug));
  if (!bucket) return { status: 'stale', gen: hit.index.gen };
  const id = comparePairEntryId(aSlug, bSlug);
  const shard = bucket.entries[id];
  if (!shard?.a?.slug || !shard?.b?.slug) return { status: 'stale', gen: hit.index.gen };
  if (hit.index.pairHashes[id] && shard.hash !== hit.index.pairHashes[id]) {
    return { status: 'stale', gen: hit.index.gen };
  }
  return {
    status: 'hit',
    gen: hit.index.gen,
    value: {
      a: shard.a,
      b: shard.b,
      related: Array.isArray(shard.related) ? shard.related : [],
      hash: shard.hash || '',
    },
  };
}

/** Load one listing shard (subject + peer bodies). Null when missing, stale, or unpublished. */
export async function loadCompareListingShard(
  kv: CacheKv | undefined,
  slug: string,
): Promise<CompareListingShard | null> {
  const row = await loadCompareListingShardDetailed(kv, slug);
  return row.status === 'hit' ? row.value : null;
}

/** Load one pair shard for zero-DB compare render. Null when missing, stale, or disallowed. */
export async function loadComparePairShard(
  kv: CacheKv | undefined,
  aSlug: string,
  bSlug: string,
): Promise<ComparePairShard | null> {
  const row = await loadComparePairShardDetailed(kv, aSlug, bSlug);
  return row.status === 'hit' ? row.value : null;
}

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

export function pairsFromIndex(index: ComparePairsIndex): ComparePair[] {
  return index.pairs.map((key) => {
    const [a, b] = key.split('|');
    return { a: a!, b: b! };
  });
}

export function comparePairShardPath(a: string, b: string): string {
  return comparePath(a, b);
}

/** Expected first-fill compare key count (index + listing buckets + pair buckets). */
export function compareSpeedCacheKeyCount(shards = true): number {
  return shards ? 1 + COMPARE_LISTING_BUCKETS + COMPARE_PAIR_BUCKETS : 1;
}
