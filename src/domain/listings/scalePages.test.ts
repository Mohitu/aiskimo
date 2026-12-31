import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  buildComparePairs,
  COMPARE_PER_LISTING_CAP,
  comparePath,
  countScalePages,
  isAllowedComparePair,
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
        summary:
          permStatus === 'pass'
            ? 'No risky tools declared.'
            : 'MCP manifest declares shell tool.',
        evidence:
          permStatus === 'pass'
            ? { risky: [], toolNames: [] }
            : { risky: ['shell'], toolNames: ['shell_exec'] },
        points: permStatus === 'pass' ? 20 : 10,
        maxPoints: 20,
        scoringNote: permStatus,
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

describe('scale sitemap entries', () => {
  it('omits consolidated is-safe URLs and keeps capped compare pairs', async () => {
    const { scaleSitemapEntries } = await import('./scalePages');
    const a = listing('alpha', scored('strong', 88, 'pass'));
    const b = listing('beta', scored('good', 70, 'warn'));
    const thin = listing('thin');
    const urls = scaleSitemapEntries('https://aiskimo.com', [a, b, thin], ['mcp']).map(
      (u) => u.loc,
    );
    expect(urls).not.toContain('https://aiskimo.com/is-alpha-safe');
    expect(urls).not.toContain('https://aiskimo.com/is-thin-safe');
    expect(urls.some((u) => u.includes('/compare/alpha-vs-beta'))).toBe(true);
  });
});

describe('scale indexability', () => {
  it('never indexes is-safe pages (consolidate to safety URL)', () => {
    const thin = listing('thin');
    expect(isSafeFactCount(thin)).toBeLessThan(SCALE_MIN_FACTS);
    expect(isIsSafeIndexable(thin)).toBe(false);

    const rich = listing('rich', scored('good', 72));
    expect(isSafeFactCount(rich)).toBeGreaterThanOrEqual(SCALE_MIN_FACTS);
    expect(isIsSafeIndexable(rich)).toBe(false);
  });

  it('requires check-level differences and meaningful categories for compare', () => {
    const a = listing('alpha', scored('strong', 88, 'pass'));
    const b = listing('beta', scored('good', 70, 'warn'));
    const same = listing('gamma', scored('caution', 55, 'pass'));
    expect(isCompareIndexable(a, b)).toBe(true);
    expect(isCompareIndexable(a, same)).toBe(false); // same permission status

    const pool = [a, b, same];
    const pairs = buildComparePairs(pool, { peerLimit: 10, softCap: 100 });
    expect(pairs.some((p) => p.a === 'alpha' && p.b === 'beta')).toBe(true);
    expect(isAllowedComparePair(a, b, pool)).toBe(true);

    const html = renderIsSafePage('https://aiskimo.com', a, pool);
    expect(html).toContain('noindex');
    expect(html).toContain('rel="canonical" href="https://aiskimo.com/tools/alpha/safety"');
    expect(html).toContain('Is alpha safe?');
    expect(html).toContain('/tools/alpha/safety');
    expect(html).toContain('/compare/alpha-vs-beta');
    expect(html).not.toContain('/compare/alpha-vs-gamma');

    const compare = renderComparePage('https://aiskimo.com', a, b, pool);
    expect(compare).toContain('alpha vs beta');
    expect(compare).toContain('Check by check');
    expect(compare).toContain('Security');

    expect(permissionTagsForListing(b)).toContain('shell');
    const counts = countScalePages([a, b, same], ['mcp']);
    expect(counts.isSafe).toBe(0);
    expect(counts.compare).toBeGreaterThan(0);
  });

  it('caps compare pairs per listing and caches the allowed set', () => {
    const hub = listing('hub', scored('strong', 95, 'pass'));
    const peers = Array.from({ length: 40 }, (_, i) =>
      listing(`peer-${i}`, scored(i % 2 === 0 ? 'good' : 'caution', 50 + (i % 40), 'warn')),
    );
    const pool = [hub, ...peers];
    const pairs = buildComparePairs(pool, { peerLimit: 30, softCap: 800, perListingCap: 20 });
    const hubCount = pairs.filter((p) => p.a === 'hub' || p.b === 'hub').length;
    expect(hubCount).toBeLessThanOrEqual(COMPARE_PER_LISTING_CAP);
    expect(hubCount).toBe(20);
    // Second call against the same pool array must reuse the WeakMap cache.
    const again = buildComparePairs(pool, { peerLimit: 30, softCap: 800, perListingCap: 20 });
    expect(again).toBe(pairs);
  });

  it('uses singular MCP server copy on permission hubs', async () => {
    const { renderCategoryPermissionsPage } = await import('@/ssr/pages');
    const a = listing('alpha', scored('strong', 88));
    const pool = [a, listing('beta', scored('good', 70)), listing('gamma', scored('caution', 55))];
    while (pool.length < 6) {
      const i = pool.length;
      pool.push(listing(`hub-${i}`, scored('good', 60 + i)));
    }
    const html = renderCategoryPermissionsPage('https://aiskimo.com', 'mcp', pool);
    expect(html).toContain('MCP server permissions');
    expect(html).not.toContain('MCP servers permissions');
    expect(html).toMatch(/\d+ MCP server listings? with permission-check evidence/);
    expect(html).not.toContain('MCP servers listings');
    expect(html).toContain('Related tags:');
    expect(html).toContain('/permissions/shell');
  });
});
