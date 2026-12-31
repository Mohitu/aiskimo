import {
  DEFAULT_LIMITATIONS,
  TRUST_CHECK_VERSION,
  type CheckResult,
  type DualTrustReport,
  type PillarScore,
  type ScorePillar,
} from './types';

export function bandForScore(score: number | null): PillarScore['band'] {
  if (score == null) return 'unscored';
  if (score >= 75) return 'strong';
  if (score >= 45) return 'moderate';
  return 'weak';
}

export function scorePillar(pillar: ScorePillar, checks: CheckResult[]): PillarScore {
  const mine = checks.filter((c) => c.pillar === pillar);
  const applicable = mine.filter((c) => c.status !== 'skip');
  const points = applicable.reduce((sum, c) => sum + c.points, 0);
  const maxPoints = applicable.reduce((sum, c) => sum + c.maxPoints, 0);
  const score = maxPoints === 0 ? null : Math.round((points / maxPoints) * 100);
  const band = bandForScore(score);

  const failing = applicable.filter((c) => c.status === 'fail').map((c) => c.id);
  const warning = applicable.filter((c) => c.status === 'warn').map((c) => c.id);

  let summary: string;
  if (score == null) {
    summary = `No ${pillar} checks applied to this listing.`;
  } else if (band === 'strong') {
    summary = `${pillar === 'security' ? 'Security' : 'Trust'} score ${score}/100 — automated checks look solid. Review evidence.`;
  } else if (band === 'moderate') {
    summary = `${pillar === 'security' ? 'Security' : 'Trust'} score ${score}/100 — warnings: ${warning.join(', ') || 'see breakdown'}.`;
  } else {
    summary = `${pillar === 'security' ? 'Security' : 'Trust'} score ${score}/100 — failed: ${failing.join(', ') || 'see breakdown'}.`;
  }

  return { pillar, score, points, maxPoints, band, summary, checks: mine };
}

export function buildDualReport(
  checks: CheckResult[],
  checkedAt: string = new Date().toISOString(),
): DualTrustReport {
  return {
    security: scorePillar('security', checks),
    trust: scorePillar('trust', checks),
    checks,
    limitations: [...DEFAULT_LIMITATIONS],
    methodologyPath: '/methodology',
    checkedAt,
    version: TRUST_CHECK_VERSION,
  };
}

/** Points awarded from a check status against its max weight. */
export function pointsForStatus(
  status: CheckResult['status'],
  maxPoints: number,
): { points: number; scoringNote: string } {
  switch (status) {
    case 'pass':
      return { points: maxPoints, scoringNote: `Full ${maxPoints} points (pass).` };
    case 'warn':
      return {
        points: Math.round(maxPoints * 0.5),
        scoringNote: `Half credit (${Math.round(maxPoints * 0.5)}/${maxPoints}) for a warning.`,
      };
    case 'fail':
      return { points: 0, scoringNote: `0/${maxPoints} points (fail).` };
    case 'skip':
      return {
        points: 0,
        scoringNote: 'Skipped — not counted toward the pillar total.',
      };
  }
}
