/**
 * Alternatives candidate index stored in Workers KV (AISKIMO_CACHE).
 * Consolidated into a few large keys (Free-plan write budget).
 * Rebuilt on cron so listing / safety / alternatives pages avoid cold full-catalogue work.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import type { DualTrustReport } from '@/domain/trust/types';

export const ALTS_KV_PREFIX = 'alts:v1:';
/** Single blob: byCategory + byKind + topBySecurity (≤25 MiB KV value). */
export const ALTS_KV_INDEX = `${ALTS_KV_PREFIX}index`;
/** @deprecated legacy per-bucket meta; kept for miss detection during rollout. */
export const ALTS_KV_META = `${ALTS_KV_PREFIX}meta`;
/** @deprecated */
export const ALTS_KV_TOP = `${ALTS_KV_PREFIX}topBySecurity`;

const ISOLATE_TTL_MS = 5 * 60 * 1000;

export type AltsCandidateIndex = {
  byCategory: Record<string, Listing[]>;
  byKind: Record<string, Listing[]>;
  topBySecurity: Listing[];
};

type IndexMemo = { at: number; index: AltsCandidateIndex };
let indexMemo: IndexMemo | null = null;

/** Test helper. */
export function clearAltsCandidateMemo(): void {
  indexMemo = null;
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

export function buildAltsCandidateIndex(listings: Listing[]): AltsCandidateIndex {
  const published = listings
    .filter((l) => l.status === 'published')
    .map(slimListingForAlts);

  const byCategory: Record<string, Listing[]> = {};
  const byKind: Record<string, Listing[]> = {};
  for (const l of published) {
    for (const c of l.categories) {
      (byCategory[c] ??= []).push(l);
    }
    (byKind[l.kind] ??= []).push(l);
  }

  const topBySecurity = [...published]
    .filter((l) => l.trust?.security.score != null)
    .sort((a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1))
    .slice(0, 20);

  return { byCategory, byKind, topBySecurity };
}

/**
 * Cron-only: write one consolidated alternatives index key (hash-gated when gate provided).
 */
export async function buildAndStoreAltsCandidateIndex(
  kv: CacheKv,
  listings: Listing[],
  gate?: KvWriteGate,
): Promise<{ keys: string[]; categories: number; kinds: number; puts: number; skipped: number }> {
  const index = buildAltsCandidateIndex(listings);
  const body = JSON.stringify(index);
  const builtAt = new Date().toISOString();
  let puts = 0;
  let skipped = 0;

  if (gate) {
    const changed = await gate.putIfChanged(ALTS_KV_INDEX, body, {
      builtAt,
      n: String(Object.keys(index.byCategory).length),
    });
    if (changed) puts = 1;
    else skipped = 1;
  } else {
    await kv.put(ALTS_KV_INDEX, body, {
      metadata: { builtAt, n: String(Object.keys(index.byCategory).length) },
    });
    puts = 1;
  }

  indexMemo = { at: Date.now(), index };
  return {
    keys: [ALTS_KV_INDEX],
    categories: Object.keys(index.byCategory).length,
    kinds: Object.keys(index.byKind).length,
    puts,
    skipped,
  };
}

async function readIndex(kv: CacheKv): Promise<AltsCandidateIndex | null> {
  const now = Date.now();
  if (indexMemo && now - indexMemo.at < ISOLATE_TTL_MS) return indexMemo.index;

  const raw = await kv.get(ALTS_KV_INDEX);
  if (!raw) {
    indexMemo = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as AltsCandidateIndex;
    if (!parsed?.byCategory || !parsed?.byKind) return null;
    const index: AltsCandidateIndex = {
      byCategory: parsed.byCategory,
      byKind: parsed.byKind,
      topBySecurity: Array.isArray(parsed.topBySecurity) ? parsed.topBySecurity : [],
    };
    indexMemo = { at: now, index };
    return index;
  } catch {
    return null;
  }
}

/**
 * Load category/kind peers for one listing from the consolidated KV index.
 * Isolate memo avoids re-parsing the JSON blob on every peer page in the same isolate.
 */
export async function loadAltsPoolForListing(
  kv: CacheKv | undefined,
  listing: Listing,
): Promise<Listing[] | null> {
  if (!kv) return null;
  const index = await readIndex(kv);
  if (!index) return null;

  const byId = new Map<string, Listing>();
  for (const c of listing.categories) {
    for (const row of index.byCategory[c] ?? []) {
      if (row?.id) byId.set(row.id, row);
    }
  }
  for (const row of index.byKind[listing.kind] ?? []) {
    if (row?.id) byId.set(row.id, row);
  }
  byId.delete(listing.id);
  return [...byId.values()];
}

/** Small top-by-security list for listing-page right rail. */
export async function loadTopBySecurity(kv: CacheKv | undefined): Promise<Listing[]> {
  if (!kv) return [];
  const index = await readIndex(kv);
  return index?.topBySecurity ?? [];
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
