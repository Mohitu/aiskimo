/**
 * Dense 12-column mosaic tile sizing for directory-style listing grids.
 * Spans follow a deterministic repeating row pattern (always fills 12 cols)
 * with taller hero tiles for the top ranks.
 */

import type { Listing } from './types';
import { bandForScore } from '@/domain/trust/aggregate';
import type { PillarScore } from '@/domain/trust/types';

/** Column span on the 12-col desktop mosaic. */
export type MosaicCols = 2 | 3 | 4 | 6;

export type MosaicSize = 'hero' | 'wide' | 'mid' | 'compact';

export type RankedListing = Listing & {
  rank: number;
  mosaicSize: MosaicSize;
  mosaicCols: MosaicCols;
  mosaicRows: 1 | 2;
  compact: boolean;
};

/**
 * Repeating row patterns that always sum to 12.
 * Mixed deliberately so consecutive rows never look identical.
 */
export const MOSAIC_ROW_PATTERNS: readonly (readonly MosaicCols[])[] = [
  [6, 3, 3],
  [4, 4, 4],
  [3, 2, 4, 3],
  [6, 4, 2],
  [4, 3, 3, 2],
  [3, 3, 3, 3],
  [2, 4, 3, 3],
  [4, 2, 6],
] as const;

/** Flattened infinite cycle of column spans from {@link MOSAIC_ROW_PATTERNS}. */
export function mosaicSpanCycle(): MosaicCols[] {
  return MOSAIC_ROW_PATTERNS.flat() as MosaicCols[];
}

/** Deterministic column span for 0-based index in the ranked list. */
export function mosaicColsAt(index: number): MosaicCols {
  const cycle = mosaicSpanCycle();
  return cycle[index % cycle.length]!;
}

export function mosaicSizeFromCols(cols: MosaicCols, rows: 1 | 2): MosaicSize {
  if (rows === 2 || cols === 6) return 'hero';
  if (cols === 4) return 'wide';
  if (cols === 3) return 'mid';
  return 'compact';
}

/**
 * Top 3 get taller tiles (row span 2). Column span still comes from the
 * pattern so rows pack without gaps under `grid-auto-flow: dense`.
 */
export function mosaicLayoutForRank(rank: number, index: number): {
  cols: MosaicCols;
  rows: 1 | 2;
  size: MosaicSize;
  compact: boolean;
} {
  let cols = mosaicColsAt(index);
  // Prefer wide/hero spans for the top tier when the cycle would make them tiny.
  if (rank <= 3 && cols <= 2) cols = rank === 1 ? 6 : 4;
  if (rank === 1 && cols < 4) cols = 6;
  const rows: 1 | 2 = rank <= 3 ? 2 : 1;
  const size = mosaicSizeFromCols(cols, rows);
  const compact = cols === 2 || (cols === 3 && rank > 12);
  return { cols, rows, size, compact };
}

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

/** @deprecated Prefer mosaicLayoutForRank; kept for older call sites/tests. */
export function mosaicSizeForScore(score: number | null | undefined, rank: number): MosaicSize {
  void score;
  const layout = mosaicLayoutForRank(rank, rank - 1);
  return layout.size;
}

export function assignMosaicRanks(listings: Listing[], rankOffset = 0): RankedListing[] {
  const sorted = sortByTrustScore(listings);
  return sorted.map((listing, i) => {
    const rank = rankOffset + i + 1;
    const layout = mosaicLayoutForRank(rank, i);
    return {
      ...listing,
      rank,
      mosaicSize: layout.size,
      mosaicCols: layout.cols,
      mosaicRows: layout.rows,
      compact: layout.compact,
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

/** Verify each pattern row sums to 12 (used by tests). */
export function mosaicPatternsFillRows(): boolean {
  return MOSAIC_ROW_PATTERNS.every((row) => row.reduce((a, b) => a + b, 0) === 12);
}
