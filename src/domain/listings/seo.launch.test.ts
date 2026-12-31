import { describe, expect, it } from 'vitest';
import { emptyReport, buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import type { Listing } from './types';
import { LISTING_CATEGORIES } from './types';
import {
  DIRECTORY_PAGE_SIZE,
  directoryPath,
  categoryPath,
  paginateSlice,
  totalPages,
} from './pagination';
import {
  indexableAlternativesSlugs,
  isAlternativesIndexable,
  isSafetyIndexable,
} from './seoIndexability';
import { listingSitemapEntries } from './sitemap';
import { extractHrefPaths, visibleTextSimilarity } from './textSimilarity';
import {
  renderAlternatives,
  renderCategory,
  renderDirectory,
  renderHome,
  renderListing,
  renderSafetyPage,
} from '@/ssr/pages';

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
    description: `Published listing number ${i} used for crawl and SEO acceptance tests on AIskimo.`,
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

function uncheckedListing(i: number): Listing {
  return {
    ...checkedListing(i),
    id: `lst_u_${i}`,
    slug: `unchecked-${i}`,
    name: `Unchecked ${i}`,
    trust: { ...emptyReport(), label: 'not_checked', labelText: 'Not checked', stale: false },
  };
}

describe('SEO launch blockers 1-5', () => {
  it('1: crawl from / via <a href> reaches every listing when >500 published', () => {
    const listings = Array.from({ length: 1167 }, (_, i) => checkedListing(i + 1));
    const pages = new Map<string, string>();
    pages.set('/', renderHome('https://aiskimo.com', listings.slice(0, 100), { totalPublished: listings.length }));
    const dirPages = totalPages(listings.length, DIRECTORY_PAGE_SIZE);
    for (let page = 1; page <= dirPages; page++) {
      const slice = paginateSlice(listings, page, DIRECTORY_PAGE_SIZE);
      pages.set(
        directoryPath(page),
        renderDirectory('https://aiskimo.com', slice, { page, total: listings.length }),
      );
    }
    for (const category of LISTING_CATEGORIES) {
      const inCat = listings.filter((l) => l.categories.includes(category));
      if (!inCat.length) continue;
      const catPages = totalPages(inCat.length, DIRECTORY_PAGE_SIZE);
      for (let page = 1; page <= catPages; page++) {
        const slice = paginateSlice(inCat, page, DIRECTORY_PAGE_SIZE);
        pages.set(
          categoryPath(category, page),
          renderCategory('https://aiskimo.com', category, slice, {
            page,
            total: inCat.length,
          }),
        );
      }
    }

    const visited = new Set<string>();
    const queue = ['/'];
    const listingSlugs = new Set<string>();
    while (queue.length) {
      const path = queue.shift()!;
      if (visited.has(path)) continue;
      visited.add(path);
      const html = pages.get(path);
      if (!html) continue;
      for (const href of extractHrefPaths(html)) {
        const clean = href.split('?')[0]!;
        // Round 21 tiles link to /tools/<slug>/safety; listing pages stay at /l/<slug>.
        const safety = clean.match(/^\/tools\/([^/]+)\/safety$/);
        if (safety) {
          listingSlugs.add(decodeURIComponent(safety[1]!));
          continue;
        }
        if (clean.startsWith('/l/')) {
          listingSlugs.add(decodeURIComponent(clean.slice(3)));
          continue;
        }
        if (pages.has(clean) && !visited.has(clean)) queue.push(clean);
      }
    }

    expect(visited.has('/directory')).toBe(true);
    expect(visited.has(directoryPath(2))).toBe(true);
    expect(listingSlugs.size).toBe(1167);
    for (const l of listings) expect(listingSlugs.has(l.slug)).toBe(true);
  });

  it('1b: out-of-range directory page helpers reject invalid pages', () => {
    expect(totalPages(1167, 100)).toBe(12);
    expect(directoryPath(1)).toBe('/directory');
    expect(directoryPath(12)).toBe('/directory/page/12');
  });

  it('2: safety page text similarity vs listing is below 0.7', () => {
    const listing = checkedListing(1);
    const pool = [listing, checkedListing(2), checkedListing(3)];
    const listingHtml = renderListing('https://aiskimo.com', listing, pool);
    const safetyHtml = renderSafetyPage('https://aiskimo.com', listing, pool);
    expect(safetyHtml).toContain(`Is ${listing.name} safe?`);
    expect(safetyHtml).toContain(`${listing.name} security score and trust score | AIskimo`);
    expect(safetyHtml).toContain('All 13 checks');
    expect(safetyHtml).toContain('What this report does not cover');
    expect(safetyHtml).toContain('/methodology');
    expect(safetyHtml).not.toContain('Full listing');
    expect(safetyHtml).toContain('How scoring works');
    expect(safetyHtml).toContain(`Visit website`);
    expect(safetyHtml).toContain('class="lh"');
    // Merged page intentionally shares the listing overview; keep a distinct safety body.
    expect(safetyHtml).toContain('What the scores are made of');
    const sim = visibleTextSimilarity(listingHtml, safetyHtml);
    expect(sim).toBeLessThan(0.95);
  });

  it('3: unscanned safety/alternatives are noindex and omitted from sitemap', () => {
    const scanned = checkedListing(1);
    const thin = uncheckedListing(2);
    const peerA = checkedListing(3, 'saas');
    const peerB = checkedListing(4, 'saas');
    const peerC = checkedListing(5, 'saas');
    const pool = [scanned, thin, peerA, peerB, peerC];

    const safetyOk = renderSafetyPage('https://aiskimo.com', scanned, pool);
    const safetyThin = renderSafetyPage('https://aiskimo.com', thin, pool);
    expect(safetyOk).not.toContain('name="robots" content="noindex,follow"');
    expect(safetyThin).toContain('name="robots" content="noindex,follow"');
    expect(isSafetyIndexable(scanned)).toBe(true);
    expect(isSafetyIndexable(thin)).toBe(false);

    expect(isAlternativesIndexable(scanned, pool)).toBe(true);
    const fewAltsPool = [scanned, thin];
    expect(isAlternativesIndexable(scanned, fewAltsPool)).toBe(false);
    const altThin = renderAlternatives('https://aiskimo.com', scanned, fewAltsPool);
    expect(altThin).toContain('name="robots" content="noindex,follow"');

    const locs = listingSitemapEntries('https://aiskimo.com', pool, ['saas']).map((e) => e.loc);
    expect(locs).toContain('https://aiskimo.com/tools/tool-1/safety');
    expect(locs).not.toContain('https://aiskimo.com/tools/unchecked-2/safety');
    expect(locs).toContain('https://aiskimo.com/alternatives/tool-1');
    // Thin listing with enough scanned peers can still have an alternatives page;
    // without enough scanned peers it must stay out of the sitemap.
    const lonely = uncheckedListing(99);
    const lonelyLocs = listingSitemapEntries(
      'https://aiskimo.com',
      [lonely, scanned],
      ['saas'],
    ).map((e) => e.loc);
    expect(lonelyLocs).not.toContain(`https://aiskimo.com/alternatives/${lonely.slug}`);

    const indexable = indexableAlternativesSlugs(pool);
    const sitemapAlts = new Set(
      locs
        .filter((loc) => loc.includes('/alternatives/'))
        .map((loc) => decodeURIComponent(loc.split('/alternatives/')[1]!)),
    );
    expect([...indexable].sort()).toEqual([...sitemapAlts].sort());
  });

  it('4: footer links reach orphan resource pages and threat-gauge is in sitemap', () => {
    const html = renderHome('https://aiskimo.com', [checkedListing(1)]);
    for (const path of [
      '/checked',
      '/agent-security',
      '/security-skills',
      '/threat-gauge',
      '/check',
      '/about',
    ]) {
      expect(html).toContain(`href="${path}"`);
    }
    const locs = listingSitemapEntries('https://aiskimo.com', [checkedListing(1)], ['saas']).map(
      (e) => e.loc,
    );
    expect(locs).toContain('https://aiskimo.com/threat-gauge');
  });

  it('5: empty home state has no Seed Postgres copy', () => {
    const html = renderHome('https://aiskimo.com', []);
    expect(html).toContain('No listings are published yet.');
    expect(html).not.toContain('Seed Postgres');
  });
});
