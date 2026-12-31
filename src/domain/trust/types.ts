/**
 * Dual-score Trust Index model — docs/methodology.md draft v0.1 (CEO source).
 *
 * Security Score  — S1–S7
 * Trust Score     — T1–T6
 *
 * Unknown ≠ Fail. Coverage is weighted. Combined labels follow methodology order.
 */

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'skip' | 'unknown';

export type ScorePillar = 'security' | 'trust';

export type SecurityCheckId =
  | 'transport_security' // S1
  | 'authentication' // S2
  | 'permissions' // S3
  | 'known_vulnerabilities' // S4
  | 'dependencies_integrity' // S5
  | 'maintenance' // S6
  | 'web_security_config'; // S7

export type TrustCheckId =
  | 'publisher_identity' // T1
  | 'privacy_policy' // T2
  | 'data_retention' // T3
  | 'training_sharing' // T4
  | 'security_disclosure' // T5
  | 'ownership_transparency'; // T6

export type CheckId = SecurityCheckId | TrustCheckId;

export const SECURITY_CHECK_CODES: Record<SecurityCheckId, string> = {
  transport_security: 'S1',
  authentication: 'S2',
  permissions: 'S3',
  known_vulnerabilities: 'S4',
  dependencies_integrity: 'S5',
  maintenance: 'S6',
  web_security_config: 'S7',
};

export const TRUST_CHECK_CODES: Record<TrustCheckId, string> = {
  publisher_identity: 'T1',
  privacy_policy: 'T2',
  data_retention: 'T3',
  training_sharing: 'T4',
  security_disclosure: 'T5',
  ownership_transparency: 'T6',
};

export const CHECK_TITLES: Record<CheckId, string> = {
  transport_security: 'Transport security',
  authentication: 'Authentication and access control',
  permissions: 'Permissions and least privilege',
  known_vulnerabilities: 'Known vulnerabilities and malicious code',
  dependencies_integrity: 'Dependencies and release integrity',
  maintenance: 'Maintenance',
  web_security_config: 'Web security configuration',
  publisher_identity: 'Publisher identity',
  privacy_policy: 'Privacy policy',
  data_retention: 'Data collection, retention and deletion',
  training_sharing: 'Training and sharing',
  security_disclosure: 'Security and incident disclosure',
  ownership_transparency: 'Ownership and change transparency',
};

export interface CheckResult {
  id: CheckId;
  pillar: ScorePillar;
  status: CheckStatus;
  summary: string;
  evidence: Record<string, unknown>;
  /** Points awarded (weight × value). */
  points: number;
  /** Check weight (max points). */
  maxPoints: number;
  scoringNote: string;
}

export type CombinedLabel =
  | 'not_checked'
  | 'high_concern'
  | 'insufficient_evidence'
  | 'strong'
  | 'good'
  | 'caution';

export interface PillarScore {
  pillar: ScorePillar;
  score: number | null;
  rawScore: number | null;
  points: number;
  maxPoints: number;
  /** Weighted coverage 0–100. */
  coverage: number;
  band: 'strong' | 'moderate' | 'weak' | 'unscored';
  summary: string;
  checks: CheckResult[];
}

export interface DualTrustReport {
  security: PillarScore;
  trust: PillarScore;
  checks: CheckResult[];
  label: CombinedLabel;
  labelText: string;
  /** Min of pillar coverages (methodology gates on either pillar). */
  coverage: number;
  stale: boolean;
  checkedAt: string;
  lastAttemptAt?: string;
  lastChangedAt?: string;
  scanFailed?: boolean;
  limitations: string[];
  methodologyPath: string;
  version: string;
}

/** Bump when check IDs/weights/scoring semantics change — scores recompute from stored checks. */
export const TRUST_CHECK_VERSION = '0.5.0';

export const DEFAULT_LIMITATIONS: string[] = [
  'No penetration test, authenticated scan, or source-code audit was performed.',
  'Checks are passive: public pages, repositories, package metadata and published advisories only.',
  'Unknown evidence is never scored as Fail or Pass.',
  'Scores are not a certification, seal, or insurance.',
];

/** Weights — docs/methodology.md. */
export const SECURITY_WEIGHTS: Record<SecurityCheckId, number> = {
  transport_security: 10,
  authentication: 20,
  permissions: 20,
  known_vulnerabilities: 25,
  dependencies_integrity: 10,
  maintenance: 10,
  web_security_config: 5,
};

export const TRUST_WEIGHTS: Record<TrustCheckId, number> = {
  publisher_identity: 20,
  privacy_policy: 15,
  data_retention: 20,
  training_sharing: 20,
  security_disclosure: 15,
  ownership_transparency: 10,
};

export const STALE_AFTER_DAYS = 30;

export function labelText(label: CombinedLabel): string {
  switch (label) {
    case 'not_checked':
      return 'Not checked';
    case 'high_concern':
      return 'High concern';
    case 'insufficient_evidence':
      return 'Limited evidence';
    case 'strong':
      return 'Strong';
    case 'good':
      return 'Good';
    case 'caution':
      return 'Caution';
  }
}

export function qualifiesForSecurityCheckedBadge(report: DualTrustReport | undefined): boolean {
  if (!report) return false;
  if (report.stale) return false;
  return report.label === 'strong' || report.label === 'good';
}

/**
 * Public score badge: Strong, Good, or Caution from `combineLabel` once both
 * pillars have coverage ≥ 60 and there is no serious FAIL, plus a numeric Trust
 * score. Limited evidence, High concern, not checked, and stale reports are not rated.
 */
export function qualifiesForScoreBadge(report: DualTrustReport | undefined): boolean {
  if (!report || report.stale) return false;
  if (report.label !== 'strong' && report.label !== 'good' && report.label !== 'caution') {
    return false;
  }
  const score = report.trust.score;
  return score != null && Number.isFinite(score);
}
