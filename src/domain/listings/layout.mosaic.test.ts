import { describe, expect, it } from 'vitest';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import type { Listing } from './types';
import { renderDirectory, renderHome, renderUseTag } from '@/ssr/pages';
import { assignMosaicRanks, sortByTrustScore } from './mosaic';
import { listingUseTags } from './useTags';

function scoredListing(slug: string, name: string, score: number, description: string, categories: string[]): Listing {
  const checks: CheckResult[] = [
    {
      id: 'transport_security',
      pillar: 'security',
      status: 'pass',
      summary: 'ok',
      evidence: { reachable: true },
      ...(() => {
        const p = pointsForStatus('pass', 10);
        return { points: p.points, maxPoints: 10, scoringNote: p.scoringNote };
      })(),
    },
  ];
  const trust = buildDualReport(checks, '2026-06-01T00:00:00.000Z');
  trust.security.score = score;
  trust.security.coverage = 90;
  trust.security.band = score >= 80 ? 'strong' : score >= 65 ? 'moderate' : 'weak';
  trust.coverage = 90;
  trust.label = 'good';
  trust.labelText = 'Good';
  return {
    id: slug,
    slug,
    name,
    description,
    url: `https://${slug}.example`,
    kind: 'tool',
    categories,
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${slug}.example`,
    trust,
  };
}

describe('Round 11 mosaic layout SSR', () => {
  const listings = [
    scoredListing('alpha', 'Alpha', 92, 'Top security coding assistant for developers.', ['coding']),
    scoredListing('beta', 'Beta', 71, 'Writing helper for essays and blogs.', ['llm']),
    scoredListing('gamma', 'Gamma', 55, 'NPC dialogue for gaming studios.', ['llm']),
    scoredListing('delta', 'Delta', 40, 'Generic productivity notes.', ['productivity']),
  ];

  it('orders tiles by trust score and keeps every listing reachable via <a href>', () => {
    const html = renderDirectory('https://aiskimo.com', listings, { page: 1, total: listings.length });
    expect(html).toContain('class="mosaic"');
    expect(html.indexOf('Alpha')).toBeLessThan(html.indexOf('Beta'));
    expect(html.indexOf('Beta')).toBeLessThan(html.indexOf('Gamma'));
    for (const l of listings) {
      expect(html).toContain(`href="https://aiskimo.com/tools/${l.slug}/safety"`);
      expect(html).toContain(`data-report-modal`);
      expect(html).toContain(`data-slug="${l.slug}"`);
    }
    const ranked = assignMosaicRanks(sortByTrustScore(listings), 0, 'list');
    expect(ranked[0].slug).toBe('alpha');
    expect(ranked[0].rank).toBe(1);
    expect(ranked.every((t) => t.mosaicSize !== 'large')).toBe(true);
    expect(html).toContain('use-chips');
    expect(html).toContain('use-chips-more');
    expect(html).toContain('hero-search-form');
    expect(html).toContain('grid-auto-flow: dense');
    expect(html).not.toContain('class="rrail"');
    expect(html).toMatch(/use-chips-more[^>]*aria-expanded="false"/);
    expect(html).toMatch(/size-(wide|small)/);
    expect(html).not.toMatch(/mosaic-tile size-large/);
    // Medium tiles expose findings, coverage, dual scores, and a safety report link.
    expect(html).toContain('mosaic-findings');
    expect(html).toContain('mosaic-coverage');
    expect(html).toContain('mosaic-subscores');
    expect(html).toContain('View safety report');
    expect(html).toContain('trust-block');
  });

  it('compact empty-description tiles still show category + one use tag', () => {
    const empty = scoredListing('blank', 'Blank Tool', 22, '', ['coding']);
    const html = renderDirectory('https://aiskimo.com', [...listings, empty], {
      page: 1,
      total: listings.length + 1,
    });
    expect(html).toContain('Blank Tool');
    expect(html).toMatch(/Blank Tool[\s\S]*?Coding tools/);
    expect(html).toMatch(/Blank Tool[\s\S]*?Programming/);
  });

  it('home featured mosaic links to directory and exposes crawlable search', () => {
    const html = renderHome('https://aiskimo.com', listings, { totalPublished: listings.length });
    expect(html).toContain('action="/search"');
    expect(html).toContain('href="/directory"');
    expect(html).toContain('href="/use/gaming"');
    expect(html).toMatch(/class="mosaic-tile size-/);
    expect(html).not.toContain('class="rrail"');
    expect(html).toContain('min(100%, 720px)');
    expect(html).toContain('repeat(4, minmax(0, 1fr))');
    expect(html).toContain('align-items: stretch');
    expect(html).toContain('Featured tools');
    expect(html).toContain('shell-home');
  });

  it('use/gaming follows noindex when fewer than 3 scanned tagged listings', () => {
    const gaming = listings.filter((l) => listingUseTags(l).includes('gaming'));
    expect(gaming.length).toBeGreaterThan(0);
    const thin = renderUseTag('https://aiskimo.com', 'gaming', gaming, {
      page: 1,
      total: gaming.length,
      noindex: true,
    });
    expect(thin).toContain('noindex');
    expect(thin).toContain('AI tools for gaming');
    expect(thin).toContain(`href="https://aiskimo.com/tools/${gaming[0].slug}/safety"`);

    const richPool = [1, 2, 3].map((i) =>
      scoredListing(`game-${i}`, `Game ${i}`, 80 - i, 'AI for gaming quests.', ['llm']),
    );
    const rich = renderUseTag('https://aiskimo.com', 'gaming', richPool, {
      page: 1,
      total: richPool.length,
      noindex: false,
    });
    expect(rich).not.toContain('noindex,follow');
  });
});
