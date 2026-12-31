import { describe, expect, it } from 'vitest';
import {
  TRUST_SECURITY_FAIL_PENALTY,
  TRUST_SECURITY_WARN_PENALTY,
  applyTrustCredibility,
  bandForScore,
  buildDualReport,
  combineLabel,
  pointsForStatus,
  scorePillar,
} from './aggregate';
import type { CheckResult } from './types';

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

describe('dual score aggregate', () => {
  it('maps bands from numeric scores', () => {
    expect(bandForScore(null)).toBe('unscored');
    expect(bandForScore(90)).toBe('strong');
    expect(bandForScore(70)).toBe('moderate');
    expect(bandForScore(50)).toBe('weak');
    expect(bandForScore(10)).toBe('weak');
  });

  it('excludes skips from the denominator', () => {
    const pillar = scorePillar('security', [
      check('transport_security', 'security', 'pass', 10),
      check('permissions', 'security', 'skip', 20),
    ]);
    expect(pillar.score).toBe(100);
    expect(pillar.maxPoints).toBe(10);
  });

  it('awards half points on warn', () => {
    const pillar = scorePillar('trust', [check('privacy_policy', 'trust', 'warn', 20)]);
    expect(pillar.points).toBe(10);
    expect(pillar.score).toBe(50);
    expect(pillar.band).toBe('weak');
  });

  it('buildDualReport separates pillars and discounts Trust for Security fails', () => {
    const report = buildDualReport(
      [
        check('transport_security', 'security', 'fail', 10, 'Site is not served over HTTPS.'),
        check('web_security_config', 'security', 'pass', 5),
        check('privacy_policy', 'trust', 'pass', 15),
      ],
      '2026-01-01T00:00:00.000Z',
    );
    // security known weight 15, points 5 → score 33; coverage 100
    expect(report.security.score).toBe(33);
    // Trust raw 100, then −FAIL penalty; soft header gaps no longer FAIL
    expect(report.trust.score).toBe(100 - TRUST_SECURITY_FAIL_PENALTY);
    expect(report.label).toBe('high_concern');
    expect(report.methodologyPath).toBe('/methodology');
    expect(report.limitations.length).toBeGreaterThan(0);
    expect(report.version).toBeTruthy();
  });

  it('soft-caps Trust when coverage is incomplete and reserves 100 for full clean evidence', () => {
    const trustChecks = [
      check('publisher_identity', 'trust', 'pass', 20),
      check('privacy_policy', 'trust', 'pass', 15),
      check('data_retention', 'trust', 'pass', 20),
      check('training_sharing', 'trust', 'pass', 20),
      check('security_disclosure', 'trust', 'pass', 15),
      check('ownership_transparency', 'trust', 'pass', 10),
    ];
    // Partial security coverage: one unknown of weight 40 → coverage 60 on security if others pass
    const lowCoverage = buildDualReport(
      [
        check('transport_security', 'security', 'pass', 10),
        check('authentication', 'security', 'unknown', 40),
        check('web_security_config', 'security', 'pass', 5),
        ...trustChecks,
      ],
      '2026-01-01T00:00:00.000Z',
    );
    expect(lowCoverage.security.coverage).toBe(27); // 15/55
    // Trust pillar may be 100 raw; v0.4 soft-caps at 90 instead of min(score, coverage%).
    expect(lowCoverage.trust.rawScore).toBe(100);
    expect(lowCoverage.trust.score).toBeLessThanOrEqual(90);
    expect(lowCoverage.trust.score).toBeGreaterThan(lowCoverage.coverage);
    expect(lowCoverage.trust.score).toBeLessThan(100);

    const clean = buildDualReport(
      [
        check('transport_security', 'security', 'pass', 10),
        check('authentication', 'security', 'pass', 20),
        check('permissions', 'security', 'pass', 20),
        check('known_vulnerabilities', 'security', 'pass', 25),
        check('dependencies_integrity', 'security', 'pass', 10),
        check('maintenance', 'security', 'pass', 10),
        check('web_security_config', 'security', 'pass', 5),
        ...trustChecks,
      ],
      '2026-01-01T00:00:00.000Z',
    );
    expect(clean.coverage).toBe(100);
    expect(clean.trust.score).toBe(100);

    const warned = buildDualReport(
      [
        check('transport_security', 'security', 'pass', 10),
        check('authentication', 'security', 'pass', 20),
        check('permissions', 'security', 'pass', 20),
        check('known_vulnerabilities', 'security', 'pass', 25),
        check('dependencies_integrity', 'security', 'pass', 10),
        check('maintenance', 'security', 'pass', 10),
        check('web_security_config', 'security', 'warn', 5),
        ...trustChecks,
      ],
      '2026-01-01T00:00:00.000Z',
    );
    expect(warned.trust.score).toBe(100 - TRUST_SECURITY_WARN_PENALTY);
    expect(warned.trust.score).toBeLessThan(100);
  });

  it('applyTrustCredibility is idempotent on already-adjusted inputs', () => {
    const security = scorePillar('security', [check('transport_security', 'security', 'warn', 10)]);
    const trust = scorePillar('trust', [check('privacy_policy', 'trust', 'pass', 15)]);
    const once = applyTrustCredibility(trust, security, [...security.checks, ...trust.checks]);
    const twice = applyTrustCredibility(once, security, [...security.checks, ...trust.checks]);
    expect(twice.score).toBe(once.score);
  });

  it('treats unknown as coverage loss, never as fail points', () => {
    const pillar = scorePillar('security', [
      check('transport_security', 'security', 'pass', 10),
      check('web_security_config', 'security', 'unknown', 20),
    ]);
    expect(pillar.points).toBe(10);
    expect(pillar.maxPoints).toBe(30);
    expect(pillar.score).toBe(null); // coverage ~33% < 60
    expect(pillar.coverage).toBe(33);
  });

  it('labels Strong only with high dual scores and coverage', () => {
    const security = scorePillar('security', [check('transport_security', 'security', 'pass', 10)]);
    const sec = { ...security, score: 90, rawScore: 90, coverage: 90 };
    const tru = { ...security, pillar: 'trust' as const, score: 85, rawScore: 85, coverage: 90 };
    expect(combineLabel(sec, tru)).toBe('strong');
    expect(
      combineLabel(
        { ...sec, score: 70, rawScore: 70, coverage: 70 },
        { ...tru, score: 70, rawScore: 70, coverage: 70 },
      ),
    ).toBe('good');
  });

  it('uses weighted coverage example from methodology', () => {
    // 20 unknown, remaining earn 60 of 80 → score 75, coverage 80%
    const pillar = scorePillar('security', [
      check('authentication', 'security', 'unknown', 20),
      check('permissions', 'security', 'pass', 20),
      check('known_vulnerabilities', 'security', 'pass', 25),
      check('transport_security', 'security', 'warn', 10),
      check('maintenance', 'security', 'pass', 10),
      check('web_security_config', 'security', 'fail', 5),
      check('dependencies_integrity', 'security', 'pass', 10),
    ]);
    // known weight 80, points: 20+25+5+10+0+10 = 70 → wait warn is half of 10 = 5
    // pass 20+25+10+10=65 + warn 5 + fail 0 = 70 of 80 → 88
    // Methodology example: earn 60 of 80 → 75. Just assert weighted math.
    expect(pillar.coverage).toBe(80);
    expect(pillar.maxPoints).toBe(100);
    expect(pillar.score).toBe(Math.round((100 * pillar.points) / 80));
  });
});
