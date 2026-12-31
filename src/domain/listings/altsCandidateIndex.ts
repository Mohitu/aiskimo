/**
 * Category / kind alternatives candidate index stored in Workers KV (AISKIMO_CACHE).
 * Rebuilt on cron so listing / safety / alternatives pages avoid cold full-catalogue work.
 */

import type { Listing, ListingKind } from './types';
import type { CacheKv } from './cacheKv';
import type { DualTrustReport } from '@/domain/trust/types';

export const ALTS_KV_PREFIX = 'alts:v1:';
export const ALTS_KV_META = `${ALTS_KV_PREFIX}meta`;
export const ALTS_KV_TOP = `${ALTS_KV_PREFIX}topBySecurity`;

const ISOLATE_TTL_MS = 5 * 60 * 1000;

type BucketMemo = { at: number; listings: Listing[] };
const bucketMemo = new Map<string, BucketMemo>();
let topMemo: { at: number; listings: Listing[] } | null = null;

/** Test helper. */
export function clearAltsCandidateMemo(): void {
  bucketMemo.clear();
  topMemo = null;
}

/**
 * Slim listing for KV: drop heavy check arrays while keeping scores / labels
 * needed by findAlternatives, listingRow, and indexability helpers.
 */
export function slimListingForAlts(listing: Listing): Listing {
  const trust = listing.trust ? slimTrust(listing.trust) : undefined;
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

function slimTrust(report: DualTrustReport): DualTrustReport {
  return {
    ...report,
    checks: [],
    limitations: report.limitations?.length ? report.limitations.slice(0, 4) : [],
    security: {
      ...report.security,
      checks: [],
      summary: '',
    },
    trust: {
      ...report.trust,
      checks: [],
      summary: '',
    },
  };
}

function catKey(category: string): string {
  return `${ALTS_KV_PREFIX}cat:${category}`;
}

function kindKey(kind: ListingKind | string): string {
  return `${ALTS_KV_PREFIX}kind:${kind}`;
}

/**
 * Cron-only: write per-category and per-kind candidate buckets + a small top-by-security list.
 */
export async function buildAndStoreAltsCandidateIndex(
  kv: CacheKv,
  listings: Listing[],
): Promise<{ keys: string[]; categories: number; kinds: number }> {
  const published = listings
    .filter((l) => l.status === 'published')
    .map(slimListingForAlts);

  const byCategory = new Map<string, Listing[]>();
  const byKind = new Map<string, Listing[]>();
  for (const l of published) {
    for (const c of l.categories) {
      const arr = byCategory.get(c);
      if (arr) arr.push(l);
      else byCategory.set(c, [l]);
    }
    const k = byKind.get(l.kind);
    if (k) k.push(l);
    else byKind.set(l.kind, [l]);
  }

  const keys: string[] = [];
  const builtAt = new Date().toISOString();

  for (const [category, rows] of byCategory) {
    const key = catKey(category);
    await kv.put(key, JSON.stringify(rows), {
      metadata: { builtAt, n: String(rows.length) },
    });
    keys.push(key);
    bucketMemo.set(key, { at: Date.now(), listings: rows });
  }

  for (const [kind, rows] of byKind) {
    const key = kindKey(kind);
    await kv.put(key, JSON.stringify(rows), {
      metadata: { builtAt, n: String(rows.length) },
    });
    keys.push(key);
    bucketMemo.set(key, { at: Date.now(), listings: rows });
  }

  const top = [...published]
    .filter((l) => l.trust?.security.score != null)
    .sort((a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1))
    .slice(0, 20);
  await kv.put(ALTS_KV_TOP, JSON.stringify(top), {
    metadata: { builtAt, n: String(top.length) },
  });
  keys.push(ALTS_KV_TOP);
  topMemo = { at: Date.now(), listings: top };

  await kv.put(
    ALTS_KV_META,
    JSON.stringify({
      builtAt,
      categories: [...byCategory.keys()],
      kinds: [...byKind.keys()],
      published: published.length,
    }),
  );
  keys.push(ALTS_KV_META);

  return { keys, categories: byCategory.size, kinds: byKind.size };
}

async function readBucket(kv: CacheKv, key: string): Promise<Listing[]> {
  const now = Date.now();
  const hit = bucketMemo.get(key);
  if (hit && now - hit.at < ISOLATE_TTL_MS) return hit.listings;

  const raw = await kv.get(key);
  if (!raw) {
    bucketMemo.set(key, { at: now, listings: [] });
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as Listing[];
    const listings = Array.isArray(parsed) ? parsed : [];
    bucketMemo.set(key, { at: now, listings });
    return listings;
  } catch {
    bucketMemo.set(key, { at: now, listings: [] });
    return [];
  }
}

async function readTop(kv: CacheKv): Promise<Listing[]> {
  const now = Date.now();
  if (topMemo && now - topMemo.at < ISOLATE_TTL_MS) return topMemo.listings;
  const raw = await kv.get(ALTS_KV_TOP);
  if (!raw) {
    topMemo = { at: now, listings: [] };
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as Listing[];
    const listings = Array.isArray(parsed) ? parsed : [];
    topMemo = { at: now, listings };
    return listings;
  } catch {
    topMemo = { at: now, listings: [] };
    return [];
  }
}

/**
 * Load only the category/kind buckets needed for one listing's alternatives pool.
 * Avoids re-parsing the full catalogue JSON on every request.
 */
export async function loadAltsPoolForListing(
  kv: CacheKv | undefined,
  listing: Listing,
): Promise<Listing[] | null> {
  if (!kv) return null;

  const keys = [
    ...listing.categories.map(catKey),
    kindKey(listing.kind),
  ];
  const uniqueKeys = [...new Set(keys)];
  const buckets = await Promise.all(uniqueKeys.map((k) => readBucket(kv, k)));

  // If every bucket is empty, treat as cache miss so caller can fall back.
  if (buckets.every((b) => b.length === 0)) {
    const meta = await kv.get(ALTS_KV_META);
    if (!meta) return null;
  }

  const byId = new Map<string, Listing>();
  for (const bucket of buckets) {
    for (const row of bucket) {
      if (row?.id) byId.set(row.id, row);
    }
  }
  // Keep subject out; findAlternatives also filters by id.
  byId.delete(listing.id);
  return [...byId.values()];
}

/** Small top-by-security list for listing-page right rail (KV, not full catalogue). */
export async function loadTopBySecurity(kv: CacheKv | undefined): Promise<Listing[]> {
  if (!kv) return [];
  return readTop(kv);
}

/**
 * Pool for listing / safety / alternatives pages: KV buckets + top rail rows.
 * Returns null when KV has no usable index (caller may fall back to catalogue).
 */
export async function loadPeerPoolForListing(
  kv: CacheKv | undefined,
  listing: Listing,
): Promise<Listing[] | null> {
  const pool = await loadAltsPoolForListing(kv, listing);
  if (pool == null) return null;
  const top = await loadTopBySecurity(kv);
  if (top.length === 0) return pool;
  const byId = new Map<string, Listing>();
  for (const row of pool) byId.set(row.id, row);
  for (const row of top) {
    if (row.id !== listing.id) byId.set(row.id, row);
  }
  return [...byId.values()];
}
