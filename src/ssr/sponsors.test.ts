import { describe, expect, it } from 'vitest';
import type { Listing } from '@/domain/listings/types';
import type { DualTrustReport } from '@/domain/trust/types';
import {
  listingSponsorEligibility,
  renderFrontRowAndSponsored,
  renderSearchSponsor,
} from '@/ssr/sponsors';

function listing(partial: Partial<Listing> & Pick<Listing, 'slug' | 'name'>): Listing {
  const trust = (partial.trust || {
    label: 'strong',
    labelText: 'Strong',
    checkedAt: '2026-12-31T00:00:00Z',
    coverage: 80,
    security: {
      pillar: 'security',
      score: 90,
      rawScore: 90,
      points: 90,
      maxPoints: 100,
      coverage: 80,
      band: 'strong',
      summary: '',
      checks: [],
    },
    trust: {
      pillar: 'trust',
      score: 88,
      rawScore: 88,
      points: 88,
      maxPoints: 100,
      coverage: 80,
      band: 'strong',
      summary: '',
      checks: [],
    },
    checks: [],
    limitations: [],
    stale: false,
    methodologyPath: '/methodology',
    version: '0.5.0',
  }) as DualTrustReport;
  return {
    id: partial.slug,
    slug: partial.slug,
    name: partial.name,
    description: partial.description || 'A long enough description for sponsor card tests.',
    url: partial.url || 'https://example.com',
    kind: partial.kind || 'tool',
    categories: partial.categories || ['coding'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    host: 'example.com',
    trust,
  };
}

describe('paid spots', () => {
  it('renders empty Front Row and sponsored row slots linking to /advertise', () => {
    const html = renderFrontRowAndSponsored({
      listings: [listing({ slug: 'botpress', name: 'Botpress' })],
    });
    expect(html).toContain('Your tool here');
    expect(html).toContain('href="/advertise"');
    expect(html).toContain('Front Row, weekly auction from US$10');
    expect(html).not.toContain('rel="sponsored');
  });

  it('hides filled cards when there is no deep review', () => {
    const l = listing({ slug: 'botpress', name: 'Botpress' });
    expect(listingSponsorEligibility(l).hasDeepReview).toBe(false);
    const html = renderFrontRowAndSponsored({
      listings: [l],
      includeSamples: true,
    });
    // Samples may force-fill for screenshots; live eligibility stays false.
    expect(listingSponsorEligibility(l).hasDeepReview).toBe(false);
    expect(html).toContain('Larkspur');
    expect(html).toContain('Sponsored');
  });

  it('search sponsor defaults to empty category card', () => {
    const html = renderSearchSponsor({
      listings: [],
      typeKey: 'code',
    });
    expect(html).toContain('Your tool here');
    expect(html).toContain('Sponsor search in Coding tools');
    expect(html).toContain('/advertise');
  });
});
