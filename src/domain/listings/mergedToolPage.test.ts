import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import { listingSitemapEntries } from './sitemap';
import { isToolPageIndexable } from './seoIndexability';
import {
  passedChecksSummary,
  renderSafetyPage,
  whatWeFoundListHtml,
} from '@/ssr/pages';

function listing(slug: string, trust?: DualTrustReport): Listing {
  return {
    id: slug,
    slug,
    name: slug,
    url: `https://example.com/${slug}`,
    host: 'example.com',
    description:
      'A realistic tool description long enough to clear the listing content gate for SEO.',
    kind: 'tool',
    status: 'published',
    categories: ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    trust,
  };
}

function withChecks(
  label: DualTrustReport['label'],
  coverage: number,
  checks: DualTrustReport['checks'],
): DualTrustReport {
  const base = emptyReport();
  return {
    ...base,
    label,
    labelText:
      label === 'insufficient_evidence'
        ? 'Limited evidence'
        : label === 'good'
          ? 'Good'
          : base.labelText,
    coverage,
    security: { ...base.security, coverage, score: label === 'good' ? 70 : null },
    trust: { ...base.trust, coverage, score: label === 'good' ? 72 : null },
    checks,
  };
}

describe('merged tool page', () => {
  it('indexes Limited evidence pages and keeps zero-coverage noindex', () => {
    const limited = listing(
      'limited',
      withChecks('insufficient_evidence', 35, [
        {
          id: 'privacy_policy',
          pillar: 'trust',
          status: 'pass',
          points: 4,
          maxPoints: 5,
          summary: 'Privacy policy linked from the homepage.',
          evidence: {},
          scoringNote: '',
        },
      ]),
    );
    const zero = listing(
      'zero',
      withChecks('insufficient_evidence', 0, [
        {
          id: 'privacy_policy',
          pillar: 'trust',
          status: 'unknown',
          points: 0,
          maxPoints: 5,
          summary: 'Not checked.',
          evidence: { incomplete: true },
          scoringNote: '',
        },
      ]),
    );
    expect(isToolPageIndexable(limited)).toBe(true);
    expect(isToolPageIndexable(zero)).toBe(false);
    const limitedHtml = renderSafetyPage('https://aiskimo.com', limited, [limited]);
    expect(limitedHtml).not.toContain('name="robots" content="noindex');
    expect(limitedHtml).toContain('class="lh"');
    expect(limitedHtml).toContain('Visit website');
    expect(limitedHtml).toContain('How scoring works');
    expect(limitedHtml).not.toContain('Full listing');
    expect(renderSafetyPage('https://aiskimo.com', zero, [zero])).toContain(
      'name="robots" content="noindex',
    );
    const locs = listingSitemapEntries('https://aiskimo.com', [limited, zero], ['saas']).map(
      (u) => u.loc,
    );
    expect(locs).toContain('https://aiskimo.com/tools/limited/safety');
    expect(locs).not.toContain('https://aiskimo.com/l/limited');
    expect(locs).not.toContain('https://aiskimo.com/tools/zero/safety');
  });

  it('summarises passed checks without repeating warning copy', () => {
    const warnSummary = 'Permissions look broader than the product needs.';
    const tool = listing(
      'mixed',
      withChecks('good', 80, [
        {
          id: 'privacy_policy',
          pillar: 'trust',
          status: 'pass',
          points: 5,
          maxPoints: 5,
          summary: 'Privacy policy is linked and readable.',
          evidence: {},
          scoringNote: '',
        },
        {
          id: 'transport_security',
          pillar: 'security',
          status: 'pass',
          points: 5,
          maxPoints: 5,
          summary: 'HTTPS redirects cleanly.',
          evidence: {},
          scoringNote: '',
        },
        {
          id: 'permissions',
          pillar: 'security',
          status: 'warn',
          points: 2,
          maxPoints: 8,
          summary: warnSummary,
          evidence: {},
          scoringNote: '',
        },
      ]),
    );
    const summary = passedChecksSummary(tool);
    expect(summary).not.toContain(warnSummary);
    expect(summary.toLowerCase()).toMatch(/privacy|transport|cleared/);
    const html = whatWeFoundListHtml(tool);
    expect(html).toContain('checks passed');
    const passRow = html.match(/<li class="pass">[\s\S]*?<\/li>/)?.[0] ?? '';
    expect(passRow).not.toContain(warnSummary);
    expect(html).toContain(warnSummary);
  });
});
