/**
 * Justified mosaic tile sizing for directory-style listing grids.
 * Size scales with trust/security prominence; order is live by score.
 */

import type { Listing } from './types';
import { bandForScore } from '@/domain/trust/aggregate';
import type { PillarScore } from '@/domain/trust/types';

export type MosaicSize = 'xl' | 'lg' | 'md' | 'sm';

export type RankedListing = Listing & { rank: number; mosaicSize: MosaicSize };

/** Security score preferred; falls back to trust score. */
export function listingRankScore(listing: Listing): number {
  const sec = listing.trust?.security.score;
  if (sec != null) return sec;
  const tru = listing.trust?.trust.score;
  if (tru != null) return tru;
  return -1;
}

/** Descending by score; stable slug tie-break so equal scores do not shuffle. */
export function sortByTrustScore(listings: Listing[]): Listing[] {
  return [...listings].sort((a, b) => {
    const diff = listingRankScore(b) - listingRankScore(a);
    if (diff !== 0) return diff;
    return a.slug.localeCompare(b.slug);
  });
}

/**
 * Deterministic width band from score + rank.
 * Higher scores / top ranks → wider tiles so rows read as a mosaic, not a uniform list.
 */
export function mosaicSizeForScore(score: number | null | undefined, rank: number): MosaicSize {
  // Mix widths so rows do not read as identical boxes; score still dominates.
  if (rank === 1 || (score != null && score >= 88)) return 'xl';
  if (rank <= 4 || (score != null && score >= 75)) return 'lg';
  if (rank <= 12 || (score != null && score >= 55)) return 'md';
  return 'sm';
}

export function assignMosaicRanks(listings: Listing[], rankOffset = 0): RankedListing[] {
  const sorted = sortByTrustScore(listings);
  return sorted.map((listing, i) => {
    const rank = rankOffset + i + 1;
    const score = listing.trust?.security.score ?? listing.trust?.trust.score ?? null;
    return { ...listing, rank, mosaicSize: mosaicSizeForScore(score, rank) };
  });
}

export function scoreBand(listing: Listing): PillarScore['band'] {
  const sec = listing.trust?.security;
  if (sec) return sec.band;
  const score = listing.trust?.trust.score ?? null;
  const coverage = listing.trust?.trust.coverage ?? listing.trust?.coverage ?? 0;
  return bandForScore(score, coverage);
}

export function scanStatusLabel(listing: Listing): string {
  const trust = listing.trust;
  if (!trust || trust.label === 'not_checked') return 'Not scanned';
  if (trust.stale) return 'Stale scan';
  if (trust.label === 'insufficient_evidence') return 'Thin evidence';
  return 'Scanned';
}
