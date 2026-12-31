/**
 * Programmatic SEO pages from real scan data only — no filler copy.
 *
 * Routes:
 *   /is-<slug>-safe
 *   /compare/<a>-vs-<b>
 *   /alternatives/<slug>          (existing)
 *   /category/<cat>/permissions
 *   /permissions/<tag>
 */

import { findAlternatives } from './alternatives';
import { isAlternativesIndexable, isSafetyIndexable } from './seoIndexability';
import type { Listing } from './types';
import type { CheckResult } from '@/domain/trust/types';

/** Minimum distinct facts before a page may be indexed. */
export const SCALE_MIN_FACTS = 3;

/** Cap compare peers per listing (same-category preference via findAlternatives). */
export const COMPARE_PEER_LIMIT = 10;

/** Soft cap on emitted compare pairs for sitemap / rebuild CPU. */
export const COMPARE_PAIR_SOFT_CAP = 8_000;

/** Permission hub needs at least this many listings with real S3 evidence. */
export const PERMISSION_HUB_MIN_LISTINGS = 5;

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

export function categoryPermissionsPath(category: string): string {
  return `/category/${encodeURIComponent(category)}/permissions`;
}

export function parseCategoryPermissionsPath(pathname: string): string | null {
  const m = pathname.match(/^\/category\/([a-z0-9][a-z0-9-]{0,40})\/permissions$/i);
  return m ? decodeURIComponent(m[1]) : null;
}

export function permissionTagPath(tag: string): string {
  return `/permissions/${encodeURIComponent(tag)}`;
}

export function parsePermissionTagPath(pathname: string): string | null {
  const m = pathname.match(/^\/permissions\/([a-z0-9][a-z0-9_]{0,40})$/i);
  if (!m) return null;
  const tag = decodeURIComponent(m[1]).toLowerCase();
  return PERMISSION_TAG_SET.has(tag) ? tag : null;
}

function permissionsCheck(listing: Listing): CheckResult | undefined {
  return listing.trust?.checks?.find((c) => c.id === 'permissions');
}

/** Distinct real facts available for a short "is safe" answer page. */
export function isSafeFactCount(listing: Listing): number {
  const report = listing.trust;
  if (!report) return 0;
  let n = 0;
  if (report.label && report.label !== 'not_checked') n += 1;
  if (report.security.score != null && Number.isFinite(report.security.score)) n += 1;
  if (report.trust.score != null && Number.isFinite(report.trust.score)) n += 1;
  if (report.coverage != null && Number.isFinite(report.coverage)) n += 1;
  if (report.checkedAt) n += 1;
  const evidenceChecks = (report.checks ?? []).filter(
    (c) => c.summary && c.status !== 'skip' && c.id !== 'permissions',
  );
  n += Math.min(evidenceChecks.length, 5);
  const perm = permissionsCheck(listing);
  if (perm?.summary) n += 1;
  return n;
}

export function isIsSafeIndexable(listing: Listing): boolean {
  return (
    listing.status === 'published' &&
    isSafetyIndexable(listing) &&
    isSafeFactCount(listing) >= SCALE_MIN_FACTS
  );
}

export function compareFactCount(a: Listing, b: Listing): number {
  let n = 0;
  if (a.trust?.label && a.trust.label !== 'not_checked') n += 1;
  if (b.trust?.label && b.trust.label !== 'not_checked') n += 1;
  if (a.trust?.security.score != null) n += 1;
  if (b.trust?.security.score != null) n += 1;
  if (a.trust?.trust.score != null) n += 1;
  if (b.trust?.trust.score != null) n += 1;
  const shared = a.categories.filter((c) => b.categories.includes(c));
  if (shared.length) n += 1;
  return n;
}

export function isCompareIndexable(a: Listing, b: Listing): boolean {
  if (a.status !== 'published' || b.status !== 'published') return false;
  if (a.slug === b.slug) return false;
  if (!isSafetyIndexable(a) || !isSafetyIndexable(b)) return false;
  const shared = a.categories.filter((c) => b.categories.includes(c));
  if (shared.length === 0 && a.kind !== b.kind) return false;
  return compareFactCount(a, b) >= SCALE_MIN_FACTS;
}

export type ComparePair = { a: string; b: string };

/**
 * Build canonical compare pairs: for each indexable listing, take up to
 * COMPARE_PEER_LIMIT alternatives and emit ordered slug pairs.
 */
export function buildComparePairs(
  listings: Listing[],
  opts: { peerLimit?: number; softCap?: number } = {},
): ComparePair[] {
  const peerLimit = opts.peerLimit ?? COMPARE_PEER_LIMIT;
  const softCap = opts.softCap ?? COMPARE_PAIR_SOFT_CAP;
  const published = listings.filter((l) => l.status === 'published');
  const bySlug = new Map(published.map((l) => [l.slug, l]));
  const seen = new Set<string>();
  const pairs: ComparePair[] = [];

  const ranked = [...published]
    .filter(isSafetyIndexable)
    .sort((x, y) => {
      const xs = x.trust?.security.score ?? -1;
      const ys = y.trust?.security.score ?? -1;
      if (ys !== xs) return ys - xs;
      return x.slug.localeCompare(y.slug);
    });

  for (const listing of ranked) {
    if (pairs.length >= softCap) break;
    const peers = findAlternatives(listing, published, peerLimit);
    for (const peer of peers) {
      if (!bySlug.has(peer.slug)) continue;
      if (!isCompareIndexable(listing, peer)) continue;
      const [left, right] =
        listing.slug.localeCompare(peer.slug) <= 0
          ? [listing.slug, peer.slug]
          : [peer.slug, listing.slug];
      const key = `${left}|${right}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ a: left, b: right });
      if (pairs.length >= softCap) break;
    }
  }
  return pairs;
}

export function permissionTagsForListing(listing: Listing): PermissionTag[] {
  const check = permissionsCheck(listing);
  if (!check) return [];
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
      if (lower.includes(tag)) tags.add(tag);
    }
  }
  // README / summary text may mention tags even when arrays are empty.
  const blob = `${check.summary || ''}`.toLowerCase();
  for (const tag of PERMISSION_TAGS) {
    if (new RegExp(`\\b${tag}\\b`, 'i').test(blob)) tags.add(tag);
  }
  return [...tags];
}

export function listingsWithPermissionEvidence(listings: Listing[]): Listing[] {
  return listings.filter((l) => {
    if (l.status !== 'published') return false;
    const check = permissionsCheck(l);
    if (!check) return false;
    if (check.status === 'skip') return false;
    return Boolean(check.summary);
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
