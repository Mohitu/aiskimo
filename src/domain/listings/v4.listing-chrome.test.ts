/**
 * Design v4 listing chrome + use/category ranking follow-ups.
 */
import { describe, expect, it } from 'vitest';
import { emptyReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult, DualTrustReport } from '@/domain/trust/types';
import {
  listingCatChipsHtml,
  listingEyebrow,
  listingHeroDescription,
  listingLastCodePush,
  renderCategory,
  renderListing,
  renderUseTag,
} from '@/ssr/pages';
import { sortByTrustScore } from './mosaic';
import type { Listing } from './types';

function check(
  id: CheckResult['id'],
  pillar: CheckResult['pillar'],
  status: CheckResult['status'],
  maxPoints: number,
  evidence: Record<string, unknown> = {},
): CheckResult {
  const { points, scoringNote } = pointsForStatus(status, maxPoints);
  return {
    id,
    pillar,
    status,
    summary: status,
    evidence,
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
    kind: partial.kind ?? 'tool',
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
    checks: [check('transport_security', 'security', 'pass', 10)],
  } as unknown as DualTrustReport;
  return listing({ slug, name: slug, categories: ['productivity'], trust });
}

function thin(slug: string): Listing {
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
  return listing({ slug, name: slug, categories: ['productivity'], trust });
}

describe('v4 listing chrome', () => {
  it('dedupes Agents · Agents and prefers Open source when a public repo exists', () => {
    const agent = listing({
      slug: 'botpress',
      name: 'Botpress',
      kind: 'agent',
      categories: ['agent'],
      githubUrl: 'https://github.com/botpress/botpress',
      description:
        'Open-source kit, integrations and command-line tools for Botpress, a service for building customer support agents.',
    });
    expect(listingEyebrow(agent)).toBe('AGENTS · OPEN SOURCE');
    expect(listingEyebrow(agent)).not.toMatch(/AGENTS · AGENTS/);
  });

  it('clips the longer scanned summary to two-line density and emits up to 3 chips', () => {
    const long =
      'Open-source kit, integrations and command-line tools for Botpress, a service for building customer support agents with channels, knowledge bases, and analytics for teams.';
    const agent = listing({
      slug: 'botpress',
      name: 'Botpress',
      kind: 'agent',
      categories: ['agent', 'coding', 'open-source'],
      githubUrl: 'https://github.com/botpress/botpress',
      description: long,
    });
    const desc = listingHeroDescription(agent);
    expect(desc.length).toBeLessThanOrEqual(long.length);
    expect(desc.replace(/…$/, '').length).toBeLessThanOrEqual(160);
    const chips = listingCatChipsHtml(agent);
    expect(chips).toContain('/category/agent');
    expect(chips).toContain('/category/coding');
    expect(chips).toContain('/category/open-source');
    expect((chips.match(/<a /g) || []).length).toBeLessThanOrEqual(3);
  });

  it('shows Last code push from maintenance pushedAt and omits it otherwise', () => {
    const withPush = listing({
      slug: 'botpress',
      name: 'Botpress',
      kind: 'agent',
      categories: ['agent'],
      githubUrl: 'https://github.com/botpress/botpress',
      trust: {
        ...emptyReport('2026-12-31T00:00:00.000Z'),
        label: 'strong',
        labelText: 'Strong',
        coverage: 80,
        checks: [
          check('maintenance', 'security', 'pass', 10, {
            pushedAt: '2026-12-29T12:00:00.000Z',
            source: 'github',
          }),
        ],
      } as unknown as DualTrustReport,
    });
    expect(listingLastCodePush(withPush)).toMatch(/29 Dec 2026/);
    const html = renderListing('https://aiskimo.com', withPush, [withPush]);
    expect(html).toContain('Last code push');
    expect(html).toContain('29 Dec 2026');
    expect(html).toContain('AGENTS · OPEN SOURCE');

    const bare = listing({
      slug: 'closed',
      name: 'Closed',
      categories: ['saas'],
      trust: emptyReport('2026-12-31T00:00:00.000Z'),
    });
    expect(listingLastCodePush(bare)).toBeNull();
    expect(renderListing('https://aiskimo.com', bare, [bare])).not.toContain('Last code push');
  });
});

describe('v4 use/category ranking + count', () => {
  it('ranks qualified tools ahead of Limited evidence on /use and /category', () => {
    const pool = [thin('amazon-bedrock'), qualified('alpha-secure', 82, 90), thin('anthropic-api')];
    const tileOrder = (html: string) => {
      const gridStart = html.search(/class="ug"/);
      const grid = gridStart >= 0 ? html.slice(gridStart) : html;
      const hrefs = [...grid.matchAll(/\/tools\/([a-z0-9-]+)\/safety/g)].map((m) => m[1]!);
      const seen = new Set<string>();
      const order: string[] = [];
      for (const slug of hrefs) {
        if (seen.has(slug)) continue;
        seen.add(slug);
        order.push(slug);
      }
      return order;
    };
    // Unsorted input on purpose — render must apply sortByTrustScore.
    expect(tileOrder(renderUseTag('https://aiskimo.com', 'productivity', pool, { page: 1, total: 3, noindex: true }))).toEqual([
      'alpha-secure',
      'amazon-bedrock',
      'anthropic-api',
    ]);
    expect(tileOrder(renderCategory('https://aiskimo.com', 'productivity', pool, { page: 1, total: 3 }))).toEqual([
      'alpha-secure',
      'amazon-bedrock',
      'anthropic-api',
    ]);
    expect(sortByTrustScore(pool)[0]!.slug).toBe('alpha-secure');
  });

  it('prints page range count like the design', () => {
    const pool = Array.from({ length: 5 }, (_, i) => qualified(`tool-${i}`, 80 - i, 70 - i));
    const use = renderUseTag('https://aiskimo.com', 'productivity', pool, {
      page: 1,
      total: 1064,
      pageSize: 27,
      noindex: true,
    });
    expect(use).toMatch(/data-cnt[^>]*>1 to 5 of 1,064 tools</);
    const cat = renderCategory('https://aiskimo.com', 'productivity', pool, {
      page: 1,
      total: 1064,
      pageSize: 27,
    });
    expect(cat).toMatch(/data-cnt[^>]*>1 to 5 of 1,064 tools</);
  });
});
