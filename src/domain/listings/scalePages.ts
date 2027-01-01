/**
 * Programmatic SEO pages from real scan data only - no filler copy.
 *
 * Routes:
 *   /is-<slug>-safe
 *   /compare/<a>-vs-<b>
 *   /alternatives/<slug>          (existing)
 *   /category/<cat>/permissions
 *   /permissions/<tag>
 */

import { findAlternatives } from './alternatives';
import { hasIndexableScan, isAlternativesIndexable, isSafetyIndexable } from './seoIndexability';
import type { Listing } from './types';
import type { CheckResult } from '@/domain/trust/types';

/** Minimum distinct facts before a page may be indexed. */
export const SCALE_MIN_FACTS = 3;

/** Cap compare peers considered per listing while building candidates. */
export const COMPARE_PEER_LIMIT = 8;

/** Max compare pairs that may include any single listing (either side). */
export const COMPARE_PER_LISTING_CAP = 20;

/** Soft cap on emitted compare pairs for sitemap / rebuild CPU. */
export const COMPARE_PAIR_SOFT_CAP = 800;

/**
 * @deprecated Truncation removed; child sitemaps list all indexable URLs.
 * Kept as an alias so older callers compile until migrated.
 */
export const SCALE_SITEMAP_URL_SOFT_CAP = Number.POSITIVE_INFINITY;

/** Permission hub needs at least this many scanned listings with known evidence. */
export const PERMISSION_HUB_MIN_LISTINGS = 5;

/** Categories too broad to justify a compare pair by themselves. */
export const COMPARE_GENERIC_CATEGORIES = new Set(['open-source', 'saas', 'other']);

export const PERMISSION_TAGS = [
  'shell',
  'exec',
  'bash',
  'terminal',
  'filesystem',
  'write_file',
  'delete',
  'credentials',
  'secret',
  'sudo',
  'eval',
  'browser_evaluate',
  'run_command',
] as const;

export type PermissionTag = (typeof PERMISSION_TAGS)[number];

const PERMISSION_TAG_SET = new Set<string>(PERMISSION_TAGS);

export function isSafePath(slug: string): string {
  return `/is-${encodeURIComponent(slug)}-safe`;
}

export function parseIsSafePath(pathname: string): string | null {
  const m = pathname.match(/^\/is-([a-z0-9][a-z0-9-]{0,80})-safe$/i);
  return m ? decodeURIComponent(m[1]) : null;
}

export function comparePath(a: string, b: string): string {
  const [left, right] = a.localeCompare(b) <= 0 ? [a, b] : [b, a];
  return `/compare/${encodeURIComponent(left)}-vs-${encodeURIComponent(right)}`;
}

export function parseComparePath(pathname: string): { a: string; b: string } | null {
  const m = pathname.match(/^\/compare\/([a-z0-9][a-z0-9-]{0,80})-vs-([a-z0-9][a-z0-9-]{0,80})$/i);
  if (!m) return null;
  return { a: decodeURIComponent(m[1]), b: decodeURIComponent(m[2]) };
}

export function categoryPermissionsPath(category: string, page = 1): string {
  const base = `/category/${encodeURIComponent(category)}/permissions`;
  return page <= 1 ? base : `${base}/page/${page}`;
}

export function parseCategoryPermissionsPath(
  pathname: string,
): { category: string; page: number } | null {
  const m = pathname.match(
    /^\/category\/([a-z0-9][a-z0-9-]{0,40})\/permissions(?:\/page\/(\d+))?$/i,
  );
  if (!m) return null;
  const page = m[2] ? Number(m[2]) : 1;
  if (!Number.isInteger(page) || page < 1) return null;
  return { category: decodeURIComponent(m[1]), page };
}

export function permissionTagPath(tag: string, page = 1): string {
  const base = `/permissions/${encodeURIComponent(tag)}`;
  return page <= 1 ? base : `${base}/page/${page}`;
}

export function parsePermissionTagPath(
  pathname: string,
): { tag: string; page: number } | null {
  const m = pathname.match(/^\/permissions\/([a-z0-9][a-z0-9_]{0,40})(?:\/page\/(\d+))?$/i);
  if (!m) return null;
  const tag = decodeURIComponent(m[1]).toLowerCase();
  if (!PERMISSION_TAG_SET.has(tag)) return null;
  const page = m[2] ? Number(m[2]) : 1;
  if (!Number.isInteger(page) || page < 1) return null;
  return { tag, page };
}

function permissionsCheck(listing: Listing): CheckResult | undefined {
  return listing.trust?.checks?.find((c) => c.id === 'permissions');
}

/** Known (pass/warn/fail) checks with stored summaries. */
export function knownEvidenceChecks(listing: Listing): CheckResult[] {
  return (listing.trust?.checks ?? []).filter(
    (c) =>
      (c.status === 'pass' || c.status === 'warn' || c.status === 'fail') &&
      Boolean(c.summary?.trim()),
  );
}

/**
 * Evidence beyond the score blurb shared with /l and /tools/.../safety:
 * at least one warn/fail, or known permission tags from a completed scan.
 */
export function isSafeDistinctEvidence(listing: Listing): boolean {
  if (!hasIndexableScan(listing)) return false;
  const concerning = knownEvidenceChecks(listing).filter(
    (c) => c.status === 'warn' || c.status === 'fail',
  );
  if (concerning.length >= 1) return true;
  const perm = permissionsCheck(listing);
  if (
    perm &&
    (perm.status === 'pass' || perm.status === 'warn' || perm.status === 'fail') &&
    permissionTagsForListing(listing).length > 0
  ) {
    return true;
  }
  return false;
}

/** Distinct real facts available for a short "is safe" answer page. */
export function isSafeFactCount(listing: Listing): number {
  const report = listing.trust;
  if (!report) return 0;
  let n = 0;
  // Only count known evidence checks - not coverage/date alone.
  n += knownEvidenceChecks(listing).length;
  return n;
}

/**
 * Is-safe pages reuse listing/safety evidence, so they stay noindex and
 * consolidate to /tools/<slug>/safety (see renderIsSafePage canonicalPath).
 * Kept as a function so sitemap/IndexNow share one gate.
 */
export function isIsSafeIndexable(_listing: Listing): boolean {
  return false;
}

/** Meaningful shared categories (excludes open-source / saas / other alone). */
export function meaningfulSharedCategories(a: Listing, b: Listing): string[] {
  return a.categories.filter(
    (c) => b.categories.includes(c) && !COMPARE_GENERIC_CATEGORIES.has(c),
  );
}

/** True when both sides have at least one check with a different known status. */
export function compareHasCheckDifferences(a: Listing, b: Listing): boolean {
  const aMap = new Map(knownEvidenceChecks(a).map((c) => [c.id, c.status]));
  const bMap = new Map(knownEvidenceChecks(b).map((c) => [c.id, c.status]));
  for (const [id, status] of aMap) {
    const other = bMap.get(id);
    if (other && other !== status) return true;
  }
  return false;
}

export function compareFactCount(a: Listing, b: Listing): number {
  let n = 0;
  if (meaningfulSharedCategories(a, b).length) n += 2;
  if (compareHasCheckDifferences(a, b)) n += 2;
  n += Math.min(knownEvidenceChecks(a).length, 3);
  n += Math.min(knownEvidenceChecks(b).length, 3);
  return n;
}

export function isCompareIndexable(a: Listing, b: Listing): boolean {
  if (a.status !== 'published' || b.status !== 'published') return false;
  if (a.slug === b.slug) return false;
  if (!isSafetyIndexable(a) || !isSafetyIndexable(b)) return false;
  if (meaningfulSharedCategories(a, b).length === 0) return false;
  if (!compareHasCheckDifferences(a, b)) return false;
  return compareFactCount(a, b) >= SCALE_MIN_FACTS;
}

export type ComparePair = { a: string; b: string };

export function comparePairKey(a: string, b: string): string {
  return a.localeCompare(b) <= 0 ? `${a}|${b}` : `${b}|${a}`;
}

/** Higher is more related - used to prefer the best pairs under the per-listing cap. */
export function compareRelatedness(a: Listing, b: Listing): number {
  const shared = meaningfulSharedCategories(a, b).length;
  let diffs = 0;
  const aMap = new Map(knownEvidenceChecks(a).map((c) => [c.id, c.status]));
  const bMap = new Map(knownEvidenceChecks(b).map((c) => [c.id, c.status]));
  for (const [id, status] of aMap) {
    const other = bMap.get(id);
    if (other && other !== status) diffs += 1;
  }
  const aScore = a.trust?.security.score ?? 0;
  const bScore = b.trust?.security.score ?? 0;
  const proximity = 100 - Math.min(100, Math.abs(aScore - bScore));
  return shared * 1_000 + diffs * 100 + proximity;
}

type CompareBuildOpts = {
  peerLimit?: number;
  softCap?: number;
  perListingCap?: number;
};

type CompareCacheEntry = {
  pairs: ComparePair[];
  set: Set<string>;
  byListing: Map<string, string[]>;
  peerLimit: number;
  softCap: number;
  perListingCap: number;
};

/** Request-scoped cache: rebuild once per pool array, not once per isAllowedComparePair call. */
const comparePairCache = new WeakMap<object, CompareCacheEntry>();

function buildCompareCache(
  listings: Listing[],
  opts: CompareBuildOpts = {},
): CompareCacheEntry {
  const peerLimit = opts.peerLimit ?? COMPARE_PEER_LIMIT;
  const softCap = opts.softCap ?? COMPARE_PAIR_SOFT_CAP;
  const perListingCap = opts.perListingCap ?? COMPARE_PER_LISTING_CAP;
  const published = listings.filter((l) => l.status === 'published');
  const bySlug = new Map(published.map((l) => [l.slug, l]));
  const ranked = [...published]
    .filter(isSafetyIndexable)
    .sort((x, y) => {
      const xs = x.trust?.security.score ?? -1;
      const ys = y.trust?.security.score ?? -1;
      if (ys !== xs) return ys - xs;
      return x.slug.localeCompare(y.slug);
    });

  const candidates: Array<{ a: string; b: string; score: number }> = [];
  const seen = new Set<string>();
  for (const listing of ranked) {
    const peers = findAlternatives(listing, published, peerLimit * 4)
      .filter((p) => meaningfulSharedCategories(listing, p).length > 0)
      .slice(0, peerLimit);
    for (const peer of peers) {
      if (!bySlug.has(peer.slug)) continue;
      if (!isCompareIndexable(listing, peer)) continue;
      const key = comparePairKey(listing.slug, peer.slug);
      if (seen.has(key)) continue;
      seen.add(key);
      const [left, right] =
        listing.slug.localeCompare(peer.slug) <= 0
          ? [listing.slug, peer.slug]
          : [peer.slug, listing.slug];
      candidates.push({
        a: left,
        b: right,
        score: compareRelatedness(listing, peer),
      });
    }
  }

  candidates.sort((x, y) => {
    if (y.score !== x.score) return y.score - x.score;
    const ak = `${x.a}|${x.b}`;
    const bk = `${y.a}|${y.b}`;
    return ak.localeCompare(bk);
  });

  const counts = new Map<string, number>();
  const pairs: ComparePair[] = [];
  const set = new Set<string>();
  const byListing = new Map<string, string[]>();
  const bump = (slug: string, other: string) => {
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
    const arr = byListing.get(slug) ?? [];
    arr.push(other);
    byListing.set(slug, arr);
  };

  for (const row of candidates) {
    if (pairs.length >= softCap) break;
    if ((counts.get(row.a) ?? 0) >= perListingCap) continue;
    if ((counts.get(row.b) ?? 0) >= perListingCap) continue;
    pairs.push({ a: row.a, b: row.b });
    set.add(`${row.a}|${row.b}`);
    bump(row.a, row.b);
    bump(row.b, row.a);
  }

  return { pairs, set, byListing, peerLimit, softCap, perListingCap };
}

function compareCacheFor(
  listings: Listing[],
  opts: CompareBuildOpts = {},
): CompareCacheEntry {
  const peerLimit = opts.peerLimit ?? COMPARE_PEER_LIMIT;
  const softCap = opts.softCap ?? COMPARE_PAIR_SOFT_CAP;
  const perListingCap = opts.perListingCap ?? COMPARE_PER_LISTING_CAP;
  const cached = comparePairCache.get(listings);
  if (
    cached &&
    cached.peerLimit === peerLimit &&
    cached.softCap === softCap &&
    cached.perListingCap === perListingCap
  ) {
    return cached;
  }
  const built = buildCompareCache(listings, { peerLimit, softCap, perListingCap });
  comparePairCache.set(listings, built);
  return built;
}

/**
 * Build canonical compare pairs: most-related first, capped per listing and overall.
 */
export function buildComparePairs(
  listings: Listing[],
  opts: CompareBuildOpts = {},
): ComparePair[] {
  return compareCacheFor(listings, opts).pairs;
}

/** Pair keys plus per-listing peer slugs for KV persistence. */
export function buildComparePeersByListing(
  listings: Listing[],
  opts: CompareBuildOpts = {},
): Record<string, string[]> {
  const byListing = compareCacheFor(listings, opts).byListing;
  const out: Record<string, string[]> = {};
  for (const [slug, peers] of byListing) {
    if (peers.length) out[slug] = peers;
  }
  return out;
}

/** Cached set of `left|right` keys for the allowed compare catalogue. */
export function allowedComparePairSet(
  pool: Listing[],
  opts: CompareBuildOpts = {},
): Set<string> {
  return compareCacheFor(pool, opts).set;
}

/** Allowed compare partners for one listing (most related first, already capped). */
export function allowedComparePeersForListing(
  listing: Listing,
  pool: Listing[],
  limit = 6,
  opts: CompareBuildOpts = {},
): Listing[] {
  const cache = compareCacheFor(pool, opts);
  const peers = cache.byListing.get(listing.slug) ?? [];
  const bySlug = new Map(pool.map((l) => [l.slug, l]));
  const out: Listing[] = [];
  for (const slug of peers) {
    const peer = bySlug.get(slug);
    if (peer) out.push(peer);
    if (out.length >= limit) break;
  }
  return out;
}

/** True when the pair is in the capped generated compare set. */
export function isAllowedComparePair(
  a: Listing,
  b: Listing,
  pool: Listing[],
  opts: CompareBuildOpts = {},
): boolean {
  if (!isCompareIndexable(a, b)) return false;
  return allowedComparePairSet(pool, opts).has(comparePairKey(a.slug, b.slug));
}

export function permissionTagsForListing(listing: Listing): PermissionTag[] {
  const check = permissionsCheck(listing);
  if (!check) return [];
  if (check.status !== 'pass' && check.status !== 'warn' && check.status !== 'fail') return [];
  const tags = new Set<PermissionTag>();
  const evidence = check.evidence || {};
  const risky = Array.isArray(evidence.risky) ? evidence.risky : [];
  for (const r of risky) {
    const key = String(r).toLowerCase();
    if (PERMISSION_TAG_SET.has(key)) tags.add(key as PermissionTag);
  }
  const toolNames = Array.isArray(evidence.toolNames) ? evidence.toolNames : [];
  for (const name of toolNames) {
    const lower = String(name).toLowerCase();
    for (const tag of PERMISSION_TAGS) {
      if (new RegExp(`(?:^|[^a-z0-9])${tag}(?:$|[^a-z0-9])`, 'i').test(lower)) {
        tags.add(tag);
      }
    }
  }
  const blob = `${check.summary || ''}`.toLowerCase();
  for (const tag of PERMISSION_TAGS) {
    if (new RegExp(`\\b${tag}\\b`, 'i').test(blob)) tags.add(tag);
  }
  return [...tags];
}

/** Scanned listings with known (non-unknown) permission evidence. */
export function listingsWithPermissionEvidence(listings: Listing[]): Listing[] {
  return listings.filter((l) => {
    if (!hasIndexableScan(l)) return false;
    const check = permissionsCheck(l);
    if (!check) return false;
    if (check.status !== 'pass' && check.status !== 'warn' && check.status !== 'fail') return false;
    return Boolean(check.summary?.trim());
  });
}

export function listingsForPermissionTag(listings: Listing[], tag: string): Listing[] {
  const needle = tag.toLowerCase();
  return listingsWithPermissionEvidence(listings).filter((l) =>
    permissionTagsForListing(l).includes(needle as PermissionTag),
  );
}

export function isCategoryPermissionsIndexable(
  category: string,
  listings: Listing[],
): boolean {
  const inCat = listingsWithPermissionEvidence(listings).filter((l) =>
    l.categories.includes(category),
  );
  return inCat.length >= PERMISSION_HUB_MIN_LISTINGS;
}

export function isPermissionTagIndexable(tag: string, listings: Listing[]): boolean {
  if (!PERMISSION_TAG_SET.has(tag)) return false;
  return listingsForPermissionTag(listings, tag).length >= PERMISSION_HUB_MIN_LISTINGS;
}

export type ScaleSitemapUrl = {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
};

function listingLastmodDay(listing: Listing): string | undefined {
  if (!listing.trust || listing.trust.label === 'not_checked') return undefined;
  const raw = listing.trust.lastChangedAt || listing.trust.checkedAt;
  if (!raw) return undefined;
  const day = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
}

/**
 * Programmatic scale URLs for sitemap / IndexNow (indexable only).
 * No soft-cap truncation - callers split into child sitemaps by type.
 */
export function scaleSitemapEntries(
  origin: string,
  listings: Listing[],
  categories: string[],
  _opts: { softCap?: number } = {},
): ScaleSitemapUrl[] {
  const base = origin.replace(/\/$/, '');
  const published = listings.filter((l) => l.status === 'published');
  const bySlug = new Map(published.map((l) => [l.slug, l]));
  const urls: ScaleSitemapUrl[] = [];

  for (const listing of published) {
    if (!isIsSafeIndexable(listing)) continue;
    urls.push({
      loc: `${base}${isSafePath(listing.slug)}`,
      lastmod: listingLastmodDay(listing),
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  for (const c of categories) {
    if (!isCategoryPermissionsIndexable(c, published)) continue;
    urls.push({
      loc: `${base}${categoryPermissionsPath(c)}`,
      changefreq: 'weekly',
      priority: '0.55',
    });
  }

  for (const tag of PERMISSION_TAGS) {
    if (!isPermissionTagIndexable(tag, published)) continue;
    urls.push({
      loc: `${base}${permissionTagPath(tag)}`,
      changefreq: 'weekly',
      priority: '0.5',
    });
  }

  for (const pair of buildComparePairs(published)) {
    const a = bySlug.get(pair.a);
    const b = bySlug.get(pair.b);
    if (!a || !b) continue;
    const lastA = listingLastmodDay(a);
    const lastB = listingLastmodDay(b);
    const lastmod =
      lastA && lastB ? (lastA > lastB ? lastA : lastB) : lastA || lastB;
    urls.push({
      loc: `${base}${comparePath(pair.a, pair.b)}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.55',
    });
  }

  return urls;
}

/** Split scale URLs into typed buckets for child sitemaps. */
export function scaleSitemapByType(
  origin: string,
  listings: Listing[],
  categories: string[],
): {
  isSafe: ScaleSitemapUrl[];
  compare: ScaleSitemapUrl[];
  permissions: ScaleSitemapUrl[];
} {
  const all = scaleSitemapEntries(origin, listings, categories);
  return {
    isSafe: all.filter((u) => u.loc.includes('/is-') && u.loc.endsWith('-safe')),
    compare: all.filter((u) => u.loc.includes('/compare/')),
    permissions: all.filter(
      (u) => u.loc.includes('/permissions') || u.loc.includes('/permissions/'),
    ),
  };
}

/** Count programmatic URLs this catalogue would emit (excluding thin/noindex). */
export function countScalePages(listings: Listing[], categories: string[]): {
  isSafe: number;
  compare: number;
  alternatives: number;
  categoryPermissions: number;
  permissionTags: number;
  total: number;
} {
  const published = listings.filter((l) => l.status === 'published');
  const isSafe = published.filter(isIsSafeIndexable).length;
  const compare = buildComparePairs(published).length;
  const alternatives = published.filter((l) => isAlternativesIndexable(l, published)).length;
  const categoryPermissions = categories.filter((c) =>
    isCategoryPermissionsIndexable(c, published),
  ).length;
  const permissionTags = PERMISSION_TAGS.filter((t) =>
    isPermissionTagIndexable(t, published),
  ).length;
  return {
    isSafe,
    compare,
    alternatives,
    categoryPermissions,
    permissionTags,
    total: isSafe + compare + alternatives + categoryPermissions + permissionTags,
  };
}
