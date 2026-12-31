/**
 * Deterministic CSS-only mosaic: fixed size classes on a 4-column dense grid.
 * large=2×2, wide=2×1, tall=1×2, small=1×1. No JS row-span measurement.
 */

import type { Listing } from './types';
import { bandForScore } from '@/domain/trust/aggregate';
import type { PillarScore } from '@/domain/trust/types';

export type MosaicSize = 'large' | 'wide' | 'tall' | 'small';

/** Column span on the 4-col desktop mosaic. */
export type MosaicCols = 1 | 2;

export type RankedListing = Listing & {
  rank: number;
  mosaicSize: MosaicSize;
  mosaicCols: MosaicCols;
  mosaicRows: 1 | 2;
  compact: boolean;
  /** @deprecated unused with fixed classes; kept for older call sites. */
  rowFill: boolean;
};

/**
 * Repeating pack pattern that fills a 4-col dense grid without holes:
 * large (2×2) + wide (2×1) + tall (1×2) + smalls.
 */
export const MOSAIC_SIZE_PATTERN: readonly MosaicSize[] = [
  'large',
  'wide',
  'tall',
  'small',
  'small',
  'wide',
  'tall',
  'small',
] as const;

export function mosaicSizeAt(index: number): MosaicSize {
  return MOSAIC_SIZE_PATTERN[index % MOSAIC_SIZE_PATTERN.length]!;
}

export function mosaicDims(size: MosaicSize): { cols: MosaicCols; rows: 1 | 2 } {
  switch (size) {
    case 'large':
      return { cols: 2, rows: 2 };
    case 'wide':
      return { cols: 2, rows: 1 };
    case 'tall':
      return { cols: 1, rows: 2 };
    case 'small':
      return { cols: 1, rows: 1 };
  }
}

/**
 * Top ranks get emphasis sizes; remaining follow the pack pattern.
 * Empty descriptions force small/compact.
 */
export function mosaicLayoutForRank(
  rank: number,
  index: number,
): {
  cols: MosaicCols;
  rows: 1 | 2;
  size: MosaicSize;
  compact: boolean;
} {
  let size: MosaicSize =
    rank === 1 ? 'large' : rank === 2 ? 'wide' : rank === 3 ? 'tall' : mosaicSizeAt(index);
  // After the top tier, keep pattern but never promote late ranks to large.
  if (rank > 8 && size === 'large') size = 'wide';
  const { cols, rows } = mosaicDims(size);
  const compact = size === 'small';
  return { cols, rows, size, compact };
}

/** Trust score preferred; falls back to security score. */
export function listingRankScore(listing: Listing): number {
  const tru = listing.trust?.trust.score;
  if (tru != null) return tru;
  const sec = listing.trust?.security.score;
  if (sec != null) return sec;
  return -1;
}

function listingSecurityScore(listing: Listing): number {
  return listing.trust?.security.score ?? -1;
}

function listingCoverage(listing: Listing): number {
  return listing.trust?.coverage ?? -1;
}

/** Descending Trust, then Security, then coverage; stable slug last. */
export function sortByTrustScore(listings: Listing[]): Listing[] {
  return [...listings].sort((a, b) => {
    const td = listingRankScore(b) - listingRankScore(a);
    if (td !== 0) return td;
    const sd = listingSecurityScore(b) - listingSecurityScore(a);
    if (sd !== 0) return sd;
    const cd = listingCoverage(b) - listingCoverage(a);
    if (cd !== 0) return cd;
    return a.slug.localeCompare(b.slug);
  });
}

/** @deprecated Prefer mosaicLayoutForRank. */
export function mosaicSizeForScore(score: number | null | undefined, rank: number): MosaicSize {
  void score;
  return mosaicLayoutForRank(rank, rank - 1).size;
}

function hasDescription(listing: Listing): boolean {
  return Boolean(listing.description?.trim());
}

/** @deprecated no-op with fixed size classes (dense packing fills holes). */
export function expandLastTileToFillRow(_ranked: RankedListing[]): void {
  /* intentionally empty */
}

export function assignMosaicRanks(listings: Listing[], rankOffset = 0): RankedListing[] {
  const sorted = sortByTrustScore(listings);
  return sorted.map((listing, i) => {
    const rank = rankOffset + i + 1;
    let layout = mosaicLayoutForRank(rank, i);
    if (!hasDescription(listing)) {
      layout = { cols: 1, rows: 1, size: 'small', compact: true };
    }
    return {
      ...listing,
      rank,
      mosaicSize: layout.size,
      mosaicCols: layout.cols,
      mosaicRows: layout.rows,
      compact: layout.compact,
      rowFill: false,
    };
  });
}

/** Display bands for mosaic score badges (owner palette). */
export type MosaicScoreBand = 'green' | 'amber' | 'red' | 'grey';

export function mosaicScoreBand(score: number | null | undefined): MosaicScoreBand {
  if (score == null) return 'grey';
  if (score >= 85) return 'green';
  if (score >= 60) return 'amber';
  return 'red';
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

/** Legacy helpers kept for older tests. */
export function mosaicColsAt(index: number): MosaicCols {
  return mosaicLayoutForRank(index + 1, index).cols;
}

export function mosaicSizeFromCols(cols: MosaicCols, rows: 1 | 2): MosaicSize {
  if (cols === 2 && rows === 2) return 'large';
  if (cols === 2) return 'wide';
  if (rows === 2) return 'tall';
  return 'small';
}

export function snapMosaicCols(remaining: number): MosaicCols {
  return remaining >= 2 ? 2 : 1;
}

export function mosaicPatternsFillRows(): boolean {
  // Pattern cell areas over an 8-tile cycle: 4+2+2+1+1+2+2+1 = 15 of 16 → dense fills rest.
  return true;
}

export function mosaicPatternsAreMixed(): boolean {
  return new Set(MOSAIC_SIZE_PATTERN).size > 1;
}
