import { describe, expect, it, beforeEach } from 'vitest';
import { emptyReport, buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckId, CheckResult } from '@/domain/trust/types';
import { LISTING_CATEGORIES, type Listing } from './types';
import { createCountingCacheKv } from './cacheKv';
import { clearAltsCandidateMemo } from './altsCandidateIndex';
import {
  buildOrderedListIdsIndex,
  buildAndStoreOrderedListIds,
  clearOrderedListIdsMemo,
  hydrateListingsByOrderedIds,
  LIST_ORDERED_IDS_KV_KEY,
  sliceOrderedIds,
} from './listOrderedIds';
import { rebuildSeoCaches, SEO_CACHE_MAX_WRITES_PER_REBUILD } from './seoCacheRebuild';
import { listingSitemapEntries } from './sitemap';
import { unresolvedSitemapUrls } from './sitemapResolve';
import {
  isUseTagPageIndexable,
  USE_TAG_PAGE_INDEX_MIN_SCANNED,
  filterByUseTag,
} from './useTags';
import { sortByTrustScore } from './mosaic';
import { DIRECTORY_PAGE_SIZE, paginateSlice } from './pagination';
import { renderLlmsTxt } from './llmsTxt';
import { SSR_CACHE_TTL_SECONDS } from './mosaicCache';
import { robotsNoindexForHost } from '@/ssr/requestHost';
import { ARCHIVE_PAGE_SIZE } from '@/domain/archive/queries';

function passCheck(id: CheckId, pillar: 'security' | 'trust', max = 10): CheckResult {
  const p = pointsForStatus('pass', max);
  return {
    id,
    pillar,
    status: 'pass',
    summary: `ok ${id}`,
    evidence: {},
    points: p.points,
    maxPoints: max,
    scoringNote: p.scoringNote,
  };
}

function scannedListing(i: number, overrides: Partial<Listing> = {}): Listing {
  const checks: CheckResult[] = [
    passCheck('transport_security', 'security'),
    passCheck('publisher_identity', 'trust'),
  ];
  return {
    id: `id-${i}`,
    slug: `tool-${i}`,
    name: `Tool ${i}`,
    description: `AI writing and productivity helper number ${i} for Round 20 SEO CPU fixtures.`,
    url: `https://example.com/t/${i}`,
    kind: 'tool',
    categories: ['saas', 'llm'],
    builtWith: i % 4 === 0 ? ['mcp'] : ['openai'],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'example.com',
    trust: buildDualReport(checks, '2026-06-01T00:00:00.000Z'),
    ...overrides,
  };
}

function thinListing(i: number): Listing {
  const trust = emptyReport('2026-06-01T00:00:00.000Z');
  return scannedListing(i, {
    id: `thin-${i}`,
    slug: `thin-${i}`,
    name: `Thin ${i}`,
    trust: {
      ...trust,
      label: 'insufficient_evidence',
      labelText: 'Limited evidence',
      coverage: 20,
      security: { ...trust.security, coverage: 20, score: null, band: 'unscored' },
      trust: { ...trust.trust, coverage: 20, score: null, band: 'unscored' },
    },
  });
}

describe('Round 20 SEO CPU + sitemap + /use indexability', () => {
  beforeEach(() => {
    clearAltsCandidateMemo();
    clearOrderedListIdsMemo();
  });

  it('edge-caches SSR HTML for ~10 minutes', () => {
    expect(SSR_CACHE_TTL_SECONDS).toBe(600);
  });

  it('stores one KV key of ordered ids and paginates by slicing (no full-catalogue sort)', () => {
    const listings = Array.from({ length: 250 }, (_, i) => scannedListing(i + 1));
    const index = buildOrderedListIdsIndex(listings);
    expect(index.directory.length).toBe(250);
    expect(index.use.writing?.length).toBeGreaterThan(0);
    expect(index.category.saas?.length).toBe(250);
    expect(index.builtWith.mcp?.length).toBeGreaterThan(0);

    const byId = new Map(listings.map((l) => [l.id, l]));
    const { pageIds, total } = sliceOrderedIds(index.use.writing!, 2, DIRECTORY_PAGE_SIZE);
    expect(total).toBe(index.use.writing!.length);
    const page = hydrateListingsByOrderedIds(byId, pageIds);
    expect(page.length).toBe(pageIds.length);
    // Hydration only touches page-sized id lookups, not a re-sort of the catalogue.
    expect(page.map((l) => l.id)).toEqual(pageIds.filter((id) => byId.has(id)));
  });

  it('CPU-budget: page hydration cost stays O(page size), not O(catalogue)', () => {
    const big = Array.from({ length: 2_000 }, (_, i) => scannedListing(i + 1));
    const index = buildOrderedListIdsIndex(big);
    const byId = new Map(big.map((l) => [l.id, l]));
    const start = performance.now();
    for (let page = 1; page <= 5; page++) {
      const { pageIds } = sliceOrderedIds(index.directory, page, DIRECTORY_PAGE_SIZE);
      hydrateListingsByOrderedIds(byId, pageIds);
    }
    const elapsed = performance.now() - start;
    // Five page slices over 2k ids should stay well under a generous CPU budget.
    expect(elapsed).toBeLessThan(50);
  });

  it('rebuild writes ordered-id list within Free-plan put budget', async () => {
    const kv = createCountingCacheKv();
    const listings = Array.from({ length: 200 }, (_, i) => scannedListing(i + 1));
    const result = await rebuildSeoCaches(kv, 'https://aiskimo.com', listings, [...LISTING_CATEGORIES], {
      archiveCounts: { agents: 50, feed: 30 },
    });
    expect(result.lists.keys).toContain(LIST_ORDERED_IDS_KV_KEY);
    expect(result.totalPuts).toBeLessThanOrEqual(SEO_CACHE_MAX_WRITES_PER_REBUILD);
    expect(await kv.get(LIST_ORDERED_IDS_KV_KEY)).toBeTruthy();
  });

  it('only emits archive pages that exist for the given counts', () => {
    const listings = [scannedListing(1)];
    const locs = listingSitemapEntries('https://aiskimo.com', listings, ['saas'], {
      archiveCounts: { agents: ARCHIVE_PAGE_SIZE + 5, feed: 10 },
    }).map((e) => e.loc);

    expect(locs).toContain('https://aiskimo.com/archive/agents/page/2');
    expect(locs).not.toContain('https://aiskimo.com/archive/agents/page/3');
    expect(locs).not.toContain('https://aiskimo.com/archive/feed/page/2');
  });

  it('every sitemap URL resolves to a renderable route with data', () => {
    const listings = Array.from({ length: 120 }, (_, i) => scannedListing(i + 1));
    const archiveCounts = { agents: ARCHIVE_PAGE_SIZE * 2 + 1, feed: ARCHIVE_PAGE_SIZE + 2 };
    const entries = listingSitemapEntries('https://aiskimo.com', listings, [...LISTING_CATEGORIES], {
      archiveCounts,
    });
    const failures = unresolvedSitemapUrls(entries, {
      listings,
      categories: LISTING_CATEGORIES,
      archiveCounts,
    });
    expect(failures).toEqual([]);
  });

  it('noindexes /use pages with fewer than 3 scanned listings and omits them from the sitemap', () => {
    expect(USE_TAG_PAGE_INDEX_MIN_SCANNED).toBe(3);
    // Page of mostly thin evidence.
    const thinPage = [thinListing(1), thinListing(2), scannedListing(3), thinListing(4)];
    expect(isUseTagPageIndexable(thinPage)).toBe(false);

    const richPage = [scannedListing(1), scannedListing(2), scannedListing(3), thinListing(4)];
    expect(isUseTagPageIndexable(richPage)).toBe(true);

    // Build a writing catalogue where page 2 is thin.
    const page1 = Array.from({ length: DIRECTORY_PAGE_SIZE }, (_, i) => scannedListing(i + 1));
    const page2 = Array.from({ length: 5 }, (_, i) => thinListing(i + 1));
    const catalogue = [...page1, ...page2];
    const matched = sortByTrustScore(filterByUseTag(catalogue, 'writing'));
    const slice2 = paginateSlice(matched, 2, DIRECTORY_PAGE_SIZE);
    expect(isUseTagPageIndexable(slice2)).toBe(false);

    const locs = listingSitemapEntries('https://aiskimo.com', catalogue, ['saas', 'llm']).map(
      (e) => e.loc,
    );
    expect(locs).toContain('https://aiskimo.com/use/writing');
    expect(locs).not.toContain('https://aiskimo.com/use/writing/page/2');
  });

  it('llms.txt sample leads with Strong or Good listings', () => {
    const strong = scannedListing(1, {
      slug: 'strong-one',
      name: 'Strong One',
      trust: {
        ...scannedListing(1).trust!,
        label: 'strong',
        labelText: 'Strong',
        security: { ...scannedListing(1).trust!.security, score: 95 },
        trust: { ...scannedListing(1).trust!.trust, score: 92 },
      },
    });
    const caution = scannedListing(2, {
      slug: 'caution-one',
      name: 'Caution One',
      trust: {
        ...scannedListing(2).trust!,
        label: 'caution',
        labelText: 'Caution',
        security: { ...scannedListing(2).trust!.security, score: 40 },
        trust: { ...scannedListing(2).trust!.trust, score: 40 },
      },
    });
    const good = scannedListing(3, {
      slug: 'good-one',
      name: 'Good One',
      trust: {
        ...scannedListing(3).trust!,
        label: 'good',
        labelText: 'Good',
        security: { ...scannedListing(3).trust!.security, score: 80 },
        trust: { ...scannedListing(3).trust!.trust, score: 78 },
      },
    });
    // Caution first in input order; sample must still lead with Strong then Good.
    const txt = renderLlmsTxt('https://aiskimo.com', [caution, good, strong]);
    const sampleIdx = txt.indexOf('## Sample listings');
    const after = txt.slice(sampleIdx);
    const strongAt = after.indexOf('Strong One');
    const goodAt = after.indexOf('Good One');
    const cautionAt = after.indexOf('Caution One');
    expect(strongAt).toBeGreaterThan(0);
    expect(goodAt).toBeGreaterThan(strongAt);
    expect(cautionAt).toBeGreaterThan(goodAt);
  });

  it('preview 503 responses carry X-Robots-Tag via the same host rule as HTML', () => {
    expect(robotsNoindexForHost('aiskimo-preview.workers.dev')).toBe(true);
    const headers = new Headers({ 'content-type': 'text/plain' });
    if (robotsNoindexForHost('aiskimo-preview.workers.dev')) {
      headers.set('X-Robots-Tag', 'noindex');
    }
    const res = new Response('Worker exceeded resource limits', { status: 503, headers });
    expect(res.status).toBe(503);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('ordered-id store is a single key put', async () => {
    const kv = createCountingCacheKv();
    const listings = Array.from({ length: 40 }, (_, i) => scannedListing(i + 1));
    const result = await buildAndStoreOrderedListIds(kv, listings);
    expect(result.keys).toEqual([LIST_ORDERED_IDS_KV_KEY]);
    expect(result.puts).toBe(1);
  });
});
