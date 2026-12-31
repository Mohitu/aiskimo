/**
 * Canonical methodology copy — rendered on /methodology (SSR) and linked from
 * every score. Keep this the single source of truth for what is / isn't checked.
 */

import { SECURITY_WEIGHTS, TRUST_CHECK_VERSION, TRUST_WEIGHTS } from './types';

export interface MethodCheckDoc {
  id: string;
  pillar: 'security' | 'trust';
  title: string;
  weight: number;
  checks: string;
  doesNot: string;
}

export const METHODOLOGY = {
  version: TRUST_CHECK_VERSION,
  title: 'AIskimo Trust Index methodology',
  productLine: 'AIskimo, an AI×CYBER product',
  companyUrl: 'https://aixcyber.com',
  intro:
    'Every listing receives two separate, explainable scores. Points come only from automated checks with stored evidence. There is no editorial boost, no paid ranking, and no black-box model.',
  scoringRules: [
    'Each check has a fixed weight (max points) — Security S1–S7 and Trust T1–T6 per docs/methodology.md.',
    'Pass awards full points; warn awards half; fail awards zero.',
    'Unknown (fetch/check could not complete) is never Fail or half-credit Warn; it reduces coverage only.',
    'Skipped checks (not applicable) are excluded from coverage and points.',
    'Coverage = known applicable checks / all applicable checks. Below 60% → Insufficient evidence (no numeric score).',
    'Combined labels (in order): Not checked, High concern, Insufficient evidence, Strong, Good, Caution; plus a Stale flag.',
    'Re-runs stamp lastAttemptAt; a failed attempt keeps the last successful result and marks stale/failed.',
  ],
  securityIntro:
    'Security Score (S1–S7) measures technical signals we can observe from the outside: transport security, HTTP hardening, public-repo leak/vuln hints, MCP permission surface, auth signals, and security contact disclosure.',
  trustIntro:
    'Trust Score (T1–T6) measures privacy and transparency: policies, third-party trackers, whether a real company/identity is visible, public repository health, and domain age.',
  checks: [
    {
      id: 'https_tls',
      pillar: 'security',
      title: 'HTTPS / TLS',
      weight: SECURITY_WEIGHTS.https_tls,
      checks: 'URL must be https:// and the origin must respond over TLS.',
      doesNot: 'Certificate pinning, cipher audit, or HSTS preload list verification.',
    },
    {
      id: 'security_headers',
      pillar: 'security',
      title: 'Security headers',
      weight: SECURITY_WEIGHTS.security_headers,
      checks:
        'Looks for Strict-Transport-Security, Content-Security-Policy, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy.',
      doesNot: 'Validate that CSP is correct or free of bypasses.',
    },
    {
      id: 'exposed_secrets',
      pillar: 'security',
      title: 'Exposed secrets (public repo)',
      weight: SECURITY_WEIGHTS.exposed_secrets,
      checks:
        'When a GitHub repo is linked, samples README and common config paths for high-entropy token patterns (AWS keys, Slack tokens, generic API key assignments).',
      doesNot: 'Full git history mining, private repos, or runtime secret scanning.',
    },
    {
      id: 'known_vulnerabilities',
      pillar: 'security',
      title: 'Known vulnerability signals',
      weight: SECURITY_WEIGHTS.known_vulnerabilities,
      checks: 'Queries public GitHub Security Advisories for the linked repository.',
      doesNot: 'SCA of lockfiles, container scans, or vendor CVE databases beyond GitHub.',
    },
    {
      id: 'mcp_permissions',
      pillar: 'security',
      title: 'MCP permissions & risky tools',
      weight: SECURITY_WEIGHTS.mcp_permissions,
      checks:
        'If the listing is an MCP server (or provides a manifest URL), inspects JSON for tools/permissions and flags risky names (shell, filesystem write, credentials, unrestricted network).',
      doesNot: 'Dynamic execution of tools or prompt-injection testing.',
    },
    {
      id: 'auth_signals',
      pillar: 'security',
      title: 'Auth requirements',
      weight: SECURITY_WEIGHTS.auth_signals,
      checks:
        'Homepage HTML heuristics for login / sign-in / SSO / API key requirements. Pass if auth appears required for product use; warn if the surface looks fully open with account-like actions.',
      doesNot: 'Verify that auth is correctly implemented or that sessions are safe.',
    },
    {
      id: 'security_contact',
      pillar: 'security',
      title: 'Security contact',
      weight: SECURITY_WEIGHTS.security_contact,
      checks: 'Looks for /.well-known/security.txt, /security.txt, or disclosure contact mentions.',
      doesNot: 'Verify that the contact mailbox is monitored.',
    },
    {
      id: 'privacy_policy',
      pillar: 'trust',
      title: 'Privacy policy',
      weight: TRUST_WEIGHTS.privacy_policy,
      checks: 'Homepage links plus common /privacy paths.',
      doesNot: 'Legal review of the policy text.',
    },
    {
      id: 'terms',
      pillar: 'trust',
      title: 'Terms of service',
      weight: TRUST_WEIGHTS.terms,
      checks: 'Homepage links plus common /terms paths.',
      doesNot: 'Legal review of the terms.',
    },
    {
      id: 'third_parties',
      pillar: 'trust',
      title: 'Third parties & trackers',
      weight: TRUST_WEIGHTS.third_parties,
      checks: 'Parses script tags; matches known analytics/ad hosts.',
      doesNot: 'Full privacy crawl, cookie-banner compliance, or GDPR legal assessment.',
    },
    {
      id: 'company_identity',
      pillar: 'trust',
      title: 'Company identity',
      weight: TRUST_WEIGHTS.company_identity,
      checks:
        'Looks for About/Company/Team/Contact pages and named-company signals (LinkedIn company links, “Pty Ltd”, “Inc.”, registered business mentions).',
      doesNot: 'Verify company registration filings or beneficial ownership.',
    },
    {
      id: 'repo_health',
      pillar: 'trust',
      title: 'Repository health',
      weight: TRUST_WEIGHTS.repo_health,
      checks: 'Public GitHub license, last push, archived flag, basic activity.',
      doesNot: 'Code quality review or maintainer background checks.',
    },
    {
      id: 'domain_age',
      pillar: 'trust',
      title: 'Domain age',
      weight: TRUST_WEIGHTS.domain_age,
      checks: 'RDAP registration date via rdap.org.',
      doesNot: 'Historical ownership changes or brand impersonation analysis.',
    },
  ] as MethodCheckDoc[],
  notCovered: [
    'Penetration testing or red-teaming',
    'Model safety / jailbreak resistance',
    'Supply-chain attestation beyond public GitHub signals',
    'Paid “verified” badges or human editorial scores in v1',
    'Guarantees — a high score is not insurance',
  ],
  deeperReview:
    'Need more than automation? AI×CYBER offers deeper security reviews for vendors and buyers. Request one from any listing page — we follow up by email from hello@aixcyber.com. No automated emails are sent.',
  contactEmail: 'hello@aixcyber.com',
};
