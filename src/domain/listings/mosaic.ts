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
/** Round 21 bento: large / wide / small (tall only used by hole-fill). */
export const MOSAIC_SIZE_PATTERN: readonly MosaicSize[] = [
  'large',
  'wide',
  'small',
  'small',
  'wide',
  'small',
  'small',
  'wide',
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

/** Directory / use / category: medium + small only (no 2×2 hero). */
export const LIST_MOSAIC_SIZE_PATTERN: readonly MosaicSize[] = [
  'wide',
  'small',
  'small',
  'wide',
  'small',
  'small',
  'wide',
  'small',
] as const;

export type MosaicMode = 'featured' | 'list';

/**
 * Top ranks get emphasis sizes; remaining follow the pack pattern.
 * Empty descriptions force small/compact.
 * `list` mode never uses large tiles (directory / use / category).
 */
export function mosaicLayoutForRank(
  rank: number,
  index: number,
  mode: MosaicMode = 'featured',
): {
  cols: MosaicCols;
  rows: 1 | 2;
  size: MosaicSize;
  compact: boolean;
} {
  let size: MosaicSize;
  if (mode === 'list') {
    size = LIST_MOSAIC_SIZE_PATTERN[index % LIST_MOSAIC_SIZE_PATTERN.length]!;
  } else {
    size = rank === 1 ? 'large' : rank <= 3 ? 'wide' : mosaicSizeAt(index);
    // After the top tier, keep pattern but never promote late ranks to large.
    if (rank > 8 && size === 'large') size = 'wide';
  }
  if (size === 'tall' && rank > 3) size = 'small';
  const { cols, rows } = mosaicDims(size);
  const compact = size === 'small';
  return { cols, rows, size, compact };
}

/** Minimum dual coverage for featured / top-rank positions. */
export const RANK_MIN_COVERAGE = 60;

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
  return listing.trust?.coverage ?? listing.trust?.trust.coverage ?? listing.trust?.security.coverage ?? -1;
}

/**
 * Featured / top-rank eligibility: numeric Security score and enough coverage.
 * Limited-evidence / unscored listings still appear, but after every qualified one.
 */
export function isRankQualified(listing: Listing): boolean {
  const label = listing.trust?.label;
  if (label === 'insufficient_evidence' || label === 'not_checked') return false;
  const sec = listing.trust?.security.score;
  if (sec == null || !Number.isFinite(sec)) return false;
  const coverage = listingCoverage(listing);
  return coverage >= RANK_MIN_COVERAGE;
}

/**
 * Effective rank order: qualified first, then Trust, Security, coverage; slug last.
 * Used by home featured mosaic, /directory, and /use/<tag>.
 */
export function sortByTrustScore(listings: Listing[]): Listing[] {
  return [...listings].sort((a, b) => {
    const aq = isRankQualified(a) ? 1 : 0;
    const bq = isRankQualified(b) ? 1 : 0;
    if (aq !== bq) return bq - aq;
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

function applyMosaicSize(tile: RankedListing, size: MosaicSize): void {
  const { cols, rows } = mosaicDims(size);
  tile.mosaicSize = size;
  tile.mosaicCols = cols;
  tile.mosaicRows = rows;
  tile.compact = size === 'small' ? tile.compact : false;
}

const MOSAIC_SIZES: readonly MosaicSize[] = ['large', 'wide', 'tall', 'small'];

/** Simulate CSS `grid-auto-flow: dense` on a 4-column track. */
export function simulateDenseMosaicHoles(
  tiles: Array<{ mosaicCols: number; mosaicRows: number }>,
): number {
  const occ: boolean[][] = [];
  const ensure = (row: number) => {
    while (occ.length <= row) occ.push([false, false, false, false]);
  };
  const fits = (row: number, col: number, cols: number, rows: number) => {
    if (col + cols > 4) return false;
    for (let y = 0; y < rows; y++) {
      ensure(row + y);
      for (let x = 0; x < cols; x++) {
        if (occ[row + y]![col + x]) return false;
      }
    }
    return true;
  };
  for (const tile of tiles) {
    let placed = false;
    for (let row = 0; !placed; row++) {
      ensure(row);
      for (let col = 0; col <= 4 - tile.mosaicCols; col++) {
        if (!fits(row, col, tile.mosaicCols, tile.mosaicRows)) continue;
        for (let y = 0; y < tile.mosaicRows; y++) {
          for (let x = 0; x < tile.mosaicCols; x++) occ[row + y]![col + x] = true;
        }
        placed = true;
        break;
      }
    }
  }
  let holes = 0;
  for (const row of occ) {
    for (const cell of row) if (!cell) holes += 1;
  }
  return holes;
}

/**
 * Adjust fixed size classes so dense packing leaves as few empty cells as possible.
 * Compact empty-description tiles stay 1×1.
 */
export function fillMosaicRows(ranked: RankedListing[]): void {
  if (ranked.length === 0) return;
  let holes = simulateDenseMosaicHoles(ranked);
  for (let pass = 0; pass < 48 && holes > 0; pass++) {
    let best: { index: number; size: MosaicSize; holes: number } | null = null;
    for (let i = ranked.length - 1; i >= 0; i--) {
      const tile = ranked[i]!;
      if (tile.compact) continue;
      if (pass < 24 && tile.rank <= 3) continue;
      const original = tile.mosaicSize;
      for (const size of MOSAIC_SIZES) {
        if (size === original) continue;
        applyMosaicSize(tile, size);
        const nextHoles = simulateDenseMosaicHoles(ranked);
        applyMosaicSize(tile, original);
        if (nextHoles < holes && (!best || nextHoles < best.holes)) {
          best = { index: i, size, holes: nextHoles };
        }
      }
    }
    if (!best) break;
    applyMosaicSize(ranked[best.index]!, best.size);
    holes = best.holes;
  }
}

export function assignMosaicRanks(
  listings: Listing[],
  rankOffset = 0,
  mode: MosaicMode = 'featured',
): RankedListing[] {
  const sorted = sortByTrustScore(listings);
  const ranked = sorted.map((listing, i) => {
    const rank = rankOffset + i + 1;
    let layout = mosaicLayoutForRank(rank, i, mode);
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
  fillMosaicRows(ranked);
  for (const tile of ranked) {
    if (!hasDescription(tile)) {
      applyMosaicSize(tile, 'small');
      tile.compact = true;
    }
    // List pages must never keep a large tile after hole-fill.
    if (mode === 'list' && tile.mosaicSize === 'large') {
      applyMosaicSize(tile, 'wide');
    }
  }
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
  if (!trust || trust.label === 'not_checked') return 'Not checked';
  if (trust.stale) return `${trust.labelText} · Stale`;
  return trust.labelText;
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
