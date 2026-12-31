/**
 * Round 17: Trust v0.4 soft-caps, High concern requires FAIL, 429 display,
 * mosaic Cache API helper, SEO title/page invariants.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  TRUST_INCOMPLETE_CAP,
  TRUST_SECURITY_FAIL_PENALTY,
  TRUST_SECURITY_FLOOR_GAP,
  buildDualReport,
  combineLabel,
  pointsForStatus,
} from '@/domain/trust/aggregate';
import { checkKnownVulnerabilities, fetchAdvisoriesWithRetry } from '@/domain/trust/checks';
import type { CheckResult } from '@/domain/trust/types';
import { TRUST_CHECK_VERSION, labelText } from '@/domain/trust/types';
import {
  displayCheckSummary,
  mosaicGrid,
  renderBuiltWith,
  renderCategory,
  renderDirectory,
  renderMethodology,
  renderUseTag,
} from '@/ssr/pages';
import { isLlmsFullPageInRange } from './llmsTxt';
import { getCachedMosaicHtml, mosaicCacheBucket } from './mosaicCache';
import { listingSitemapEntries } from './sitemap';
import { USE_TAG_INDEX_MIN, isUseTagIndexable } from './useTags';
import type { Listing } from './types';

function check(
  id: CheckResult['id'],
  pillar: CheckResult['pillar'],
  status: CheckResult['status'],
  maxPoints: number,
  summary?: string,
  evidence: Record<string, unknown> = {},
): CheckResult {
  const text = summary ?? status;
  const { points, scoringNote } = pointsForStatus(status, maxPoints);
  return {
    id,
    pillar,
    status,
    summary: text,
    evidence,
    points: status === 'skip' || status === 'unknown' ? 0 : points,
    maxPoints,
    scoringNote,
  };
}

const fullSecurityPass: CheckResult[] = [
  check('transport_security', 'security', 'pass', 10),
  check('authentication', 'security', 'pass', 20),
  check('permissions', 'security', 'pass', 20),
  check('known_vulnerabilities', 'security', 'pass', 25),
  check('dependencies_integrity', 'security', 'pass', 10),
  check('maintenance', 'security', 'pass', 10),
  check('web_security_config', 'security', 'pass', 5),
];

const fullTrustPass: CheckResult[] = [
  check('publisher_identity', 'trust', 'pass', 20),
  check('privacy_policy', 'trust', 'pass', 15),
  check('data_retention', 'trust', 'pass', 20),
  check('training_sharing', 'trust', 'pass', 20),
  check('security_disclosure', 'trust', 'pass', 15),
  check('ownership_transparency', 'trust', 'pass', 10),
];

describe('Round 17 Trust v0.4', () => {
  it('publishes methodology soft-cap rules (v0.4+)', () => {
    expect(TRUST_CHECK_VERSION).toMatch(/^0\.[45]\.0$/);
    const html = renderMethodology('https://aiskimo.com', 'changelog');
    expect(html).toMatch(/soft-cap Trust|serious FAIL/);
    expect(labelText('insufficient_evidence')).toBe('Limited evidence');
  });

  it('never lets a 429/incomplete check drag Trust below the coverage soft-cap', async () => {
    const fetchMock = vi.fn(async () => new Response('rate limited', { status: 429 }));
    const incomplete = await checkKnownVulnerabilities(
      { url: 'https://example.com', kind: 'tool', githubUrl: 'https://github.com/acme/tool' },
      { fetch: fetchMock as unknown as typeof fetch },
    );
    expect(incomplete.status).toBe('unknown');
    expect(incomplete.evidence.incomplete).toBe(true);

    const report = buildDualReport([
      ...fullSecurityPass.filter((c) => c.id !== 'known_vulnerabilities'),
      incomplete,
      ...fullTrustPass,
    ]);
    expect(report.coverage).toBeLessThan(100);
    expect(report.trust.score).toBeLessThanOrEqual(TRUST_INCOMPLETE_CAP);
    expect(report.trust.score).toBeGreaterThanOrEqual(TRUST_INCOMPLETE_CAP - 5);
    // Must not multiply toward zero the way v0.3 did.
    expect(report.trust.score).toBeGreaterThan(70);
    expect(report.label).not.toBe('high_concern');
  });

  it('keeps Trust near Security without a FAIL, and High concern requires FAIL', () => {
    const warned = buildDualReport([
      check('transport_security', 'security', 'pass', 10),
      check('authentication', 'security', 'pass', 20),
      check('permissions', 'security', 'pass', 20),
      check('known_vulnerabilities', 'security', 'pass', 25),
      check('dependencies_integrity', 'security', 'pass', 10),
      check('maintenance', 'security', 'pass', 10),
      check('web_security_config', 'security', 'warn', 5),
      ...fullTrustPass,
    ]);
    expect(warned.security.score).toBeGreaterThanOrEqual(90);
    expect(warned.trust.score).toBeGreaterThanOrEqual(
      (warned.security.score ?? 0) - TRUST_SECURITY_FLOOR_GAP,
    );
    expect(warned.label).not.toBe('high_concern');

    const failed = buildDualReport([
      check('transport_security', 'security', 'pass', 10),
      check('authentication', 'security', 'pass', 20),
      check('permissions', 'security', 'pass', 20),
      check(
        'known_vulnerabilities',
        'security',
        'fail',
        25,
        'Critical advisory present',
        { critical: true, items: [{ id: 'GHSA-x', severity: 'critical' }] },
      ),
      check('dependencies_integrity', 'security', 'pass', 10),
      check('maintenance', 'security', 'pass', 10),
      check('web_security_config', 'security', 'pass', 5),
      ...fullTrustPass,
    ]);
    expect(failed.trust.score).toBe(100 - TRUST_SECURITY_FAIL_PENALTY);
    expect(failed.label).toBe('high_concern');
    expect(combineLabel(failed.security, failed.trust, failed.checks)).toBe('high_concern');

    const lowCoverage = buildDualReport([
      check('transport_security', 'security', 'pass', 10),
      check('authentication', 'security', 'unknown', 40, 'Advisories check not completed.', {
        incomplete: true,
      }),
      check('web_security_config', 'security', 'pass', 5),
      ...fullTrustPass,
    ]);
    expect(lowCoverage.label).toBe('insufficient_evidence');
    expect(lowCoverage.labelText).toBe('Limited evidence');
  });

  it('renders stored 429 summaries as Check not completed', () => {
    const c = check(
      'known_vulnerabilities',
      'security',
      'unknown',
      25,
      'GitHub API returned 429',
      { status: 429 },
    );
    expect(displayCheckSummary(c)).toMatch(/Check not completed/);
    const c2 = check('maintenance', 'security', 'unknown', 10, 'status 429 from upstream');
    expect(displayCheckSummary(c2)).toMatch(/Check not completed \(rate limited\)/);
  });

  it('sends Bearer GITHUB_TOKEN on advisories requests when present', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer test-token');
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const res = await fetchAdvisoriesWithRetry(
      { fetch: fetchMock as unknown as typeof fetch, githubToken: 'test-token' },
      'https://api.github.com/repos/acme/tool/security-advisories',
      { attempts: 1, baseDelayMs: 1 },
    );
    expect(res?.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });
});

describe('Round 17 mosaic cache + SEO', () => {
  it('caches mosaic HTML via Cache API helper without throwing', async () => {
    const store = new Map<string, Response>();
    const cache = {
      async match(req: RequestInfo) {
        const url = typeof req === 'string' ? req : req.url;
        return store.get(url);
      },
      async put(req: RequestInfo, res: Response) {
        const url = typeof req === 'string' ? req : req.url;
        store.set(url, res);
      },
    };
    let builds = 0;
    const html1 = await getCachedMosaicHtml(cache, `t:${mosaicCacheBucket()}`, () => {
      builds += 1;
      return mosaicGrid([], 'https://aiskimo.com');
    });
    const html2 = await getCachedMosaicHtml(cache, `t:${mosaicCacheBucket()}`, () => {
      builds += 1;
      return 'SHOULD_NOT_BUILD';
    });
    expect(html1).toContain('No listings');
    expect(html2).toBe(html1);
    expect(builds).toBe(1);
  });

  it('keeps Page N on pagination page 2+ and omits it on page 1', () => {
    expect(renderDirectory('https://aiskimo.com', [], { page: 1, total: 0 })).toContain(
      '<title>AI tool directory | AIskimo</title>',
    );
    expect(renderDirectory('https://aiskimo.com', [], { page: 2, total: 200 })).toContain(
      'page 2 | AIskimo',
    );
    expect(renderCategory('https://aiskimo.com', 'saas', [], { page: 2, total: 200 })).toContain(
      'page 2 | AIskimo',
    );
    expect(renderBuiltWith('https://aiskimo.com', 'openai', [], { page: 2, total: 200 })).toContain(
      'page 2 | AIskimo',
    );
    expect(
      renderUseTag('https://aiskimo.com', 'programming', [], { page: 1, total: 0, noindex: true }),
    ).toMatch(/<title>AI tools for programming \| AIskimo<\/title>/);
  });

  it('404s out-of-range llms-full pages and noindexes thin /use tags', () => {
    expect(isLlmsFullPageInRange(100, 1)).toBe(true);
    expect(isLlmsFullPageInRange(100, 2)).toBe(false);
    expect(isLlmsFullPageInRange(2500, 2)).toBe(true);
    expect(isLlmsFullPageInRange(2500, 3)).toBe(false);
    expect(USE_TAG_INDEX_MIN).toBe(3);

    const thin: Listing[] = Array.from({ length: 5 }, (_, i) => ({
      id: `t${i}`,
      slug: `tool-${i}`,
      name: `Tool ${i}`,
      description: 'A coding assistant for developers.',
      url: `https://t${i}.example`,
      kind: 'tool',
      categories: ['coding'],
      builtWith: [],
      submittedBy: 'seed',
      status: 'published',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
      host: `t${i}.example`,
    }));
    expect(isUseTagIndexable(thin, 'programming')).toBe(false);
    thin.push({
      ...thin[0]!,
      id: 't5',
      slug: 'tool-5',
      name: 'Tool 5',
      host: 't5.example',
      trust: buildDualReport([...fullSecurityPass, ...fullTrustPass], '2026-06-01T00:00:00.000Z'),
    });
    // Still thin: need ≥3 scanned with sufficient evidence on page 1.
    expect(isUseTagIndexable(thin, 'programming')).toBe(false);
    thin.push(
      {
        ...thin[0]!,
        id: 't6',
        slug: 'tool-6',
        name: 'Tool 6',
        host: 't6.example',
        trust: buildDualReport([...fullSecurityPass, ...fullTrustPass], '2026-06-01T00:00:00.000Z'),
      },
      {
        ...thin[0]!,
        id: 't7',
        slug: 'tool-7',
        name: 'Tool 7',
        host: 't7.example',
        trust: buildDualReport([...fullSecurityPass, ...fullTrustPass], '2026-06-01T00:00:00.000Z'),
      },
    );
    expect(isUseTagIndexable(thin, 'programming')).toBe(true);
  });

  it('includes archive and built-with pagination URLs in the sitemap', () => {
    const listings: Listing[] = Array.from({ length: 120 }, (_, i) => ({
      id: `b${i}`,
      slug: `built-${i}`,
      name: `Built ${i}`,
      description: 'Tool description long enough for sitemap tests on AIskimo.',
      url: `https://b${i}.example`,
      kind: 'tool',
      categories: ['saas'],
      builtWith: ['openai'],
      submittedBy: 'seed',
      status: 'published',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
      host: `b${i}.example`,
      trust: buildDualReport([...fullSecurityPass, ...fullTrustPass], '2026-06-01T00:00:00.000Z'),
    }));
    const locs = listingSitemapEntries('https://aiskimo.com', listings, ['saas'], {
      archiveCounts: { agents: 80, feed: 50 },
    }).map((e) => e.loc);
    expect(locs).toContain('https://aiskimo.com/built-with/openai');
    expect(locs).toContain('https://aiskimo.com/built-with/openai/page/2');
    expect(locs).toContain('https://aiskimo.com/archive/agents');
    expect(locs).toContain('https://aiskimo.com/archive/agents/page/2');
    expect(locs).toContain('https://aiskimo.com/archive/feed/page/2');
    // Do not emit archive pages beyond real totals (80 agents → 2 pages at size 40).
    expect(locs).not.toContain('https://aiskimo.com/archive/agents/page/3');
  });
});
