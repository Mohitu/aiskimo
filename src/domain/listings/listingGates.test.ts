import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  isAlternativesIndexable,
  isListingIndexable,
  isSafetyIndexable,
} from './seoIndexability';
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

function scored(label: DualTrustReport['label'] = 'good', coverage = 80): DualTrustReport {
  const base = emptyReport('2026-12-30T00:00:00.000Z');
  return {
    ...base,
    label,
    labelText:
      label === 'insufficient_evidence'
        ? 'Limited evidence'
        : label === 'good'
          ? 'Good'
          : label,
    coverage,
    stale: false,
    trust: { ...base.trust, score: label === 'insufficient_evidence' ? null : 70, coverage },
    security: {
      ...base.security,
      score: label === 'insufficient_evidence' ? null : 70,
      coverage,
    },
    checks:
      coverage > 0
        ? [
            {
              id: 'transport_security',
              pillar: 'security',
              status: 'pass',
              summary: 'HTTPS ok',
              evidence: {},
              points: 10,
              maxPoints: 10,
              scoringNote: 'pass',
            },
          ]
        : [],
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
    expect(locs).not.toContain('https://aiskimo.com/tools/thin/safety');
    expect(locs).toContain('https://aiskimo.com/tools/rich/safety');
    expect(locs).not.toContain('https://aiskimo.com/alternatives/thin');
  });

  it('indexes Limited evidence tools via safety URL; keeps alts gated on full scans', () => {
    const limited = listing('limited', scored('insufficient_evidence', 35));
    expect(isListingIndexable(limited)).toBe(true);
    expect(isSafetyIndexable(limited)).toBe(false);
    expect(isAlternativesIndexable(limited, [limited])).toBe(false);
    const locs = listingSitemapEntries('https://aiskimo.com', [limited], ['saas']).map(
      (u) => u.loc,
    );
    expect(locs).toContain('https://aiskimo.com/tools/limited/safety');
    expect(locs).not.toContain('https://aiskimo.com/l/limited');
    expect(locs).not.toContain('https://aiskimo.com/alternatives/limited');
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
