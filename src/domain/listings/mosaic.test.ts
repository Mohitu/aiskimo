import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  MOSAIC_ROW_PATTERNS,
  assignMosaicRanks,
  mosaicColsAt,
  mosaicLayoutForRank,
  mosaicPatternsFillRows,
  mosaicScoreBand,
  mosaicSizeForScore,
  mosaicSpanCycle,
  sortByTrustScore,
} from './mosaic';

function withScore(slug: string, score: number | null): Listing {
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
    description: 'desc',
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
  it('orders by trust/security score descending with stable slug ties', () => {
    const items = [withScore('b-low', 40), withScore('a-high', 90), withScore('c-mid', 70), withScore('d-mid', 70)];
    expect(sortByTrustScore(items).map((l) => l.slug)).toEqual(['a-high', 'c-mid', 'd-mid', 'b-low']);
  });

  it('tile span pattern fills every row to 12 columns with mixed shapes', () => {
    expect(mosaicPatternsFillRows()).toBe(true);
    for (const row of MOSAIC_ROW_PATTERNS) {
      expect(row.reduce((a, b) => a + b, 0)).toBe(12);
    }
    expect(MOSAIC_ROW_PATTERNS[0]).toEqual([6, 3, 3]);
    expect(MOSAIC_ROW_PATTERNS[1]).toEqual([4, 4, 4]);
    expect(MOSAIC_ROW_PATTERNS[2]).toEqual([3, 2, 4, 3]);
    const cycle = mosaicSpanCycle();
    expect(cycle.length).toBeGreaterThan(12);
    // First 10 spans match the flattened patterns (deterministic).
    expect(cycle.slice(0, 10)).toEqual([6, 3, 3, 4, 4, 4, 3, 2, 4, 3]);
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
    expect(ranked[1].mosaicRows).toBe(2);
    expect(ranked[2].mosaicRows).toBe(2);
    expect(ranked[3].mosaicRows).toBe(1);
    // Same inputs → same spans
    expect(assignMosaicRanks(ranked).map((r) => `${r.mosaicCols}x${r.mosaicRows}`)).toEqual(
      assignMosaicRanks(ranked).map((r) => `${r.mosaicCols}x${r.mosaicRows}`),
    );
    const layout0 = mosaicLayoutForRank(1, 0);
    expect(layout0.cols).toBe(6);
    expect(layout0.rows).toBe(2);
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
