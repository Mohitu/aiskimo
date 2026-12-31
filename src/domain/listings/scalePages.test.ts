import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  buildComparePairs,
  comparePath,
  countScalePages,
  isCompareIndexable,
  isIsSafeIndexable,
  isSafeFactCount,
  isSafePath,
  parseComparePath,
  parseIsSafePath,
  permissionTagsForListing,
  SCALE_MIN_FACTS,
} from './scalePages';
import { renderComparePage, renderIsSafePage } from '@/ssr/pages';

function listing(
  slug: string,
  trust?: DualTrustReport,
  categories: string[] = ['mcp'],
): Listing {
  return {
    id: slug,
    slug,
    name: slug,
    description: `Description for ${slug} used in scale page unit tests for AIskimo.`,
    url: `https://${slug}.example`,
    kind: 'mcp_server',
    categories,
    builtWith: ['mcp'],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${slug}.example`,
    trust,
  };
}

function scored(
  label: DualTrustReport['label'],
  score: number,
  permStatus: 'pass' | 'warn' | 'fail' = 'warn',
): DualTrustReport {
  const base = emptyReport('2026-12-31T00:00:00.000Z');
  return {
    ...base,
    label,
    labelText:
      label === 'strong'
        ? 'Strong'
        : label === 'good'
          ? 'Good'
          : label === 'caution'
            ? 'Caution'
            : label === 'insufficient_evidence'
              ? 'Limited evidence'
              : label === 'high_concern'
                ? 'High concern'
                : 'Not checked',
    coverage: 80,
    stale: false,
    trust: { ...base.trust, score, coverage: 80 },
    security: { ...base.security, score, coverage: 80 },
    checks: [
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
      {
        id: 'permissions',
        pillar: 'security',
        status: permStatus,
        summary: permStatus === 'pass' ? 'Clean permissions.' : 'MCP manifest declares shell tool.',
        evidence:
          permStatus === 'pass'
            ? { risky: [] }
            : { risky: ['shell'], toolNames: ['shell_exec'] },
        points: 10,
        maxPoints: 20,
        scoringNote: 'warn',
      },
      {
        id: 'privacy_policy',
        pillar: 'trust',
        status: 'pass',
        summary: 'Privacy policy found.',
        evidence: {},
        points: 15,
        maxPoints: 15,
        scoringNote: 'pass',
      },
    ],
  };
}

describe('scale page paths', () => {
  it('parses is-safe and compare paths', () => {
    expect(isSafePath('botpress')).toBe('/is-botpress-safe');
    expect(parseIsSafePath('/is-botpress-safe')).toBe('botpress');
    expect(parseIsSafePath('/is-botpress-safe/')).toBeNull();
    expect(comparePath('zeta', 'alpha')).toBe('/compare/alpha-vs-zeta');
    expect(parseComparePath('/compare/alpha-vs-zeta')).toEqual({ a: 'alpha', b: 'zeta' });
  });
});

describe('scale indexability', () => {
  it('consolidates is-safe pages onto the safety URL', () => {
    const thin = listing('thin');
    expect(isSafeFactCount(thin)).toBeLessThan(SCALE_MIN_FACTS);
    expect(isIsSafeIndexable(thin)).toBe(false);

    const rich = listing('rich', scored('good', 72));
    expect(isIsSafeIndexable(rich)).toBe(false);
  });

  it('builds compare pairs from top peers and renders check-by-check rows', () => {
    const a = listing('alpha', scored('strong', 88, 'pass'));
    const b = listing('beta', scored('good', 70, 'warn'));
    const c = listing('gamma', scored('caution', 55, 'pass'));
    expect(isCompareIndexable(a, b)).toBe(true);
    const pairs = buildComparePairs([a, b, c], { peerLimit: 10, softCap: 100 });
    expect(pairs.some((p) => p.a === 'alpha' && p.b === 'beta')).toBe(true);

    const html = renderIsSafePage('https://aiskimo.com', a, [a, b, c]);
    expect(html).toContain('noindex');
    expect(html).toContain('rel="canonical" href="https://aiskimo.com/tools/alpha/safety"');
    expect(html).toContain('Is alpha safe?');
    expect(html).toContain('/tools/alpha/safety');

    const compare = renderComparePage('https://aiskimo.com', a, b, [a, b, c]);
    expect(compare).toContain('alpha vs beta');
    expect(compare).toContain('Check by check');
    expect(compare).toContain('Security');

    expect(permissionTagsForListing(b)).toContain('shell');
    const counts = countScalePages([a, b, c], ['mcp']);
    expect(counts.isSafe).toBe(0);
    expect(counts.compare).toBeGreaterThan(0);
  });
});
