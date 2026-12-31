import { describe, expect, it } from 'vitest';
import { emptyReport, buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  ALTERNATIVES_DISPLAY_LIMIT,
  displayedAlternatives,
  hasIndexableScan,
  indexableAlternativesSlugs,
  isAlternativesIndexable,
  isSafetyIndexable,
} from './seoIndexability';
import { listingSitemapEntries } from './sitemap';
import { renderAlternatives, renderPrivacy, renderSafetyPage } from '@/ssr/pages';
import { clipTitle } from '@/ssr/title';
import { robotsNoindexForHost } from '@/ssr/requestHost';

function checkedListing(i: number, category = 'saas'): Listing {
  const checks: CheckResult[] = [
    {
      id: 'transport_security',
      pillar: 'security',
      status: 'pass',
      summary: `Transport ok for tool ${i}`,
      evidence: { reachable: true },
      ...(() => {
        const p = pointsForStatus('pass', 10);
        return { points: p.points, maxPoints: 10, scoringNote: p.scoringNote };
      })(),
    },
    {
      id: 'privacy_policy',
      pillar: 'trust',
      status: 'pass',
      summary: `Privacy page found for tool ${i}`,
      evidence: { url: 'https://example.com/privacy' },
      ...(() => {
        const p = pointsForStatus('pass', 15);
        return { points: p.points, maxPoints: 15, scoringNote: p.scoringNote };
      })(),
    },
  ];
  return {
    id: `lst_${i}`,
    slug: `tool-${i}`,
    name: `Tool ${i}`,
    description: `Published listing number ${i} used for SEO round-8 acceptance tests on AIskimo.`,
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

function zeroCoverageInsufficient(i: number): Listing {
  const base = checkedListing(i);
  return {
    ...base,
    id: `lst_z_${i}`,
    slug: `zero-cov-${i}`,
    name: `Zero Coverage ${i}`,
    trust: {
      ...emptyReport('2026-06-01T00:00:00.000Z'),
      label: 'insufficient_evidence',
      labelText: 'Insufficient evidence',
      coverage: 0,
      stale: false,
    },
  };
}

describe('SEO round 8 alternatives indexability', () => {
  it('indexable alternatives set equals the sitemap alternatives set', () => {
    const pool = Array.from({ length: 12 }, (_, i) => checkedListing(i + 1));
    const lonely = checkedListing(99);
    lonely.categories = ['devtools'];
    lonely.kind = 'mcp_server';
    const published = [...pool, lonely, zeroCoverageInsufficient(50)];

    const indexable = indexableAlternativesSlugs(published);
    const sitemapAlts = new Set(
      listingSitemapEntries('https://aiskimo.com', published, ['saas', 'devtools'])
        .map((e) => e.loc)
        .filter((loc) => loc.includes('/alternatives/'))
        .map((loc) => decodeURIComponent(loc.split('/alternatives/')[1]!)),
    );

    expect([...indexable].sort()).toEqual([...sitemapAlts].sort());
    expect(indexable.has(lonely.slug)).toBe(false);
    expect(indexable.has('zero-cov-50')).toBe(false);

    for (const slug of indexable) {
      const listing = published.find((l) => l.slug === slug)!;
      const displayed = displayedAlternatives(listing, published);
      expect(displayed.length).toBeLessThanOrEqual(ALTERNATIVES_DISPLAY_LIMIT);
      expect(displayed.filter(hasIndexableScan).length).toBeGreaterThanOrEqual(3);
      expect(isAlternativesIndexable(listing, published)).toBe(true);
    }
  });

  it('noindexes safety and alternatives for Insufficient evidence at any coverage', () => {
    const thin = zeroCoverageInsufficient(1);
    const mid: Listing = {
      ...thin,
      id: 'lst_mid',
      slug: 'mid-cov',
      name: 'Mid Coverage',
      trust: { ...thin.trust!, coverage: 35, label: 'insufficient_evidence', labelText: 'Insufficient evidence' },
    };
    const peers = [2, 3, 4, 5].map((i) => checkedListing(i));
    const pool = [thin, mid, ...peers];

    expect(isSafetyIndexable(thin)).toBe(false);
    expect(isSafetyIndexable(mid)).toBe(false);
    expect(isAlternativesIndexable(thin, pool)).toBe(false);
    expect(isAlternativesIndexable(mid, pool)).toBe(false);

    const safety = renderSafetyPage('https://aiskimo.com', thin, pool);
    const safetyMid = renderSafetyPage('https://aiskimo.com', mid, pool);
    const alts = renderAlternatives('https://aiskimo.com', thin, pool);
    expect(safety).toContain('name="robots" content="noindex,follow"');
    expect(safetyMid).toContain('name="robots" content="noindex,follow"');
    expect(alts).toContain('name="robots" content="noindex,follow"');

    const locs = listingSitemapEntries('https://aiskimo.com', pool, ['saas']).map((e) => e.loc);
    expect(locs).not.toContain(`https://aiskimo.com/tools/${thin.slug}/safety`);
    expect(locs).not.toContain(`https://aiskimo.com/tools/${mid.slug}/safety`);
    expect(locs).not.toContain(`https://aiskimo.com/alternatives/${thin.slug}`);
    expect(locs).not.toContain(`https://aiskimo.com/alternatives/${mid.slug}`);
  });

  it('HTML/md/json alternatives share the displayed candidate set helper', () => {
    const subject = checkedListing(1);
    const pool = Array.from({ length: 40 }, (_, i) => checkedListing(i + 1));
    const shown = displayedAlternatives(subject, pool);
    expect(shown).toHaveLength(ALTERNATIVES_DISPLAY_LIMIT);
    const html = renderAlternatives('https://aiskimo.com', subject, pool);
    for (const alt of shown.slice(0, 5)) {
      expect(html).toContain(`/tools/${alt.slug}/safety`);
    }
  });
});

describe('SEO round 8 host and titles', () => {
  it('workers.dev noindex decision is per-request hostname', () => {
    expect(robotsNoindexForHost('aiskimo.com')).toBe(false);
    expect(robotsNoindexForHost('preview.aiskimo.workers.dev')).toBe(true);
    expect(robotsNoindexForHost('other.workers.dev')).toBe(true);
    // Switching hosts must not inherit a sticky module flag — pure function of the arg.
    expect(robotsNoindexForHost('aiskimo.com')).toBe(false);
  });

  it('clips titles to 60 characters or fewer', () => {
    const long = 'Alternatives to Super Long Product Name Compared On Security | AIskimo';
    const clipped = clipTitle(long, 60);
    expect(clipped.length).toBeLessThanOrEqual(60);
    expect(clipped.endsWith('…')).toBe(true);

    const listing = {
      ...checkedListing(1),
      name: 'Extremely Verbose Enterprise AI Orchestration Platform Suite',
    };
    const html = renderAlternatives('https://aiskimo.com', listing, [
      listing,
      checkedListing(2),
      checkedListing(3),
      checkedListing(4),
    ]);
    const m = html.match(/<title>([^<]*)<\/title>/);
    expect(m?.[1]?.length ?? 999).toBeLessThanOrEqual(60);
  });

  it('privacy page includes BreadcrumbList JSON-LD', () => {
    const html = renderPrivacy('https://aiskimo.com');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).toContain('"name":"Privacy"');
    expect(html).toContain('https://aiskimo.com/privacy');
  });

  it('lastmod prefers scan times and ignores createdAt/updatedAt for unscanned', () => {
    const peers = [2, 3, 4].map((i) => checkedListing(i));
    const onlyCreated: Listing = {
      ...checkedListing(1),
      createdAt: '2025-01-01T00:00:00Z',
      // Unscanned: no lastmod from createdAt/updatedAt.
      updatedAt: '2025-06-01T00:00:00Z',
      trust: undefined,
    };
    const entries = listingSitemapEntries('https://aiskimo.com', [onlyCreated, ...peers], ['saas']);
    expect(entries.find((e) => e.loc.endsWith('/tools/tool-1/safety'))?.lastmod).toBeUndefined();

    const withScan = checkedListing(10);
    withScan.createdAt = '2020-01-01T00:00:00Z';
    withScan.updatedAt = '2020-01-02T00:00:00Z';
    withScan.trust = {
      ...withScan.trust!,
      checkedAt: '2026-08-15T12:00:00.000Z',
      lastChangedAt: undefined,
    };
    const scanned = listingSitemapEntries('https://aiskimo.com', [withScan, ...peers], ['saas']);
    expect(scanned.find((e) => e.loc.endsWith('/tools/tool-10/safety'))?.lastmod).toBe('2026-08-15');
  });
});
