/**
 * Dual-score Trust Index model (methodology.md draft v0.1).
 *
 * Security Score  — S1–S7 technical posture
 * Trust Score     — T1–T6 privacy & transparency
 *
 * Unknown ≠ Fail. Coverage gates numeric display. Combined labels are defined
 * in docs/methodology.md.
 */

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'skip' | 'unknown';

export type ScorePillar = 'security' | 'trust';

/** Wire IDs stay stable; S# codes are display aliases in methodology. */
export type SecurityCheckId =
  | 'https_tls' // S1
  | 'security_headers' // S2
  | 'exposed_secrets' // S3
  | 'known_vulnerabilities' // S4
  | 'mcp_permissions' // S5
  | 'auth_signals' // S6
  | 'security_contact'; // S7

export type TrustCheckId =
  | 'privacy_policy' // T1
  | 'terms' // T2
  | 'third_parties' // T3
  | 'company_identity' // T4
  | 'repo_health' // T5
  | 'domain_age'; // T6

export type CheckId = SecurityCheckId | TrustCheckId;

export const SECURITY_CHECK_CODES: Record<SecurityCheckId, string> = {
  https_tls: 'S1',
  security_headers: 'S2',
  exposed_secrets: 'S3',
  known_vulnerabilities: 'S4',
  mcp_permissions: 'S5',
  auth_signals: 'S6',
  security_contact: 'S7',
};

export const TRUST_CHECK_CODES: Record<TrustCheckId, string> = {
  privacy_policy: 'T1',
  terms: 'T2',
  third_parties: 'T3',
  company_identity: 'T4',
  repo_health: 'T5',
  domain_age: 'T6',
};

export const CHECK_TITLES: Record<CheckId, string> = {
  https_tls: 'HTTPS / TLS',
  security_headers: 'Security headers',
  exposed_secrets: 'Exposed secrets',
  known_vulnerabilities: 'Known vulnerability signals',
  mcp_permissions: 'MCP permissions',
  auth_signals: 'Auth signals',
  security_contact: 'Security contact',
  privacy_policy: 'Privacy policy',
  terms: 'Terms of service',
  third_parties: 'Third-party trackers',
  company_identity: 'Company / identity',
  repo_health: 'Repository health',
  domain_age: 'Domain age',
};

export interface CheckResult {
  id: CheckId;
  pillar: ScorePillar;
  status: CheckStatus;
  /** One-line human summary. */
  summary: string;
  /** Structured evidence a reader can verify. */
  evidence: Record<string, unknown>;
  /** Points awarded for this check (0 when skipped/unknown). */
  points: number;
  /** Maximum points this check can contribute when it applies. */
  maxPoints: number;
  /** Why points were awarded this way (shown on methodology + listing). */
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
  /**
   * 0–100, rounded. null when coverage &lt; 60% or no applicable known checks
   * (Insufficient evidence / not scored).
   */
  score: number | null;
  /** Raw score before coverage gate (still useful in JSON). */
  rawScore: number | null;
  points: number;
  maxPoints: number;
  /** 0–100 — share of applicable checks that returned pass/warn/fail. */
  coverage: number;
  /** Legacy band kept for denormalised columns; prefer `label`. */
  band: 'strong' | 'moderate' | 'weak' | 'unscored';
  summary: string;
  checks: CheckResult[];
}

export interface DualTrustReport {
  security: PillarScore;
  trust: PillarScore;
  checks: CheckResult[];
  /** Combined product label (methodology order). */
  label: CombinedLabel;
  /** Human label for UI. */
  labelText: string;
  /** Coverage across both pillars (applicable non-skip checks). */
  coverage: number;
  stale: boolean;
  /** ISO — last successful scan used for scores. */
  checkedAt: string;
  /** ISO — last attempt (may have failed). */
  lastAttemptAt?: string;
  /** ISO — last time scores or evidence materially changed. */
  lastChangedAt?: string;
  scanFailed?: boolean;
  limitations: string[];
  methodologyPath: string;
  version: string;
}

export const TRUST_CHECK_VERSION = '0.1.0';

export const DEFAULT_LIMITATIONS: string[] = [
  'No penetration test, authenticated scan, or source-code audit was performed.',
  'Secret detection scans public GitHub file metadata/README samples and common leak patterns — not a full repo history scan.',
  'Known-vulnerability signals use public GitHub Security Advisories when available; absence of advisories is not proof of safety.',
  'Tracker detection is heuristic (script hosts + known patterns), not complete.',
  'Domain age uses public RDAP and may be unavailable for some registries.',
  'MCP permission analysis only covers what is declared in a reachable JSON manifest.',
  'A fetch failure is recorded as Unknown, never as Fail.',
  'Scores are reproducible from the checks below — they are not a certification, seal, or insurance.',
];

/** Point weights — docs/methodology.md draft v0.1. */
export const SECURITY_WEIGHTS: Record<SecurityCheckId, number> = {
  https_tls: 10,
  security_headers: 20,
  exposed_secrets: 20,
  known_vulnerabilities: 25,
  mcp_permissions: 10,
  auth_signals: 10,
  security_contact: 5,
};

export const TRUST_WEIGHTS: Record<TrustCheckId, number> = {
  privacy_policy: 20,
  terms: 15,
  third_parties: 20,
  company_identity: 20,
  repo_health: 15,
  domain_age: 10,
};

export const STALE_AFTER_DAYS = 30;

export function labelText(label: CombinedLabel): string {
  switch (label) {
    case 'not_checked':
      return 'Not checked';
    case 'high_concern':
      return 'High concern';
    case 'insufficient_evidence':
      return 'Insufficient evidence';
    case 'strong':
      return 'Strong';
    case 'good':
      return 'Good';
    case 'caution':
      return 'Caution';
  }
}

/** Badge eligibility: Strong or Good and not stale. */
export function qualifiesForSecurityCheckedBadge(report: DualTrustReport | undefined): boolean {
  if (!report) return false;
  if (report.stale) return false;
  return report.label === 'strong' || report.label === 'good';
}
