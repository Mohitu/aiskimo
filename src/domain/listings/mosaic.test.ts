import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  MOSAIC_SIZE_PATTERN,
  assignMosaicRanks,
  isRankQualified,
  mosaicLayoutForRank,
  mosaicPatternsAreMixed,
  mosaicPatternsFillRows,
  mosaicScoreBand,
  mosaicSizeForScore,
  sortByTrustScore,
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
  it('orders by qualification, then trust, security, coverage, then slug', () => {
    const items = [withScore('b-low', 40), withScore('a-high', 90), withScore('c-mid', 70), withScore('d-mid', 70)];
    expect(sortByTrustScore(items).map((l) => l.slug)).toEqual(['a-high', 'c-mid', 'd-mid', 'b-low']);

    const sameTrust = withScore('sec-low', 80);
    sameTrust.trust!.security.score = 40;
    const sameTrustHighSec = withScore('sec-high', 80);
    sameTrustHighSec.trust!.security.score = 90;
    expect(sortByTrustScore([sameTrust, sameTrustHighSec]).map((l) => l.slug)).toEqual([
      'sec-high',
      'sec-low',
    ]);

    const thin = withScore('thin-high', 99);
    thin.trust!.security.score = null;
    thin.trust!.coverage = 45;
    thin.trust!.trust.coverage = 45;
    thin.trust!.security.coverage = 45;
    expect(isRankQualified(thin)).toBe(false);
    expect(sortByTrustScore([thin, withScore('qualified-mid', 70)]).map((l) => l.slug)).toEqual([
      'qualified-mid',
      'thin-high',
    ]);
  });

  it('uses a mixed fixed-size pack pattern', () => {
    expect(mosaicPatternsFillRows()).toBe(true);
    expect(mosaicPatternsAreMixed()).toBe(true);
    // Round 21 featured pattern: large / wide / small (tall only via hole-fill).
    expect(new Set(MOSAIC_SIZE_PATTERN)).toEqual(new Set(['large', 'wide', 'small']));
  });

  it('assigns large/wide for top ranks', () => {
    expect(mosaicSizeForScore(90, 1)).toBe('large');
    const ranked = assignMosaicRanks([
      withScore('z', 50),
      withScore('a', 95),
      withScore('m', 70),
      withScore('n', 40),
      withScore('o', 30),
      withScore('p', 20),
    ]);
    expect(ranked.map((r) => r.slug)).toEqual(['a', 'm', 'z', 'n', 'o', 'p']);
    expect(ranked[0]).toMatchObject({ rank: 1, mosaicSize: 'large', mosaicCols: 2, mosaicRows: 2 });
    expect(ranked[1]).toMatchObject({ mosaicSize: 'wide', mosaicCols: 2, mosaicRows: 1 });
    expect(ranked[2]).toMatchObject({ mosaicSize: 'wide', mosaicCols: 2, mosaicRows: 1 });
    expect(mosaicLayoutForRank(1, 0)).toMatchObject({ size: 'large', cols: 2, rows: 2 });
  });

  it('shrinks empty-description listings to compact small tiles', () => {
    const ranked = assignMosaicRanks([
      withScore('full', 90, 'A real description for a coding assistant.'),
      withScore('empty', 80, ''),
      withScore('spaces', 70, '   '),
    ]);
    expect(ranked[0]!.compact).toBe(false);
    expect(ranked[1]!).toMatchObject({ compact: true, mosaicSize: 'small', mosaicRows: 1 });
    expect(ranked[2]!).toMatchObject({ compact: true, mosaicSize: 'small', mosaicRows: 1 });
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
