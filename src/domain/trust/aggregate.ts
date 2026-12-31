/**
 * Dual-score aggregation — docs/methodology.md / methodology v0.4.
 *
 * Score = 100 × Σ(weight × value) / Σ(weights of known applicable)
 * Coverage = Σ(weights known) / Σ(weights all applicable)
 * Unknown / incomplete reduces coverage only; it must not tank Trust.
 */

import {
  type CheckResult,
  type CheckStatus,
  type CombinedLabel,
  type DualTrustReport,
  type PillarScore,
  type ScorePillar,
  DEFAULT_LIMITATIONS,
  TRUST_CHECK_VERSION,
  labelText,
} from './types';

export function pointsForStatus(
  status: CheckStatus,
  maxPoints: number,
): { points: number; scoringNote: string } {
  switch (status) {
    case 'pass':
      return { points: maxPoints, scoringNote: `Pass: full ${maxPoints} points.` };
    case 'warn':
      return {
        points: Math.round(maxPoints * 0.5),
        scoringNote: `Partial: half weight (${Math.round(maxPoints * 0.5)} of ${maxPoints}).`,
      };
    case 'fail':
      return { points: 0, scoringNote: `Fail: 0 of ${maxPoints} points.` };
    case 'unknown':
      return {
        points: 0,
        scoringNote: `Unknown: excluded from score; reduces coverage (weight ${maxPoints}).`,
      };
    case 'skip':
      return {
        points: 0,
        scoringNote: `Not applicable: excluded from score and coverage (weight ${maxPoints}).`,
      };
  }
}

export function bandForScore(
  score: number | null,
  coverage = 100,
): PillarScore['band'] {
  if (score == null || coverage < 60) return 'unscored';
  if (score >= 80) return 'strong';
  if (score >= 65) return 'moderate';
  return 'weak';
}

function summaryForPillar(
  pillar: ScorePillar,
  score: number | null,
  coverage: number,
  label: CombinedLabel,
): string {
  const name = pillar === 'security' ? 'Security Score' : 'Trust Score';
  if (label === 'not_checked') return `${name}: not checked yet.`;
  if (coverage < 60 || score == null) {
    return `${name}: limited evidence (${coverage}% coverage).`;
  }
  return `${name}: ${score}/100 (${coverage}% coverage).`;
}

/**
 * Weighted score + coverage for one pillar.
 * Unknown checks are excluded from the score numerator/denominator but reduce coverage.
 * Skip (not applicable) is excluded from both score and coverage.
 */
export function scorePillar(pillar: ScorePillar, checks: CheckResult[]): PillarScore {
  const pillarChecks = checks.filter((c) => c.pillar === pillar);
  const applicable = pillarChecks.filter((c) => c.status !== 'skip');
  const known = applicable.filter((c) => c.status !== 'unknown');

  const applicableWeight = applicable.reduce((sum, c) => sum + c.maxPoints, 0);
  const knownWeight = known.reduce((sum, c) => sum + c.maxPoints, 0);
  const points = known.reduce((sum, c) => sum + c.points, 0);

  const coverage =
    applicableWeight === 0 ? 0 : Math.round((100 * knownWeight) / applicableWeight);

  let rawScore: number | null = null;
  if (knownWeight > 0) {
    rawScore = Math.round((100 * points) / knownWeight);
  }

  // Publish a numeric score whenever we have known checks. Low coverage is a
  // separate confidence signal (and a soft Trust cap), not a hard null.
  const score = rawScore;

  return {
    pillar,
    score: score != null && coverage < 60 && pillar === 'security' ? null : score,
    rawScore,
    points,
    maxPoints: applicableWeight,
    coverage,
    band: bandForScore(
      score != null && coverage < 60 && pillar === 'security' ? null : score,
      coverage,
    ),
    summary: '',
    checks: pillarChecks,
  };
}

/** Soft Trust ceiling when any applicable check is still incomplete. */
export const TRUST_INCOMPLETE_CAP = 90;
/** Bounded per-finding Trust penalties for real Security findings. */
export const TRUST_SECURITY_WARN_PENALTY = 4;
export const TRUST_SECURITY_FAIL_PENALTY = 12;
export const TRUST_MAX_WARN_PENALTY = 16;
export const TRUST_MAX_FAIL_PENALTY = 36;
/** Without a FAIL, Trust should not sit wildly below Security. */
export const TRUST_SECURITY_FLOOR_GAP = 15;

/** @deprecated v0.3 names — kept as aliases for older imports/tests. */
export const TRUST_SECURITY_WARN_PENALTY_V3 = 8;
export const TRUST_SECURITY_FAIL_PENALTY_V3 = 15;

function isIncompleteCheck(c: CheckResult): boolean {
  if (c.status === 'unknown') return true;
  if (c.evidence?.incomplete === true) return true;
  return false;
}

/**
 * Trust Score credibility gate (methodology v0.4):
 * - Incomplete / unknown checks reduce coverage and at most soft-cap Trust (90).
 *   They must never multiply Trust down toward zero.
 * - Only real WARN/FAIL findings subtract, with bounded totals.
 * - Without a FAIL, Trust stays within TRUST_SECURITY_FLOOR_GAP of Security.
 * - 100 is reserved for full dual coverage with no WARN/FAIL.
 */
export function applyTrustCredibility(
  trust: PillarScore,
  security: PillarScore,
  checks: CheckResult[],
): PillarScore {
  if (trust.rawScore == null) {
    return {
      ...trust,
      score: null,
      band: bandForScore(null, trust.coverage),
    };
  }

  let adjusted = trust.rawScore;
  const evidenceCoverage = Math.min(security.coverage, trust.coverage);

  // Incomplete evidence: soft cap only (never min(score, coverage%)).
  if (evidenceCoverage < 100) {
    adjusted = Math.min(adjusted, TRUST_INCOMPLETE_CAP);
  }

  const secWarns = checks.filter((c) => c.pillar === 'security' && c.status === 'warn').length;
  const secFails = checks.filter((c) => c.pillar === 'security' && c.status === 'fail').length;
  const warnPen = Math.min(TRUST_MAX_WARN_PENALTY, secWarns * TRUST_SECURITY_WARN_PENALTY);
  const failPen = Math.min(TRUST_MAX_FAIL_PENALTY, secFails * TRUST_SECURITY_FAIL_PENALTY);
  adjusted = Math.max(0, adjusted - warnPen - failPen);

  // Floor vs Security when there is no FAIL (incomplete checks must not tank Trust).
  if (secFails === 0 && security.score != null) {
    const floor = Math.max(0, security.score - TRUST_SECURITY_FLOOR_GAP);
    if (adjusted < floor) adjusted = floor;
  }

  const anyWarnOrFail = checks.some((c) => c.status === 'warn' || c.status === 'fail');
  if (adjusted >= 100 && (evidenceCoverage < 100 || anyWarnOrFail)) {
    adjusted = Math.min(adjusted, 99);
  }

  const score = Math.round(adjusted);
  return {
    ...trust,
    score,
    band: bandForScore(score, Math.max(trust.coverage, 60)),
  };
}

/**
 * Combined label — first matching rule in methodology order.
 * High concern requires a real FAIL. Low coverage is Limited evidence.
 */
export function combineLabel(
  security: PillarScore,
  trust: PillarScore,
  allChecks?: CheckResult[],
): CombinedLabel {
  const checks = allChecks ?? [...security.checks, ...trust.checks];
  if (checks.length === 0) return 'not_checked';

  const anyFail = checks.some((c) => c.status === 'fail' && !isIncompleteCheck(c));
  if (anyFail) return 'high_concern';

  if (security.coverage < 60 || trust.coverage < 60) return 'insufficient_evidence';

  const s = security.score ?? 0;
  const t = trust.score ?? 0;
  // Strong/Good need published scores; incomplete coverage soft-caps Trust so
  // Strong still requires solid evidence on both pillars.
  if (
    security.score != null &&
    trust.score != null &&
    s >= 80 &&
    t >= 80 &&
    security.coverage >= 80 &&
    trust.coverage >= 80
  ) {
    return 'strong';
  }
  if (
    security.score != null &&
    trust.score != null &&
    s >= 65 &&
    t >= 65 &&
    security.coverage >= 60 &&
    trust.coverage >= 60
  ) {
    return 'good';
  }
  return 'caution';
}

/** @deprecated alias — prefer combineLabel */
export const deriveCombinedLabel = (
  security: PillarScore,
  trust: PillarScore,
  checks?: CheckResult[],
): CombinedLabel => combineLabel(security, trust, checks);

export function buildDualReport(
  checks: CheckResult[],
  checkedAt: string = new Date().toISOString(),
  opts: {
    lastAttemptAt?: string;
    lastChangedAt?: string;
    stale?: boolean;
    scanFailed?: boolean;
    limitations?: string[];
  } = {},
): DualTrustReport {
  const security = scorePillar('security', checks);
  const trustRaw = scorePillar('trust', checks);
  const trust = applyTrustCredibility(trustRaw, security, checks);
  const label = combineLabel(security, trust, checks);
  security.summary = summaryForPillar('security', security.score, security.coverage, label);
  trust.summary = summaryForPillar('trust', trust.score, trust.coverage, label);

  return {
    security,
    trust,
    checks,
    label,
    labelText: labelText(label),
    coverage: Math.min(security.coverage, trust.coverage),
    stale: opts.stale ?? false,
    checkedAt,
    lastAttemptAt: opts.lastAttemptAt,
    lastChangedAt: opts.lastChangedAt,
    scanFailed: opts.scanFailed,
    limitations: opts.limitations ?? [...DEFAULT_LIMITATIONS],
    methodologyPath: '/methodology',
    version: TRUST_CHECK_VERSION,
  };
}

export const assembleReport = buildDualReport;

export function emptyReport(checkedAt = new Date().toISOString()): DualTrustReport {
  return buildDualReport([], checkedAt);
}

/** Verdict for check-before-install REST / MCP. */
export type InstallVerdict = 'block' | 'unknown' | 'caution' | 'pass';

export function installVerdict(report: DualTrustReport | undefined): InstallVerdict {
  if (!report || report.label === 'not_checked') return 'unknown';
  if (report.stale) return 'unknown';
  if (report.label === 'high_concern') return 'block';
  if (report.label === 'insufficient_evidence') return 'unknown';
  if (report.label === 'caution') return 'caution';
  if (report.label === 'strong' || report.label === 'good') return 'pass';
  return 'unknown';
}
