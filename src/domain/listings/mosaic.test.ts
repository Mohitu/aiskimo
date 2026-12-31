import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  assignMosaicRanks,
  mosaicSizeForScore,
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

  it('assigns deterministic tile sizes from score and rank', () => {
    expect(mosaicSizeForScore(90, 1)).toBe('xl');
    expect(mosaicSizeForScore(76, 5)).toBe('lg');
    expect(mosaicSizeForScore(60, 20)).toBe('md');
    expect(mosaicSizeForScore(null, 50)).toBe('sm');
    const ranked = assignMosaicRanks([withScore('z', 50), withScore('a', 95), withScore('m', 70)]);
    expect(ranked.map((r) => ({ slug: r.slug, rank: r.rank, size: r.mosaicSize }))).toEqual([
      { slug: 'a', rank: 1, size: 'xl' },
      { slug: 'm', rank: 2, size: 'lg' },
      { slug: 'z', rank: 3, size: 'lg' },
    ]);
    // Same inputs → same sizes
    expect(assignMosaicRanks(ranked).map((r) => r.mosaicSize)).toEqual(
      assignMosaicRanks(ranked).map((r) => r.mosaicSize),
    );
  });
});
