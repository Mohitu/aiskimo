/**
 * Round 16: Trust credibility, advisories incomplete handling, findings collapse,
 * dangling clip words, and mosaic dense short-tile sizing.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  TRUST_SECURITY_FAIL_PENALTY,
  TRUST_SECURITY_WARN_PENALTY,
  buildDualReport,
  pointsForStatus,
} from '@/domain/trust/aggregate';
import {
  checkKnownVulnerabilities,
  fetchAdvisoriesWithRetry,
} from '@/domain/trust/checks';
import type { CheckResult } from '@/domain/trust/types';
import { TRUST_CHECK_VERSION } from '@/domain/trust/types';
import { clipAtWord, renderDirectory, renderMethodology, topFindings } from '@/ssr/pages';
import { mosaicLayoutForRank, sortByTrustScore } from './mosaic';
import type { Listing } from './types';

function check(
  id: CheckResult['id'],
  pillar: CheckResult['pillar'],
  status: CheckResult['status'],
  maxPoints: number,
  summary?: string,
): CheckResult {
  const text = summary ?? status;
  const { points, scoringNote } = pointsForStatus(status, maxPoints);
  return {
    id,
    pillar,
    status,
    summary: text,
    evidence: status === 'unknown' && /not completed/i.test(text) ? { incomplete: true } : {},
    points: status === 'skip' || status === 'unknown' ? 0 : points,
    maxPoints,
    scoringNote,
  };
}

function listingFromChecks(slug: string, checks: CheckResult[]): Listing {
  const trust = buildDualReport(checks, '2026-06-01T00:00:00.000Z');
  return {
    id: slug,
    slug,
    name: slug,
    description: 'Tool description long enough to exercise clipping to a dangling preposition.',
    url: `https://${slug}.example`,
    kind: 'tool',
    categories: ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${slug}.example`,
    trust,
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

describe('Round 16 Trust credibility', () => {
  it('publishes Trust credibility rules (superseded by later soft-cap versions)', () => {
    expect(TRUST_CHECK_VERSION).toMatch(/^0\.[345]\.0$/);
    const html = renderMethodology('https://aiskimo.com', 'changelog');
    expect(html).toMatch(/Trust Score of 100 requires|soft-cap Trust|serious FAIL/);
  });

  it('never awards Trust 100 with incomplete coverage or security warnings', () => {
    const clean = buildDualReport([...fullSecurityPass, ...fullTrustPass]);
    expect(clean.trust.score).toBe(100);

    const partial = buildDualReport([
      check('transport_security', 'security', 'pass', 10),
      check('authentication', 'security', 'unknown', 20),
      check('permissions', 'security', 'pass', 20),
      check('known_vulnerabilities', 'security', 'pass', 25),
      check('dependencies_integrity', 'security', 'pass', 10),
      check('maintenance', 'security', 'pass', 10),
      check('web_security_config', 'security', 'pass', 5),
      ...fullTrustPass,
    ]);
    expect(partial.coverage).toBeLessThan(100);
    // v0.4: incomplete soft-caps at 90; must not multiply Trust down to coverage%.
    expect(partial.trust.score).toBeLessThanOrEqual(90);
    expect(partial.trust.score).toBeGreaterThan(partial.coverage);
    expect(partial.trust.score).toBeLessThan(100);

    const warned = buildDualReport([
      ...fullSecurityPass.map((c) =>
        c.id === 'web_security_config' ? { ...c, status: 'warn' as const, points: 3, summary: 'warn' } : c,
      ),
      ...fullTrustPass,
    ]);
    // rebuild properly
    const warnedReport = buildDualReport([
      check('transport_security', 'security', 'pass', 10),
      check('authentication', 'security', 'pass', 20),
      check('permissions', 'security', 'pass', 20),
      check('known_vulnerabilities', 'security', 'pass', 25),
      check('dependencies_integrity', 'security', 'pass', 10),
      check('maintenance', 'security', 'pass', 10),
      check('web_security_config', 'security', 'warn', 5),
      ...fullTrustPass,
    ]);
    expect(warnedReport.trust.score).toBe(100 - TRUST_SECURITY_WARN_PENALTY);
    void warned;

    const failedChecks: CheckResult[] = [
      check('transport_security', 'security', 'pass', 10),
      check('authentication', 'security', 'pass', 20),
      check('permissions', 'security', 'pass', 20),
      {
        ...check('known_vulnerabilities', 'security', 'fail', 25),
        summary: 'Critical advisory present',
        evidence: { critical: true, items: [{ id: 'GHSA-x', severity: 'critical' }] },
      },
      check('dependencies_integrity', 'security', 'pass', 10),
      check('maintenance', 'security', 'pass', 10),
      check('web_security_config', 'security', 'pass', 5),
      ...fullTrustPass,
    ];
    const failed = buildDualReport(failedChecks);
    expect(failed.trust.score).toBe(100 - TRUST_SECURITY_FAIL_PENALTY);
  });

  it('breaks ranking ties on Security then coverage', () => {
    const a = listingFromChecks('aaa', [...fullSecurityPass, ...fullTrustPass]);
    const b = listingFromChecks('bbb', [
      check('transport_security', 'security', 'pass', 10),
      check('authentication', 'security', 'pass', 20),
      check('permissions', 'security', 'pass', 20),
      check('known_vulnerabilities', 'security', 'pass', 25),
      check('dependencies_integrity', 'security', 'pass', 10),
      check('maintenance', 'security', 'pass', 10),
      check('web_security_config', 'security', 'warn', 5),
      ...fullTrustPass,
    ]);
    // Force equal Trust by editing after build (simulates tie on Trust)
    a.trust!.trust.score = 80;
    b.trust!.trust.score = 80;
    a.trust!.security.score = 70;
    b.trust!.security.score = 90;
    a.trust!.coverage = 80;
    b.trust!.coverage = 80;
    expect(sortByTrustScore([a, b]).map((l) => l.slug)).toEqual(['bbb', 'aaa']);

    a.trust!.security.score = 90;
    b.trust!.security.score = 90;
    a.trust!.coverage = 70;
    b.trust!.coverage = 95;
    expect(sortByTrustScore([a, b]).map((l) => l.slug)).toEqual(['bbb', 'aaa']);
  });
});

describe('Round 16 advisories + findings', () => {
  it('treats HTTP 429 as incomplete unknown, not a tile finding', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      return new Response('rate limited', { status: 429 });
    });
    const result = await checkKnownVulnerabilities(
      { url: 'https://example.com', kind: 'tool', githubUrl: 'https://github.com/acme/tool' },
      { fetch: fetchMock as unknown as typeof fetch },
    );
    expect(result.status).toBe('unknown');
    expect(result.summary).toBe('Advisories check not completed.');
    expect(result.evidence.incomplete).toBe(true);
    expect(result.summary).not.toMatch(/429/);
    expect(calls).toBeGreaterThanOrEqual(3); // retries

    const listing = listingFromChecks('ratey', [
      ...fullSecurityPass.filter((c) => c.id !== 'known_vulnerabilities'),
      result,
      ...fullTrustPass,
    ]);
    const findings = topFindings(listing, 3);
    expect(findings.every((f) => !/429|rate limit|not completed/i.test(f.summary))).toBe(true);
    expect(findings.every((f) => f.status !== 'unknown')).toBe(true);
  });

  it('retries advisories on 429 then succeeds', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      if (calls < 3) return new Response('nope', { status: 429 });
      return new Response('[]', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    const res = await fetchAdvisoriesWithRetry(
      { fetch: fetchMock as unknown as typeof fetch },
      'https://api.github.com/repos/acme/tool/security-advisories',
      { attempts: 3, baseDelayMs: 1 },
    );
    expect(res?.ok).toBe(true);
    expect(calls).toBe(3);
  });

  it('collapses generic findings to the most distinctive one or two', () => {
    const listing = listingFromChecks('noisy', [
      check('transport_security', 'security', 'pass', 10, 'HTTPS is enforced on the public site.'),
      check('web_security_config', 'security', 'warn', 5, 'HSTS missing on apex.'),
      check('authentication', 'security', 'pass', 20, 'Login forms observed.'),
      check(
        'known_vulnerabilities',
        'security',
        'unknown',
        25,
        'Advisories check not completed.',
      ),
      check('privacy_policy', 'trust', 'pass', 15, 'Privacy policy found.'),
    ]);
    const findings = topFindings(listing, 2);
    expect(findings.length).toBeLessThanOrEqual(2);
    expect(findings[0]!.status).toBe('warn');
    expect(findings.some((f) => /HSTS/i.test(f.summary))).toBe(true);
    expect(findings.every((f) => f.status !== 'unknown')).toBe(true);
  });
});

describe('Round 16 polish + mosaic sizing', () => {
  it('avoids dangling function words before ellipsis', () => {
    expect(clipAtWord('Ready to ship agents to production tomorrow', 22)).not.toMatch(/\bto…$/);
    expect(clipAtWord('Built for teams and enterprises worldwide', 24)).not.toMatch(/\band…$/);
  });

  it('uses the v3 12-column mosaic and directory list tiles', () => {
    expect(mosaicLayoutForRank(1, 0)).toMatchObject({ size: 'large', cols: 2, rows: 2 });
    expect(mosaicLayoutForRank(2, 1)).toMatchObject({ size: 'wide', cols: 2, rows: 1 });
    expect(mosaicLayoutForRank(3, 2)).toMatchObject({ size: 'wide', cols: 2, rows: 1 });
    const html = renderDirectory('https://aiskimo.com', [], { page: 1, total: 0 });
    expect(html).toContain('repeat(12,minmax(0,1fr))');
    expect(html).toContain('minmax(260px');
    expect(html).toContain('.tile');
    expect(html).toContain('letter-spacing:-.048em');
    expect(html).toContain('text-wrap:balance');
  });
});
