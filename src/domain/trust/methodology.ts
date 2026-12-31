/**
 * Canonical methodology copy rendered on /methodology (SSR).
 * Weights and check IDs must match docs/methodology.md (TRUST_CHECK_VERSION).
 */

import {
  CHECK_TITLES,
  SECURITY_CHECK_CODES,
  SECURITY_WEIGHTS,
  TRUST_CHECK_CODES,
  TRUST_CHECK_VERSION,
  TRUST_WEIGHTS,
  type SecurityCheckId,
  type TrustCheckId,
} from './types';

export interface MethodCheckDoc {
  id: string;
  code: string;
  pillar: 'security' | 'trust';
  title: string;
  weight: number;
  checks: string;
  doesNot: string;
}

function secDoc(
  id: SecurityCheckId,
  checks: string,
  doesNot: string,
): MethodCheckDoc {
  return {
    id,
    code: SECURITY_CHECK_CODES[id],
    pillar: 'security',
    title: CHECK_TITLES[id],
    weight: SECURITY_WEIGHTS[id],
    checks,
    doesNot,
  };
}

function trustDoc(id: TrustCheckId, checks: string, doesNot: string): MethodCheckDoc {
  return {
    id,
    code: TRUST_CHECK_CODES[id],
    pillar: 'trust',
    title: CHECK_TITLES[id],
    weight: TRUST_WEIGHTS[id],
    checks,
    doesNot,
  };
}

export const METHODOLOGY = {
  version: TRUST_CHECK_VERSION,
  title: 'AIskimo Trust Index methodology',
  productLine: 'AIskimo, an AI×CYBER product',
  companyUrl: 'https://aixcyber.com',
  intro:
    'Every listing receives two separate, explainable scores. Points come only from automated checks with stored evidence. There is no editorial boost, no paid ranking, and no black-box model.',
  scoringRules: [
    'Each check has a fixed weight (max points): Security S1–S7 and Trust T1–T6 per docs/methodology.md.',
    'Pass awards full points; partial (warn) awards half; fail awards zero.',
    'Unknown or incomplete evidence (including our own GitHub API rate limits) reduces coverage / confidence only. It never multiplies Trust toward zero.',
    'Not applicable (skip) is excluded from both score and coverage, with a recorded reason.',
    'Coverage = sum of weights of known applicable checks ÷ sum of weights of all applicable checks. Below 60% → Limited evidence.',
    'Trust Score starts from known Trust checks, soft-caps at 90 when coverage is under 100%, then subtracts bounded penalties for Security WARN (−4, max −16) and FAIL (−12, max −36). Without a FAIL, Trust stays within 15 points of Security. Trust 100 requires 100% dual coverage and no WARN/FAIL.',
    'Missing privacy policy, missing security disclosure, and weak security headers are WARN (bounded penalties), not FAIL.',
    'FAIL is reserved for serious evidence: no HTTPS / invalid TLS, exposed secrets, critical or exploited advisories, malicious / typosquat signals, or an archived repo with critical vulnerabilities.',
    'Directory ranking uses Trust Score, then Security Score, then coverage, then slug.',
    'Combined labels (in order): Not checked, High concern (requires a serious FAIL), Limited evidence, Strong, Good, Caution; plus a Stale flag.',
    'Failed rescans keep the last successful result and record the failed attempt.',
  ],
  securityIntro:
    'Security Score (S1–S7) measures transport security, authentication, permissions, known vulnerabilities, dependency integrity, maintenance, and web security configuration.',
  trustIntro:
    'Trust Score (T1–T6) measures publisher identity, privacy policy, data retention/deletion, training and sharing, security disclosure, and ownership transparency. Incomplete checks (including rate-limited advisories) lower confidence and soft-cap Trust; they do not tank the score. Soft documentation gaps are WARN; only serious FAIL findings drive High concern.',
  checks: [
    secDoc(
      'transport_security',
      'HTTPS URL, reachable TLS response, and preferably an HTTP→HTTPS redirect.',
      'Certificate pinning, cipher audit, or HSTS preload list verification.',
    ),
    secDoc(
      'authentication',
      'Homepage and docs heuristics for login / SSO / API-key requirements on protected actions.',
      'Credentialed testing or verification that auth is correctly implemented.',
    ),
    secDoc(
      'permissions',
      'MCP/tool manifests and public docs for filesystem, shell, credential, or broad network access.',
      'Dynamic execution of tools or prompt-injection testing.',
    ),
    secDoc(
      'known_vulnerabilities',
      'Public GitHub Security Advisories (and related public advisory signals when available).',
      'Authenticated SCA of private lockfiles or live exploit validation.',
    ),
    secDoc(
      'dependencies_integrity',
      'Public package metadata, lockfiles, releases, or provenance when a repository or package is linked.',
      'Full supply-chain attestation for hosted closed-source products with no public artifacts.',
    ),
    secDoc(
      'maintenance',
      'Recent public release, push, or documented maintenance within 180 / 365 days.',
      'Private roadmap verification.',
    ),
    secDoc(
      'web_security_config',
      'HSTS and common security headers on public web services.',
      'Validating that CSP is free of bypasses.',
    ),
    trustDoc(
      'publisher_identity',
      'About/company/team signals and consistency between site, domain, and linked repository.',
      'Government registry beneficial-ownership verification.',
    ),
    trustDoc(
      'privacy_policy',
      'Homepage links plus common /privacy paths that appear to cover the product.',
      'Full legal review of the policy text.',
    ),
    trustDoc(
      'data_retention',
      'Policy text mentioning collection, retention period, and deletion / export controls.',
      'Confirming operator behaviour matches the policy.',
    ),
    trustDoc(
      'training_sharing',
      'Policy and page signals about model training use and third-party sharing / trackers.',
      'Contractual DPAs or enterprise-plan legal review.',
    ),
    trustDoc(
      'security_disclosure',
      'security.txt, vulnerability disclosure process, or dedicated security contact.',
      'Confirming the mailbox is monitored.',
    ),
    trustDoc(
      'ownership_transparency',
      'Ownership, changelog, and material policy-change signals on public pages.',
      'Historical WHOIS ownership forensics.',
    ),
  ] as MethodCheckDoc[],
  notCovered: [
    'Penetration testing or red-teaming',
    'Model safety / jailbreak resistance',
    'Supply-chain attestation beyond public signals',
    'Paid “verified” badges or human editorial scores in v1',
    'Guarantees: a high score is not insurance',
  ],
  deeperReview:
    'Need more than automation? AI×CYBER offers deeper security reviews for vendors and buyers. Request one from any listing page; we follow up by email from hello@aixcyber.com. No automated emails are sent.',
  contactEmail: 'hello@aixcyber.com',
};
