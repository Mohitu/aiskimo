import { findAlternatives } from './alternatives';
import type { Listing } from './types';

/** Completed, current-methodology scan suitable for indexable safety pages. */
export function hasIndexableScan(listing: Listing): boolean {
  const report = listing.trust;
  if (!report) return false;
  if (report.label === 'not_checked') return false;
  if (report.stale) return false;
  return true;
}

export function isSafetyIndexable(listing: Listing): boolean {
  return listing.status === 'published' && hasIndexableScan(listing);
}

/** Alternatives page is indexable only with at least 3 scanned alternatives. */
export function isAlternativesIndexable(listing: Listing, pool: Listing[], min = 3): boolean {
  if (listing.status !== 'published') return false;
  const scanned = findAlternatives(listing, pool, 50).filter(hasIndexableScan);
  return scanned.length >= min;
}

export function scannedAlternativeCount(listing: Listing, pool: Listing[]): number {
  return findAlternatives(listing, pool, 50).filter(hasIndexableScan).length;
}
