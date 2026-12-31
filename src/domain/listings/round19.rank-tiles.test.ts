/**
 * Round 19: credible ranking gates, findings on large+wide tiles,
 * de-duplicated category/use chips.
 */
import { describe, expect, it } from 'vitest';
import { emptyReport, buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult, DualTrustReport } from '@/domain/trust/types';
import { renderDirectory, renderHome, renderUseTag, mosaicTagLabels } from '@/ssr/pages';
import {
  assignMosaicRanks,
  isRankQualified,
  RANK_MIN_COVERAGE,
  sortByTrustScore,
} from './mosaic';
import type { Listing } from './types';

function check(
  id: CheckResult['id'],
  pillar: CheckResult['pillar'],
  status: CheckResult['status'],
  maxPoints: number,
  summary?: string,
): CheckResult {
  const { points, scoringNote } = pointsForStatus(status, maxPoints);
  return {
    id,
    pillar,
    status,
    summary: summary ?? status,
    evidence: {},
    points: status === 'skip' || status === 'unknown' ? 0 : points,
    maxPoints,
    scoringNote,
  };
}

function listing(partial: Partial<Listing> & Pick<Listing, 'slug' | 'name'>): Listing {
  return {
    id: partial.slug,
    description: partial.description ?? 'A solid description for mosaic tiles and ranking tests.',
    url: `https://${partial.slug}.example`,
    kind: 'tool',
    categories: partial.categories ?? ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${partial.slug}.example`,
    trust: partial.trust,
    ...partial,
  };
}

function qualified(slug: string, trustScore: number, securityScore: number, coverage = 90): Listing {
  const trust = {
    ...emptyReport('2026-06-01T00:00:00.000Z'),
    label: 'good',
    labelText: 'Good',
    coverage,
    security: {
      pillar: 'security' as const,
      score: securityScore,
      coverage,
      band: 'moderate' as const,
      points: securityScore,
      maxPoints: 100,
      summary: 'ok',
      checks: [],
    },
    trust: {
      pillar: 'trust' as const,
      score: trustScore,
      coverage,
      band: 'moderate' as const,
      points: trustScore,
      maxPoints: 100,
      summary: 'ok',
      checks: [],
    },
    checks: [
      check('transport_security', 'security', 'pass', 10, 'Public URL uses HTTPS.'),
      check('web_security_config', 'security', 'warn', 5, 'Partial security headers (2/6). Missing: csp.'),
    ],
  } as unknown as DualTrustReport;
  return listing({ slug, name: slug, trust });
}

/** High Trust but Security n/a and thin coverage — like Amazon Bedrock on R18 preview. */
function thinEvidenceHighTrust(slug: string): Listing {
  const trust = {
    ...emptyReport('2026-06-01T00:00:00.000Z'),
    label: 'insufficient_evidence',
    labelText: 'Limited evidence',
    coverage: 45,
    security: {
      pillar: 'security' as const,
      score: null,
      coverage: 45,
      band: 'unscored' as const,
      points: 0,
      maxPoints: 100,
      summary: 'limited',
      checks: [],
    },
    trust: {
      pillar: 'trust' as const,
      score: 90,
      coverage: 45,
      band: 'moderate' as const,
      points: 90,
      maxPoints: 100,
      summary: 'ok',
      checks: [],
    },
    checks: [],
  } as unknown as DualTrustReport;
  return listing({ slug, name: slug, trust });
}

describe('Round 19 ranking credibility', () => {
  it('requires numeric Security and coverage ≥ 60 for featured qualification', () => {
    expect(RANK_MIN_COVERAGE).toBe(60);
    expect(isRankQualified(qualified('ok', 80, 70, 90))).toBe(true);
    expect(isRankQualified(thinEvidenceHighTrust('bedrock'))).toBe(false);
    const lowCov = qualified('thin', 95, 88, 50);
    expect(isRankQualified(lowCov)).toBe(false);
  });

  it('places unqualified high-Trust listings after every qualified one', () => {
    const bedrock = thinEvidenceHighTrust('amazon-bedrock');
    const mid = qualified('mid-tool', 75, 70, 80);
    const top = qualified('top-tool', 88, 85, 95);
    const weak = qualified('weak-tool', 55, 50, 70);
    const order = sortByTrustScore([bedrock, mid, weak, top]).map((l) => l.slug);
    expect(order).toEqual(['top-tool', 'mid-tool', 'weak-tool', 'amazon-bedrock']);
    expect(order.indexOf('amazon-bedrock')).toBe(order.length - 1);

    const ranked = assignMosaicRanks([bedrock, mid, top]);
    expect(ranked[0]!.slug).toBe('top-tool');
    expect(ranked[0]!.rank).toBe(1);
    expect(ranked[0]!.mosaicSize).toBe('large');
    expect(ranked.map((r) => r.slug).at(-1)).toBe('amazon-bedrock');
  });

  it('applies qualified ranking on home, directory, and /use mosaics', () => {
    const bedrock = thinEvidenceHighTrust('amazon-bedrock');
    const top = qualified('alpha-secure', 82, 90, 100);
    const mid = qualified('beta-ok', 70, 68, 80);
    const listings = [bedrock, mid, top];

    const tileOrder = (html: string) => {
      const mosaicStart = html.indexOf('class="mosaic"');
      expect(mosaicStart).toBeGreaterThan(-1);
      const mosaic = html.slice(mosaicStart);
      const hrefs = [...mosaic.matchAll(/\/tools\/([a-z0-9-]+)\/safety/g)].map((m) => m[1]!);
      // First occurrence of each slug in mosaic order.
      const seen = new Set<string>();
      const order: string[] = [];
      for (const slug of hrefs) {
        if (seen.has(slug)) continue;
        seen.add(slug);
        order.push(slug);
      }
      return order;
    };

    expect(tileOrder(renderHome('https://aiskimo.com', listings, { totalPublished: 3 }))).toEqual([
      'alpha-secure',
      'beta-ok',
      'amazon-bedrock',
    ]);
    expect(tileOrder(renderDirectory('https://aiskimo.com', listings, { page: 1, total: 3 }))).toEqual([
      'alpha-secure',
      'beta-ok',
      'amazon-bedrock',
    ]);
    expect(
      tileOrder(
        renderUseTag('https://aiskimo.com', 'productivity', sortByTrustScore(listings), {
          page: 1,
          total: 3,
          noindex: true,
        }),
      ),
    ).toEqual(['alpha-secure', 'beta-ok', 'amazon-bedrock']);
  });
});

describe('Round 19 mosaic findings + chips', () => {
  it('renders findings on every large and wide tile, not only rank 1', () => {
    const listings = Array.from({ length: 8 }, (_, i) => qualified(`tool-${i}`, 90 - i, 80 - i, 90));
    const html = renderDirectory('https://aiskimo.com', listings, { page: 1, total: 8 });
    const tiles = [...html.matchAll(/<a class="mosaic-tile size-(\w+)[^"]*"[^>]*>[\s\S]*?<\/a>|<article class="mosaic-tile size-(\w+)[^"]*"[^>]*>[\s\S]*?<\/article>/g)];
    const largeOrWide = tiles.filter((m) => (m[1] ?? m[2]) === 'large' || (m[1] ?? m[2]) === 'wide');
    expect(largeOrWide.length).toBeGreaterThanOrEqual(2);
    for (const tile of largeOrWide) {
      expect(tile[0]).toContain('mosaic-findings');
    }
    expect(html).not.toContain('.mosaic-tile.size-wide .mosaic-findings { display: none');
  });

  it('de-duplicates category and use-tag chips that share a label', () => {
    const notion = listing({
      slug: 'notion-ai',
      name: 'Notion AI',
      description: 'Notion AI productivity assistant for notes and workflows.',
      categories: ['productivity'],
      trust: buildDualReport(
        [
          check('transport_security', 'security', 'pass', 10),
          check('privacy_policy', 'trust', 'pass', 15),
        ],
        '2026-06-01T00:00:00.000Z',
      ),
    });
    const { category, useLabels } = mosaicTagLabels(notion, 3);
    expect(category).toBe('Productivity');
    expect(useLabels.map((l) => l.toLowerCase())).not.toContain('productivity');

    const html = renderDirectory('https://aiskimo.com', [notion], { page: 1, total: 1 });
    const pills = html.match(/class="pill[^"]*"[^>]*>[^<]+/g) ?? [];
    const productivityPills = pills.filter((p) => /Productivity/i.test(p));
    expect(productivityPills.length).toBe(1);
  });

  it('ships vertical distribution and larger description clamps', () => {
    const html = renderHome('https://aiskimo.com', [qualified('fill', 90, 88)], { totalPublished: 1 });
    expect(html).toContain('justify-content: space-between');
    expect(html).toMatch(/\.mosaic-tile\.size-large \.mosaic-body\s*\{[^}]*-webkit-line-clamp:\s*5/);
    expect(html).toMatch(/\.mosaic-body\s*\{[^}]*flex:\s*1 1 auto/);
  });
});
