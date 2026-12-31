import { findAlternatives } from './alternatives';
import type { Listing } from './types';

/** Same display limit for /alternatives HTML, .md, .json, and sitemap decisions. */
export const ALTERNATIVES_DISPLAY_LIMIT = 30;

/**
 * Completed, current-methodology scan suitable for indexable safety pages.
 * "Insufficient evidence" at any coverage is treated as unscanned.
 */
export function hasIndexableScan(listing: Listing): boolean {
  const report = listing.trust;
  if (!report) return false;
  if (report.label === 'not_checked') return false;
  if (report.label === 'insufficient_evidence') return false;
  if (report.stale) return false;
  return true;
}

export function isSafetyIndexable(listing: Listing): boolean {
  return listing.status === 'published' && hasIndexableScan(listing);
}

/** Alternatives actually shown on the alternatives page (shared across HTML/md/json/sitemap). */
export function displayedAlternatives(
  listing: Listing,
  pool: Listing[],
  limit = ALTERNATIVES_DISPLAY_LIMIT,
): Listing[] {
  return findAlternatives(listing, pool, limit);
}

/**
 * Index alternatives pages only when at least `min` of the displayed alternatives
 * have an indexable scan. Insufficient-evidence subjects are never indexable, and
 * insufficient-evidence peers do not count toward the scanned minimum.
 */
export function isAlternativesIndexable(
  listing: Listing,
  pool: Listing[],
  min = 3,
  limit = ALTERNATIVES_DISPLAY_LIMIT,
): boolean {
  if (listing.status !== 'published') return false;
  // Insufficient-evidence subjects never get an indexable alternatives page.
  if (listing.trust?.label === 'insufficient_evidence') return false;
  const displayed = displayedAlternatives(listing, pool, limit);
  // Peers with insufficient_evidence do not count (hasIndexableScan is false for them).
  return displayed.filter(hasIndexableScan).length >= min;
}

/**
 * Precompute which listing slugs get an indexable /alternatives URL.
 * Builds category/kind indexes once so sitemap generation stays near-linear.
 */
export function indexableAlternativesSlugs(
  published: Listing[],
  min = 3,
  limit = ALTERNATIVES_DISPLAY_LIMIT,
): Set<string> {
  const byCategory = new Map<string, Listing[]>();
  const byKind = new Map<string, Listing[]>();
  for (const l of published) {
    if (l.status !== 'published') continue;
    for (const c of l.categories) {
      const arr = byCategory.get(c);
      if (arr) arr.push(l);
      else byCategory.set(c, [l]);
    }
    const kindArr = byKind.get(l.kind);
    if (kindArr) kindArr.push(l);
    else byKind.set(l.kind, [l]);
  }

  const out = new Set<string>();
  for (const listing of published) {
    if (listing.status !== 'published') continue;
    if (listing.trust?.label === 'insufficient_evidence') continue;
    const cand = new Map<string, Listing>();
    for (const c of listing.categories) {
      for (const peer of byCategory.get(c) ?? []) {
        if (peer.id !== listing.id) cand.set(peer.id, peer);
      }
    }
    for (const peer of byKind.get(listing.kind) ?? []) {
      if (peer.id !== listing.id) cand.set(peer.id, peer);
    }
    if (cand.size < min) continue;
    const pool = [...cand.values()];
    if (isAlternativesIndexable(listing, pool, min, limit)) out.add(listing.slug);
  }
  return out;
}
