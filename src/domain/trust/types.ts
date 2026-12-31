/**
 * Dual-score Trust Index model.
 *
 * Security Score  — technical posture (TLS, headers, secrets, vulns, MCP risk, auth)
 * Trust Score     — privacy & transparency (policies, trackers, identity, repo, age)
 *
 * Scores are never black-box: every point traces to a check with evidence.
 * Labels (pass/warn/fail) remain on each check; numeric scores are the sum of
 * awarded points over max points for that pillar, scaled 0–100.
 */

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'skip';

export type ScorePillar = 'security' | 'trust';

export type SecurityCheckId =
  | 'https_tls'
  | 'security_headers'
  | 'exposed_secrets'
  | 'known_vulnerabilities'
  | 'mcp_permissions'
  | 'auth_signals';

export type TrustCheckId =
  | 'privacy_policy'
  | 'terms'
  | 'third_parties'
  | 'company_identity'
  | 'repo_health'
  | 'domain_age';

export type CheckId = SecurityCheckId | TrustCheckId;

export interface CheckResult {
  id: CheckId;
  pillar: ScorePillar;
  status: CheckStatus;
  /** One-line human summary. */
  summary: string;
  /** Structured evidence a reader can verify. */
  evidence: Record<string, unknown>;
  /** Points awarded for this check (0 when skipped). */
  points: number;
  /** Maximum points this check can contribute when it applies. */
  maxPoints: number;
  /** Why points were awarded this way (shown on methodology + listing). */
  scoringNote: string;
}

export interface PillarScore {
  pillar: ScorePillar;
  /** 0–100, rounded. null when every check in the pillar was skipped. */
  score: number | null;
  points: number;
  maxPoints: number;
  /** Band derived from the score for display — not a separate judgment. */
  band: 'strong' | 'moderate' | 'weak' | 'unscored';
  summary: string;
  checks: CheckResult[];
}

export interface DualTrustReport {
  security: PillarScore;
  trust: PillarScore;
  checks: CheckResult[];
  /** Explicit honesty about coverage. */
  limitations: string[];
  methodologyPath: string;
  checkedAt: string;
  version: string;
}

export const TRUST_CHECK_VERSION = '2.0.0';

export const DEFAULT_LIMITATIONS: string[] = [
  'No penetration test, authenticated scan, or source-code audit was performed.',
  'Secret detection scans public GitHub file metadata/README samples and common leak patterns — not a full repo history scan.',
  'Known-vulnerability signals use public GitHub Security Advisories when available; absence of advisories is not proof of safety.',
  'Tracker detection is heuristic (script hosts + known patterns), not complete.',
  'Domain age uses public RDAP and may be unavailable for some registries.',
  'MCP permission analysis only covers what is declared in a reachable JSON manifest.',
  'Scores are reproducible from the checks below — they are not a certification, seal, or insurance.',
];

/** Point weights — also documented on /methodology. */
export const SECURITY_WEIGHTS: Record<SecurityCheckId, number> = {
  https_tls: 20,
  security_headers: 20,
  exposed_secrets: 20,
  known_vulnerabilities: 15,
  mcp_permissions: 15,
  auth_signals: 10,
};

export const TRUST_WEIGHTS: Record<TrustCheckId, number> = {
  privacy_policy: 20,
  terms: 10,
  third_parties: 20,
  company_identity: 15,
  repo_health: 20,
  domain_age: 15,
};
