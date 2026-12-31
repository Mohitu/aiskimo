import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import { isAlternativesIndexable, isListingIndexable } from './seoIndexability';
import { listingSitemapEntries } from './sitemap';
import { renderListing } from '@/ssr/pages';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function listing(slug: string, trust?: DualTrustReport): Listing {
  return {
    id: slug,
    slug,
    name: slug,
    description: `Description for ${slug} long enough for catalogue listing gate tests.`,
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

function scored(): DualTrustReport {
  const base = emptyReport('2026-12-30T00:00:00.000Z');
  return {
    ...base,
    label: 'good',
    labelText: 'Good',
    coverage: 80,
    stale: false,
    trust: { ...base.trust, score: 70, coverage: 80 },
    security: { ...base.security, score: 70, coverage: 80 },
  };
}

describe('imported listing index gates', () => {
  it('noindexes unscanned listings and keeps them out of the sitemap', () => {
    const thin = listing('thin');
    const rich = listing('rich', scored());
    expect(isListingIndexable(thin)).toBe(false);
    expect(isListingIndexable(rich)).toBe(true);
    expect(renderListing('https://aiskimo.com', thin, [thin, rich])).toContain('noindex');
    const locs = listingSitemapEntries('https://aiskimo.com', [thin, rich], ['saas']).map(
      (u) => u.loc,
    );
    expect(locs).not.toContain('https://aiskimo.com/l/thin');
    expect(locs).toContain('https://aiskimo.com/l/rich');
    expect(locs).not.toContain('https://aiskimo.com/alternatives/thin');
  });

  it('requires the alternatives subject itself to be scanned', () => {
    const subject = listing('subject');
    const peers = [1, 2, 3, 4].map((i) => listing(`peer-${i}`, scored()));
    expect(isAlternativesIndexable(subject, [subject, ...peers])).toBe(false);
  });

  it('robots references the sitemap index', () => {
    const robots = readFileSync(resolve('public/robots.txt'), 'utf8');
    expect(robots).toMatch(/Sitemap:\s*https:\/\/aiskimo\.com\/sitemap\.xml/);
  });
});
