import { describe, expect, it } from 'vitest';
import {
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
): CheckResult {
  const { points, scoringNote } = pointsForStatus(status, maxPoints);
  return {
    id,
    pillar,
    status,
    summary: status,
    evidence: {},
    points: status === 'skip' ? 0 : points,
    maxPoints,
    scoringNote,
  };
}

describe('dual score aggregate', () => {
  it('maps bands from numeric scores', () => {
    expect(bandForScore(null)).toBe('unscored');
    expect(bandForScore(90)).toBe('strong');
    expect(bandForScore(50)).toBe('moderate');
    expect(bandForScore(10)).toBe('weak');
  });

  it('excludes skips from the denominator', () => {
    const pillar = scorePillar('security', [
      check('https_tls', 'security', 'pass', 20),
      check('mcp_permissions', 'security', 'skip', 15),
    ]);
    expect(pillar.score).toBe(100);
    expect(pillar.maxPoints).toBe(20);
  });

  it('awards half points on warn', () => {
    const pillar = scorePillar('trust', [check('privacy_policy', 'trust', 'warn', 20)]);
    expect(pillar.points).toBe(10);
    expect(pillar.score).toBe(50);
    expect(pillar.band).toBe('moderate');
  });

  it('buildDualReport separates pillars', () => {
    const report = buildDualReport(
      [
        check('https_tls', 'security', 'pass', 20),
        check('security_headers', 'security', 'fail', 20),
        check('privacy_policy', 'trust', 'pass', 20),
      ],
      '2026-01-01T00:00:00.000Z',
    );
    expect(report.security.score).toBe(50);
    expect(report.trust.score).toBe(100);
    expect(report.methodologyPath).toBe('/methodology');
    expect(report.limitations.length).toBeGreaterThan(0);
    expect(report.version).toBeTruthy();
  });

  it('treats unknown as coverage loss, never as fail points', () => {
    const pillar = scorePillar('security', [
      check('https_tls', 'security', 'pass', 10),
      check('security_headers', 'security', 'unknown', 20),
    ]);
    expect(pillar.points).toBe(10);
    expect(pillar.maxPoints).toBe(10);
    expect(pillar.score).toBe(null); // coverage 50% < 60
    expect(pillar.coverage).toBe(50);
  });

  it('labels Strong only with high dual scores and coverage', () => {
    const security = scorePillar('security', [check('https_tls', 'security', 'pass', 10)]);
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
});
