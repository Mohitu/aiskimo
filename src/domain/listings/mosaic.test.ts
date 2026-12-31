import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  MOSAIC_ROW_PATTERNS,
  assignMosaicRanks,
  expandLastTileToFillRow,
  mosaicColsAt,
  mosaicLayoutForRank,
  mosaicPatternsAreMixed,
  mosaicPatternsFillRows,
  mosaicScoreBand,
  mosaicSizeForScore,
  mosaicSpanCycle,
  snapMosaicCols,
  sortByTrustScore,
  type RankedListing,
} from './mosaic';

function withScore(slug: string, score: number | null, description = 'desc'): Listing {
  const trust =
    score == null
      ? ({ ...emptyReport(), label: 'not_checked', labelText: 'Not checked' } as DualTrustReport)
      : ({
          ...emptyReport('2026-06-01T00:00:00.000Z'),
          label: 'good',
          labelText: 'Good',
          coverage: 90,
          security: {
            pillar: 'security',
            score,
            coverage: 90,
            band: score >= 80 ? 'strong' : score >= 65 ? 'moderate' : 'weak',
            points: score,
            maxPoints: 100,
            summary: 'ok',
          },
          trust: {
            pillar: 'trust',
            score: score - 5,
            coverage: 90,
            band: 'moderate',
            points: score - 5,
            maxPoints: 100,
            summary: 'ok',
          },
        } as DualTrustReport);
  return {
    id: slug,
    slug,
    name: slug,
    description,
    url: `https://${slug}.example`,
    kind: 'tool',
    categories: ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${slug}.example`,
    trust,
  };
}

describe('mosaic', () => {
  it('orders by trust, then security, then coverage, then slug', () => {
    const items = [withScore('b-low', 40), withScore('a-high', 90), withScore('c-mid', 70), withScore('d-mid', 70)];
    expect(sortByTrustScore(items).map((l) => l.slug)).toEqual(['a-high', 'c-mid', 'd-mid', 'b-low']);

    const sameTrust = withScore('sec-low', 80);
    sameTrust.trust!.security.score = 40;
    const sameTrustHighSec = withScore('sec-high', 80);
    sameTrustHighSec.trust!.security.score = 90;
    // Trust pillar is score-5 → 75 for both; Security breaks the tie.
    expect(sortByTrustScore([sameTrust, sameTrustHighSec]).map((l) => l.slug)).toEqual([
      'sec-high',
      'sec-low',
    ]);
  });

  it('tile span pattern fills every row to 12 columns with mixed shapes', () => {
    expect(mosaicPatternsFillRows()).toBe(true);
    expect(mosaicPatternsAreMixed()).toBe(true);
    for (const row of MOSAIC_ROW_PATTERNS) {
      expect(row.reduce((a, b) => a + b, 0)).toBe(12);
      expect(new Set(row).size).toBeGreaterThan(1);
    }
    expect(MOSAIC_ROW_PATTERNS[0]).toEqual([6, 4, 2]);
    expect(MOSAIC_ROW_PATTERNS[1]).toEqual([4, 2, 6]);
    const cycle = mosaicSpanCycle();
    expect(cycle.length).toBeGreaterThan(12);
    expect(cycle.slice(0, 9)).toEqual([6, 4, 2, 4, 2, 6, 3, 2, 4]);
    expect(mosaicColsAt(0)).toBe(6);
    expect(mosaicColsAt(cycle.length)).toBe(cycle[0]);
  });

  it('assigns deterministic spans and taller top-3 tiles', () => {
    expect(mosaicSizeForScore(90, 1)).toBe('hero');
    const ranked = assignMosaicRanks([
      withScore('z', 50),
      withScore('a', 95),
      withScore('m', 70),
      withScore('n', 40),
      withScore('o', 30),
      withScore('p', 20),
    ]);
    expect(ranked.map((r) => r.slug)).toEqual(['a', 'm', 'z', 'n', 'o', 'p']);
    expect(ranked[0]).toMatchObject({ rank: 1, mosaicCols: 6, mosaicRows: 2 });
    expect(ranked[1].mosaicRows).toBe(2); // cols-4 → tall rich
    expect(ranked[2].mosaicRows).toBe(1); // cols-2 stays short so dense can fill gaps
    expect(ranked[3].mosaicRows).toBe(1);
    // First pattern row stays mixed widths (6/4/2), not a strip of equals.
    expect(new Set(ranked.slice(0, 3).map((r) => r.mosaicCols)).size).toBe(3);
    expect(assignMosaicRanks(ranked).map((r) => `${r.mosaicCols}x${r.mosaicRows}`)).toEqual(
      assignMosaicRanks(ranked).map((r) => `${r.mosaicCols}x${r.mosaicRows}`),
    );
    const layout0 = mosaicLayoutForRank(1, 0);
    expect(layout0.cols).toBe(6);
    expect(layout0.rows).toBe(2);
  });

  it('shrinks empty-description listings to compact tiles', () => {
    const ranked = assignMosaicRanks([
      withScore('full', 90, 'A real description for a coding assistant.'),
      withScore('empty', 80, ''),
      withScore('spaces', 70, '   '),
    ]);
    expect(ranked[0]!.compact).toBe(false);
    expect(ranked[1]!).toMatchObject({ compact: true, mosaicSize: 'compact', mosaicRows: 1 });
    expect(ranked[2]!).toMatchObject({ compact: true, mosaicSize: 'compact', mosaicRows: 1 });
  });

  it('expands the last tile so it fills the remainder of its row', () => {
    expect(snapMosaicCols(12)).toBe(12);
    expect(snapMosaicCols(5)).toBe(5);
    const ranked = assignMosaicRanks([
      withScore('a', 95),
      withScore('b', 90),
      withScore('c', 85),
      withScore('d', 40),
    ]);
    // Walk columns: last tile should land such that used + cols == 12 on its row.
    let used = 0;
    for (let i = 0; i < ranked.length; i++) {
      const cols = ranked[i]!.mosaicCols;
      if (used + cols > 12) used = 0;
      used += cols;
      if (i === ranked.length - 1) {
        expect(used).toBe(12);
        expect(ranked[i]!.rowFill || cols === 12 || used === 12).toBe(true);
      }
      if (used >= 12) used = 0;
    }

    const manual: RankedListing[] = [
      {
        ...withScore('x', 50),
        rank: 1,
        mosaicSize: 'mid',
        mosaicCols: 3,
        mosaicRows: 1,
        compact: false,
        rowFill: false,
      },
    ];
    expandLastTileToFillRow(manual);
    expect(manual[0]!.mosaicCols).toBe(12);
    expect(manual[0]!.rowFill).toBe(true);
  });

  it('maps score badges to green / amber / red / grey bands', () => {
    expect(mosaicScoreBand(85)).toBe('green');
    expect(mosaicScoreBand(100)).toBe('green');
    expect(mosaicScoreBand(84)).toBe('amber');
    expect(mosaicScoreBand(60)).toBe('amber');
    expect(mosaicScoreBand(59)).toBe('red');
    expect(mosaicScoreBand(0)).toBe('red');
    expect(mosaicScoreBand(null)).toBe('grey');
    expect(mosaicScoreBand(undefined)).toBe('grey');
  });
});
