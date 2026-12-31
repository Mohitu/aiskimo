/**
 * Dual-score aggregation — docs/methodology.md draft v0.1.
 *
 * Score = 100 × Σ(weight × value) / Σ(weights of known applicable)
 * Coverage = Σ(weights known) / Σ(weights all applicable)
 * Unknown reduces coverage; not_applicable (skip) excluded from both.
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
    return `${name}: insufficient evidence (${coverage}% coverage).`;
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

  const score = coverage < 60 ? null : rawScore;

  return {
    pillar,
    score,
    rawScore,
    points,
    maxPoints: applicableWeight,
    coverage,
    band: bandForScore(score, coverage),
    summary: '',
    checks: pillarChecks,
  };
}

/** Per-check Trust penalty when Security findings undermine listing credibility. */
export const TRUST_SECURITY_WARN_PENALTY = 8;
export const TRUST_SECURITY_FAIL_PENALTY = 15;

/**
 * Trust Score credibility gate (methodology v0.3):
 * - Cap Trust by min(Security, Trust) evidence coverage (cannot outrun what we measured).
 * - Subtract fixed penalties for Security WARN / FAIL findings.
 * - Reserve 100 for full dual coverage with no WARN or FAIL anywhere.
 */
export function applyTrustCredibility(
  trust: PillarScore,
  security: PillarScore,
  checks: CheckResult[],
): PillarScore {
  if (trust.coverage < 60 || trust.rawScore == null) {
    return {
      ...trust,
      score: null,
      band: bandForScore(null, trust.coverage),
    };
  }

  const evidenceCoverage = Math.min(security.coverage, trust.coverage);
  let adjusted = Math.min(trust.rawScore, evidenceCoverage);

  const secWarns = checks.filter((c) => c.pillar === 'security' && c.status === 'warn').length;
  const secFails = checks.filter((c) => c.pillar === 'security' && c.status === 'fail').length;
  adjusted = Math.max(
    0,
    adjusted - secWarns * TRUST_SECURITY_WARN_PENALTY - secFails * TRUST_SECURITY_FAIL_PENALTY,
  );

  const anyWarnOrFail = checks.some((c) => c.status === 'warn' || c.status === 'fail');
  if (adjusted >= 100 && (evidenceCoverage < 100 || anyWarnOrFail)) {
    adjusted = 99;
  }

  const score = Math.round(adjusted);
  return {
    ...trust,
    score,
    band: bandForScore(score, trust.coverage),
  };
}

/**
 * Combined label — first matching rule in methodology order.
 */
export function combineLabel(security: PillarScore, trust: PillarScore): CombinedLabel {
  const checks = [...security.checks, ...trust.checks];
  if (checks.length === 0) return 'not_checked';

  const highFail = checks.some(
    (c) =>
      c.status === 'fail' &&
      (c.id === 'known_vulnerabilities' ||
        c.id === 'publisher_identity' ||
        Boolean(c.evidence.malicious) ||
        Boolean(c.evidence.impersonation) ||
        Boolean(c.evidence.kev)),
  );
  if (highFail) return 'high_concern';

  const secLow =
    security.score != null && security.coverage >= 60 && security.score < 40;
  const trustLow = trust.score != null && trust.coverage >= 60 && trust.score < 40;
  if (secLow || trustLow) return 'high_concern';

  if (security.coverage < 60 || trust.coverage < 60) return 'insufficient_evidence';

  const s = security.score ?? 0;
  const t = trust.score ?? 0;
  if (s >= 80 && t >= 80 && security.coverage >= 80 && trust.coverage >= 80) {
    return 'strong';
  }
  if (s >= 65 && t >= 65 && security.coverage >= 60 && trust.coverage >= 60) {
    return 'good';
  }
  return 'caution';
}

/** @deprecated alias — prefer combineLabel */
export const deriveCombinedLabel = (
  security: PillarScore,
  trust: PillarScore,
  _checks?: CheckResult[],
): CombinedLabel => combineLabel(security, trust);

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
  const label = combineLabel(security, trust);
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
