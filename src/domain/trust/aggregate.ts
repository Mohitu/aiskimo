import {
  DEFAULT_LIMITATIONS,
  STALE_AFTER_DAYS,
  TRUST_CHECK_VERSION,
  labelText,
  type CheckResult,
  type CheckStatus,
  type CombinedLabel,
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

function coverageOf(checks: CheckResult[]): number {
  const applicable = checks.filter((c) => c.status !== 'skip');
  if (applicable.length === 0) return 0;
  const known = applicable.filter((c) => c.status !== 'unknown');
  return Math.round((known.length / applicable.length) * 100);
}

export function scorePillar(pillar: ScorePillar, checks: CheckResult[]): PillarScore {
  const mine = checks.filter((c) => c.pillar === pillar);
  // Unknown and skip do not contribute to maxPoints / points.
  const scored = mine.filter((c) => c.status === 'pass' || c.status === 'warn' || c.status === 'fail');
  const points = scored.reduce((sum, c) => sum + c.points, 0);
  const maxPoints = scored.reduce((sum, c) => sum + c.maxPoints, 0);
  const rawScore = maxPoints === 0 ? null : Math.round((points / maxPoints) * 100);
  const coverage = coverageOf(mine);
  const score = coverage < 60 ? null : rawScore;
  const band = bandForScore(score);

  const failing = scored.filter((c) => c.status === 'fail').map((c) => c.id);
  const warning = scored.filter((c) => c.status === 'warn').map((c) => c.id);
  const unknown = mine.filter((c) => c.status === 'unknown').map((c) => c.id);

  let summary: string;
  if (coverage < 60) {
    summary = `Insufficient evidence (${coverage}% coverage). Unknown: ${unknown.join(', ') || 'n/a'}.`;
  } else if (score == null) {
    summary = `No ${pillar} checks produced a score.`;
  } else if (band === 'strong') {
    summary = `${pillar === 'security' ? 'Security' : 'Trust'} score ${score}/100 — automated checks look solid. Review evidence.`;
  } else if (band === 'moderate') {
    summary = `${pillar === 'security' ? 'Security' : 'Trust'} score ${score}/100 — warnings: ${warning.join(', ') || 'see breakdown'}.`;
  } else {
    summary = `${pillar === 'security' ? 'Security' : 'Trust'} score ${score}/100 — failed: ${failing.join(', ') || 'see breakdown'}.`;
  }

  return {
    pillar,
    score,
    rawScore,
    points,
    maxPoints,
    coverage,
    band,
    summary,
    checks: mine,
  };
}

export function combineLabel(
  security: PillarScore,
  trust: PillarScore,
  opts?: { hasScan?: boolean },
): CombinedLabel {
  if (opts?.hasScan === false) return 'not_checked';

  const coverage = Math.min(security.coverage, trust.coverage);
  const highWeightFails = [...security.checks, ...trust.checks].some(
    (c) =>
      c.status === 'fail' &&
      (c.id === 'exposed_secrets' ||
        c.id === 'known_vulnerabilities' ||
        c.id === 'mcp_permissions'),
  );
  const lowScore =
    coverage >= 60 &&
    ((security.rawScore != null && security.rawScore < 40) ||
      (trust.rawScore != null && trust.rawScore < 40));

  if (highWeightFails || lowScore) return 'high_concern';
  if (coverage < 60) return 'insufficient_evidence';

  const sec = security.score;
  const tru = trust.score;
  if (sec != null && tru != null && sec >= 80 && tru >= 80 && coverage >= 80) return 'strong';
  if (sec != null && tru != null && sec >= 65 && tru >= 65 && coverage >= 60) return 'good';
  return 'caution';
}

export function isStale(checkedAt: string, now = new Date()): boolean {
  const t = Date.parse(checkedAt);
  if (Number.isNaN(t)) return true;
  const ageMs = now.getTime() - t;
  return ageMs > STALE_AFTER_DAYS * 24 * 60 * 60 * 1000;
}

export function buildDualReport(
  checks: CheckResult[],
  checkedAt: string = new Date().toISOString(),
  opts?: { lastChangedAt?: string; lastAttemptAt?: string; scanFailed?: boolean; now?: Date },
): DualTrustReport {
  const security = scorePillar('security', checks);
  const trust = scorePillar('trust', checks);
  const label = combineLabel(security, trust, { hasScan: true });
  const coverage = Math.round((security.coverage + trust.coverage) / 2);
  const stale = isStale(checkedAt, opts?.now) || Boolean(opts?.scanFailed);

  return {
    security,
    trust,
    checks,
    label,
    labelText: labelText(label),
    coverage,
    stale,
    checkedAt,
    lastAttemptAt: opts?.lastAttemptAt ?? checkedAt,
    lastChangedAt: opts?.lastChangedAt ?? checkedAt,
    scanFailed: opts?.scanFailed,
    limitations: [...DEFAULT_LIMITATIONS],
    methodologyPath: '/methodology',
    version: TRUST_CHECK_VERSION,
  };
}

/** Points awarded from a check status against its max weight. */
export function pointsForStatus(
  status: CheckStatus,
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
    case 'unknown':
      return {
        points: 0,
        scoringNote: 'Unknown — fetch/check could not complete; not scored as Fail.',
      };
    case 'skip':
      return {
        points: 0,
        scoringNote: 'Skipped — not counted toward the pillar total.',
      };
  }
}
