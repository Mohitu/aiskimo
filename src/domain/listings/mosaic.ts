/**
 * Dense 12-column mosaic tile sizing for directory-style listing grids.
 * Spans follow a deterministic repeating row pattern (always fills 12 cols)
 * with taller hero tiles for the top ranks.
 */

import type { Listing } from './types';
import { bandForScore } from '@/domain/trust/aggregate';
import type { PillarScore } from '@/domain/trust/types';

/** Column span on the 12-col desktop mosaic (2–12; last-tile fill may use any). */
export type MosaicCols = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type MosaicSize = 'hero' | 'wide' | 'mid' | 'compact';

export type RankedListing = Listing & {
  rank: number;
  mosaicSize: MosaicSize;
  mosaicCols: MosaicCols;
  mosaicRows: 1 | 2;
  compact: boolean;
  /** Last tile expanded to finish its row. */
  rowFill: boolean;
};

/**
 * Repeating row patterns that always sum to 12.
 * Mixed deliberately so consecutive rows never look identical
 * and no row is a strip of equal tile sizes.
 */
export const MOSAIC_ROW_PATTERNS: readonly (readonly MosaicCols[])[] = [
  [6, 4, 2],
  [4, 2, 6],
  [3, 2, 4, 3],
  [2, 6, 4],
  [5, 3, 4],
  [2, 4, 6],
  [3, 6, 3],
  [4, 6, 2],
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
  if (rows === 2 || cols >= 6) return 'hero';
  if (cols >= 4) return 'wide';
  if (cols === 3) return 'mid';
  return 'compact';
}

/** Snap a remaining-column count onto a 2–12 mosaic span (exact when possible). */
export function snapMosaicCols(remaining: number): MosaicCols {
  const n = Math.max(2, Math.min(12, Math.floor(remaining)));
  return n as MosaicCols;
}

/**
 * Top ranks get taller tiles only when wide enough for rich chrome (cols ≥ 4).
 * Narrow top-tier spans stay rows=1 so dense packing can fill gaps beside heroes.
 */
export function mosaicLayoutForRank(rank: number, index: number): {
  cols: MosaicCols;
  rows: 1 | 2;
  size: MosaicSize;
  compact: boolean;
} {
  // Column spans come only from the pattern so every row still sums to 12.
  // Top-tier emphasis is row-span (taller tiles), not rewriting widths.
  const cols = mosaicColsAt(index);
  const rows: 1 | 2 = rank <= 3 && cols >= 4 ? 2 : 1;
  const size = mosaicSizeFromCols(cols, rows);
  // Top-tier tiles keep their body copy even on a 2-col span; only lower
  // ranks use the compact (no-description) chrome for small tracks.
  const compact = (cols === 2 && rank > 3) || (cols === 3 && rank > 12);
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

/** @deprecated Prefer mosaicLayoutForRank; kept for older call sites/tests. */
export function mosaicSizeForScore(score: number | null | undefined, rank: number): MosaicSize {
  void score;
  const layout = mosaicLayoutForRank(rank, rank - 1);
  return layout.size;
}

function hasDescription(listing: Listing): boolean {
  return Boolean(listing.description?.trim());
}

/**
 * Expand the final tile so it consumes the remainder of its row.
 * Prevents a lone short tile sitting on the left of an empty track.
 */
export function expandLastTileToFillRow(ranked: RankedListing[]): void {
  if (ranked.length === 0) return;
  let used = 0;
  for (let i = 0; i < ranked.length; i++) {
    const tile = ranked[i]!;
    if (used + tile.mosaicCols > 12) used = 0;
    if (i === ranked.length - 1) {
      const remaining = 12 - used;
      const next = snapMosaicCols(remaining);
      if (next !== tile.mosaicCols) {
        tile.mosaicCols = next;
        tile.rowFill = true;
        if (!tile.compact) {
          tile.mosaicSize = mosaicSizeFromCols(next, tile.mosaicRows);
        }
        if (next <= 2) tile.compact = true;
      } else if (used === 0 && next >= 6) {
        // Alone on the final row already spanning a wide tile — still mark fill.
        tile.rowFill = next === 12;
      }
      return;
    }
    used += tile.mosaicCols;
    if (used >= 12) used = 0;
  }
}

export function assignMosaicRanks(listings: Listing[], rankOffset = 0): RankedListing[] {
  const sorted = sortByTrustScore(listings);
  const ranked: RankedListing[] = sorted.map((listing, i) => {
    const rank = rankOffset + i + 1;
    let layout = mosaicLayoutForRank(rank, i);
    // Empty descriptions shrink to compact tiles so they don't leave blank body space.
    if (!hasDescription(listing)) {
      const cols: MosaicCols = layout.cols >= 4 ? 3 : 2;
      layout = {
        cols,
        rows: 1,
        size: 'compact',
        compact: true,
      };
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
  expandLastTileToFillRow(ranked);
  return ranked;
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

/** True when a pattern row uses more than one distinct span (no uniform strips). */
export function mosaicPatternsAreMixed(): boolean {
  return MOSAIC_ROW_PATTERNS.every((row) => new Set(row).size > 1);
}
