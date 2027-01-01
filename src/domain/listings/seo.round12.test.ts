import { describe, expect, it } from 'vitest';
import { emptyReport, buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  hasIndexableScan,
  indexableAlternativesSlugs,
  isAlternativesIndexable,
  isListingIndexable,
  isSafetyIndexable,
} from './seoIndexability';
import { listingSitemapEntries } from './sitemap';
import { isWorkerStaticAssetPath } from './workerStaticPaths';
import { renderSafetyPage, renderSearch, paginationWindow } from '@/ssr/pages';

function checkedListing(i: number, category = 'saas'): Listing {
  const checks: CheckResult[] = [
    {
      id: 'transport_security',
      pillar: 'security',
      status: 'pass',
      summary: `ok ${i}`,
      evidence: { reachable: true },
      ...(() => {
        const p = pointsForStatus('pass', 10);
        return { points: p.points, maxPoints: 10, scoringNote: p.scoringNote };
      })(),
    },
  ];
  return {
    id: `lst_${i}`,
    slug: `tool-${i}`,
    name: `Tool ${i}`,
    description: `Published listing number ${i} for SEO round 12 acceptance tests.`,
    url: `https://example.com/t/${i}`,
    kind: 'tool',
    categories: [category],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'example.com',
    trust: buildDualReport(checks, '2026-06-01T00:00:00.000Z'),
  };
}

function insufficientAt(coverage: number, i: number, withKnown = false): Listing {
  const base = checkedListing(i);
  const trust = emptyReport('2026-06-01T00:00:00.000Z');
  const known: CheckResult[] = withKnown
    ? [
        {
          id: 'transport_security',
          pillar: 'security',
          status: 'pass',
          summary: `HTTPS reachable for insuff ${i}`,
          evidence: { reachable: true },
          points: 10,
          maxPoints: 10,
          scoringNote: 'pass',
        },
      ]
    : [];
  return {
    ...base,
    id: `lst_ie_${i}`,
    slug: `insuff-${i}`,
    name: `Insuff ${i}`,
    trust: {
      ...trust,
      label: 'insufficient_evidence',
      labelText: 'Insufficient evidence',
      coverage,
      stale: false,
      checks: known,
      security: {
        ...trust.security,
        coverage,
        score: null,
        band: 'unscored',
        checks: known.filter((c) => c.pillar === 'security'),
      },
      trust: { ...trust.trust, coverage, score: null, band: 'unscored' },
    },
  };
}

describe('SEO round 12 launch fixes', () => {
  it('1: insufficient_evidence stays unscanned for safety + alternatives; /l may index', () => {
    const mid = insufficientAt(30, 1, true);
    const low = insufficientAt(0, 2, false);
    const peers = [3, 4, 5].map((i) => checkedListing(i));
    const pool = [mid, low, ...peers];

    expect(hasIndexableScan(mid)).toBe(false);
    expect(hasIndexableScan(low)).toBe(false);
    expect(isSafetyIndexable(mid)).toBe(false);
    expect(isSafetyIndexable(low)).toBe(false);
    expect(isAlternativesIndexable(mid, pool)).toBe(false);
    expect(isListingIndexable(mid)).toBe(true);
    expect(isListingIndexable(low)).toBe(false);

    const safety = renderSafetyPage('https://aiskimo.com', mid, pool);
    expect(safety).not.toContain('name="robots" content="noindex');
    expect(safety).toContain('class="lh"');
    expect(safety).toContain('How scoring works');
    expect(safety).not.toContain('Full listing');

    const locs = listingSitemapEntries('https://aiskimo.com', pool, ['saas']).map((e) => e.loc);
    expect(locs).toContain('https://aiskimo.com/tools/insuff-1/safety');
    expect(locs).not.toContain('https://aiskimo.com/tools/insuff-2/safety');
    expect(locs).not.toContain('https://aiskimo.com/l/insuff-1');
    expect(locs).not.toContain('https://aiskimo.com/alternatives/insuff-1');

    // Peers that are only insufficient_evidence do not satisfy the 3-scanned rule.
    const subject = checkedListing(10);
    const weakPeers = [11, 12, 13].map((i) => insufficientAt(40, i, true));
    expect(isAlternativesIndexable(subject, [subject, ...weakPeers])).toBe(false);
    expect(indexableAlternativesSlugs([subject, ...weakPeers]).has(subject.slug)).toBe(false);
  });

  it('2: llms*.txt are not treated as static assets', () => {
    expect(isWorkerStaticAssetPath('/llms.txt')).toBe(false);
    expect(isWorkerStaticAssetPath('/llms-full.txt')).toBe(false);
    expect(isWorkerStaticAssetPath('/llms-full-2.txt')).toBe(false);
    expect(isWorkerStaticAssetPath('/robots.txt')).toBe(true);
    expect(isWorkerStaticAssetPath('/assets/app.js')).toBe(true);
    expect(isWorkerStaticAssetPath('/badge/botpress.svg')).toBe(false);
    expect(isWorkerStaticAssetPath('/d383958e13dbd51fab752a91598785c7.txt')).toBe(false);
  });

  it('3: /search?q= is noindex,follow and omitted from the sitemap', () => {
    const html = renderSearch('https://aiskimo.com', [checkedListing(1)], { query: 'gaming' });
    expect(html).toContain('name="robots" content="noindex,follow"');
    const locs = listingSitemapEntries('https://aiskimo.com', [checkedListing(1)], ['saas']).map(
      (e) => e.loc,
    );
    expect(locs.every((loc) => !loc.includes('/search'))).toBe(true);
  });

  it('pagination window keeps deepest pages within a short hop chain', () => {
    expect(paginationWindow(1, 12)).toEqual([1, 2, 3, 'gap', 12]);
    expect(paginationWindow(6, 12)).toEqual([1, 'gap', 4, 5, 6, 7, 8, 'gap', 12]);
    expect(paginationWindow(12, 12)).toEqual([1, 'gap', 10, 11, 12]);
  });
});
