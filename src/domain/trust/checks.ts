/**
 * Automated Security + Trust checks for a listing.
 *
 * Network I/O goes through injected `fetch` so tests run offline.
 */

import type { ListingKind } from '@/domain/listings/types';
import { buildDualReport, pointsForStatus } from './aggregate';
import {
  SECURITY_WEIGHTS,
  TRUST_WEIGHTS,
  type CheckId,
  type CheckResult,
  type CheckStatus,
  type DualTrustReport,
  type ScorePillar,
  type SecurityCheckId,
  type TrustCheckId,
} from './types';

export interface TrustCheckTarget {
  url: string;
  kind: ListingKind;
  githubUrl?: string;
  mcpEndpoint?: string;
  name?: string;
}

export interface DomainAgeResult {
  registeredAt: string | null;
  ageDays: number | null;
  source: string;
}

export interface TrustCheckDeps {
  fetch: typeof fetch;
  now?: () => Date;
  lookupDomainAge?: (hostname: string) => Promise<DomainAgeResult | null>;
}

const SECURITY_HEADERS = [
  'strict-transport-security',
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
] as const;

const KNOWN_TRACKERS: Array<{ host: string; name: string }> = [
  { host: 'www.google-analytics.com', name: 'Google Analytics' },
  { host: 'www.googletagmanager.com', name: 'Google Tag Manager' },
  { host: 'connect.facebook.net', name: 'Facebook Pixel' },
  { host: 'static.hotjar.com', name: 'Hotjar' },
  { host: 'cdn.segment.com', name: 'Segment' },
  { host: 'js.hs-scripts.com', name: 'HubSpot' },
  { host: 'snap.licdn.com', name: 'LinkedIn Insight' },
  { host: 'cdn.mxpnl.com', name: 'Mixpanel' },
  { host: 'plausible.io', name: 'Plausible' },
  { host: 'umami.', name: 'Umami-like' },
  { host: 'clarity.ms', name: 'Microsoft Clarity' },
];

const RISKY_MCP_TOOLS = [
  'shell',
  'exec',
  'bash',
  'terminal',
  'filesystem',
  'write_file',
  'delete',
  'credentials',
  'secret',
  'sudo',
  'eval',
  'browser_evaluate',
  'run_command',
];

const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'AWS access key', re: /AKIA[0-9A-Z]{16}/g },
  { name: 'Slack token', re: /xox[baprs]-[0-9A-Za-z-]{10,}/g },
  { name: 'GitHub PAT', re: /ghp_[0-9A-Za-z]{36}/g },
  { name: 'Generic API key assignment', re: /(?:api[_-]?key|secret[_-]?key|auth[_-]?token)\s*[:=]\s*['"][^'"]{16,}['"]/gi },
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g },
];

function finish(
  id: CheckId,
  pillar: ScorePillar,
  status: CheckStatus,
  summary: string,
  evidence: Record<string, unknown>,
  weight: number,
): CheckResult {
  const { points, scoringNote } = pointsForStatus(status, weight);
  return {
    id,
    pillar,
    status,
    summary,
    evidence,
    points: status === 'skip' ? 0 : points,
    maxPoints: status === 'skip' ? weight : weight,
    scoringNote,
  };
}

function sec(id: SecurityCheckId, status: CheckStatus, summary: string, evidence: Record<string, unknown>) {
  return finish(id, 'security', status, summary, evidence, SECURITY_WEIGHTS[id]);
}

function trust(id: TrustCheckId, status: CheckStatus, summary: string, evidence: Record<string, unknown>) {
  return finish(id, 'trust', status, summary, evidence, TRUST_WEIGHTS[id]);
}

async function safeFetch(
  deps: TrustCheckDeps,
  url: string,
  init?: RequestInit,
): Promise<Response | null> {
  try {
    return await deps.fetch(url, {
      redirect: 'follow',
      ...init,
      headers: {
        'user-agent': 'AIskimoTrustCheck/2.0 (+https://aiskimo.com; AI×CYBER)',
        accept: 'text/html,application/json,*/*',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    return null;
  }
}

export async function checkHttpsTls(target: TrustCheckTarget, deps: TrustCheckDeps): Promise<CheckResult> {
  let parsed: URL;
  try {
    parsed = new URL(target.url);
  } catch {
    return sec('https_tls', 'fail', 'URL is not parseable.', { url: target.url });
  }
  if (parsed.protocol !== 'https:') {
    return sec('https_tls', 'fail', 'Site is not served over HTTPS.', {
      protocol: parsed.protocol,
      url: target.url,
    });
  }
  const res = await safeFetch(deps, target.url, { method: 'GET' });
  if (!res) {
    return sec('https_tls', 'unknown', 'Could not reach the site over HTTPS.', {
      url: target.url,
      reachable: false,
    });
  }
  return sec('https_tls', 'pass', `Reached over HTTPS (HTTP ${res.status}).`, {
    url: target.url,
    finalUrl: res.url,
    status: res.status,
    reachable: true,
  });
}

export async function checkSecurityHeaders(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  cached?: Response | null,
): Promise<CheckResult> {
  const res = cached ?? (await safeFetch(deps, target.url, { method: 'GET' }));
  if (!res) {
    return sec('security_headers', 'unknown', 'Could not fetch headers.', { reachable: false });
  }

  const present: string[] = [];
  const missing: string[] = [];
  const values: Record<string, string> = {};
  for (const h of SECURITY_HEADERS) {
    const v = res.headers.get(h);
    if (v) {
      present.push(h);
      values[h] = v.slice(0, 200);
    } else missing.push(h);
  }

  const hasHsts = present.includes('strict-transport-security');
  if (present.length === 0) {
    return sec('security_headers', 'fail', 'No common security headers observed.', {
      present,
      missing,
      values,
    });
  }
  if (hasHsts && present.length >= 3) {
    return sec(
      'security_headers',
      'pass',
      `Found ${present.length}/${SECURITY_HEADERS.length} security headers including HSTS.`,
      { present, missing, values },
    );
  }
  return sec(
    'security_headers',
    'warn',
    `Partial security headers (${present.length}/${SECURITY_HEADERS.length}). Missing: ${missing.join(', ')}.`,
    { present, missing, values },
  );
}

function parseGithubRepo(url: string): { owner: string; repo: string } | null {
  try {
    const u = new URL(url);
    if (!/github\.com$/i.test(u.hostname)) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return { owner: parts[0], repo: parts[1].replace(/\.git$/, '') };
  } catch {
    return null;
  }
}

export async function checkExposedSecrets(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  if (!target.githubUrl) {
    return sec('exposed_secrets', 'skip', 'No public GitHub repository linked.', {});
  }
  const parsed = parseGithubRepo(target.githubUrl);
  if (!parsed) {
    return sec('exposed_secrets', 'warn', 'GitHub URL could not be parsed.', {
      githubUrl: target.githubUrl,
    });
  }

  const paths = ['README.md', 'README', '.env.example', 'docker-compose.yml', 'config.example.json'];
  const findings: Array<{ path: string; pattern: string; excerpt: string }> = [];

  for (const path of paths) {
    const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/HEAD/${path}`;
    const res = await safeFetch(deps, rawUrl);
    if (!res || !res.ok) continue;
    const text = await res.text();
    for (const pattern of SECRET_PATTERNS) {
      pattern.re.lastIndex = 0;
      const match = pattern.re.exec(text);
      if (match) {
        findings.push({
          path,
          pattern: pattern.name,
          excerpt: match[0].slice(0, 24) + '…',
        });
      }
    }
  }

  if (findings.length > 0) {
    return sec(
      'exposed_secrets',
      'fail',
      `Possible secret material patterns in public files (${findings.length}).`,
      { owner: parsed.owner, repo: parsed.repo, findings: findings.slice(0, 10), pathsScanned: paths },
    );
  }

  return sec(
    'exposed_secrets',
    'pass',
    'No common secret patterns in sampled public files.',
    { owner: parsed.owner, repo: parsed.repo, pathsScanned: paths, findings: [] },
  );
}

export async function checkKnownVulnerabilities(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  if (!target.githubUrl) {
    return sec('known_vulnerabilities', 'skip', 'No GitHub repository linked.', {});
  }
  const parsed = parseGithubRepo(target.githubUrl);
  if (!parsed) {
    return sec('known_vulnerabilities', 'skip', 'GitHub URL could not be parsed.', {});
  }

  const url = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/security-advisories`;
  const res = await safeFetch(deps, url, {
    headers: { accept: 'application/vnd.github+json' },
  });

  if (!res || res.status === 404 || res.status === 403) {
    return sec(
      'known_vulnerabilities',
      'skip',
      'GitHub security advisories are not publicly listed for this repository.',
      { status: res?.status ?? null },
    );
  }
  if (!res.ok) {
    return sec('known_vulnerabilities', 'skip', `Advisories query returned HTTP ${res.status}.`, {
      status: res.status,
    });
  }

  const advisories = (await res.json()) as Array<{
    ghsa_id?: string;
    severity?: string;
    summary?: string;
    state?: string;
  }>;
  const open = advisories.filter((a) => a.state === 'published' || !a.state);
  if (open.length === 0) {
    return sec('known_vulnerabilities', 'pass', 'No published GitHub security advisories returned.', {
      count: 0,
    });
  }
  const critical = open.filter((a) => (a.severity || '').toLowerCase() === 'critical');
  const high = open.filter((a) => (a.severity || '').toLowerCase() === 'high');
  const status: CheckStatus = critical.length || high.length ? 'fail' : 'warn';
  return sec(
    'known_vulnerabilities',
    status,
    `${open.length} published advisory(ies); critical=${critical.length}, high=${high.length}.`,
    {
      count: open.length,
      items: open.slice(0, 10).map((a) => ({
        id: a.ghsa_id,
        severity: a.severity,
        summary: a.summary,
      })),
    },
  );
}

export async function checkMcpPermissions(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  if (target.kind !== 'mcp_server' && !target.mcpEndpoint) {
    return sec('mcp_permissions', 'skip', 'Not an MCP server listing (or no MCP endpoint provided).', {});
  }

  const endpoint = target.mcpEndpoint || target.url;
  const res = await safeFetch(deps, endpoint);
  if (!res) {
    return sec('mcp_permissions', 'unknown', 'MCP endpoint was not reachable.', {
      endpoint,
      reachable: false,
    });
  }

  const contentType = res.headers.get('content-type') || '';
  const bodyText = await res.text();
  let json: Record<string, unknown> | null = null;
  if (contentType.includes('json') || bodyText.trim().startsWith('{')) {
    try {
      json = JSON.parse(bodyText) as Record<string, unknown>;
    } catch {
      json = null;
    }
  }

  if (!json) {
    return sec(
      'mcp_permissions',
      'warn',
      'Endpoint reachable but no JSON MCP manifest with tools/permissions found.',
      { endpoint, status: res.status, contentType, bodyPreview: bodyText.slice(0, 200) },
    );
  }

  const tools =
    (json.tools as Array<{ name?: string; description?: string }>) ||
    ((json.server as Record<string, unknown>)?.tools as Array<{ name?: string }>) ||
    [];
  const permissions =
    json.permissions ||
    json.scopes ||
    (json.server as Record<string, unknown>)?.permissions ||
    null;

  const toolNames = (Array.isArray(tools) ? tools : [])
    .map((t) => (typeof t === 'string' ? t : t?.name || ''))
    .filter(Boolean);
  const risky = toolNames.filter((n) =>
    RISKY_MCP_TOOLS.some((r) => n.toLowerCase().includes(r)),
  );

  if (risky.length > 0) {
    return sec(
      'mcp_permissions',
      'warn',
      `MCP manifest declares ${toolNames.length} tool(s); risky names: ${risky.join(', ')}.`,
      { endpoint, toolNames, risky, permissions },
    );
  }

  if (toolNames.length || permissions) {
    return sec(
      'mcp_permissions',
      'pass',
      `MCP-like JSON found with ${toolNames.length} tool(s); no obviously risky tool names matched.`,
      { endpoint, toolNames, permissions, keys: Object.keys(json).slice(0, 30) },
    );
  }

  return sec(
    'mcp_permissions',
    'warn',
    'JSON found at MCP endpoint but tools/permissions were not obvious.',
    { endpoint, keys: Object.keys(json).slice(0, 30) },
  );
}

export async function checkAuthSignals(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  html?: string | null,
): Promise<CheckResult> {
  const body =
    html ??
    (await (async () => {
      const res = await safeFetch(deps, target.url);
      return res ? await res.text() : null;
    })());

  if (body == null) {
    return sec('auth_signals', 'unknown', 'Could not load page to inspect auth signals.', {
      reachable: false,
    });
  }

  const authPatterns = [
    /sign\s*in/i,
    /log\s*in/i,
    /sso/i,
    /oauth/i,
    /api[_ ]?key/i,
    /authenticate/i,
    /create\s+(an\s+)?account/i,
  ];
  const hits = authPatterns.filter((re) => re.test(body)).map((re) => re.source);

  if (hits.length >= 2) {
    return sec('auth_signals', 'pass', 'Page appears to require or offer account authentication.', {
      matched: hits,
    });
  }
  if (hits.length === 1) {
    return sec('auth_signals', 'warn', 'Weak auth signal on the public page.', { matched: hits });
  }
  return sec(
    'auth_signals',
    'warn',
    'No clear login/SSO/API-key requirement detected on the homepage.',
    { matched: [] },
  );
}

async function findPolicy(
  body: string,
  targetUrl: string,
  deps: TrustCheckDeps,
  linkRes: RegExp[],
  textRe: RegExp,
  paths: string[],
  keyword: RegExp,
): Promise<{ found: boolean; href?: string; textMention: boolean; probedUrl: string | null }> {
  let href: string | undefined;
  let linkFound = false;
  for (const re of linkRes) {
    const m = body.match(re);
    if (m) {
      linkFound = true;
      href = (m[1] ?? m[0]).slice(0, 200);
      break;
    }
  }
  const textMention = textRe.test(body);
  const origin = new URL(targetUrl).origin;
  let probedUrl: string | null = null;
  for (const path of paths) {
    const res = await safeFetch(deps, origin + path, { method: 'GET' });
    if (res && res.ok) {
      const t = await res.text();
      if (t.length > 400 && keyword.test(t)) {
        probedUrl = res.url;
        break;
      }
    }
  }
  return {
    found: linkFound || textMention || !!probedUrl,
    href: href ?? probedUrl ?? undefined,
    textMention,
    probedUrl,
  };
}

export async function checkPrivacyPolicy(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  html?: string | null,
): Promise<CheckResult> {
  const body =
    html ??
    (await (async () => {
      const res = await safeFetch(deps, target.url);
      return res ? await res.text() : null;
    })());
  if (body == null) {
    return trust('privacy_policy', 'unknown', 'Could not load page to look for a privacy policy.', {
      reachable: false,
    });
  }
  const result = await findPolicy(
    body,
    target.url,
    deps,
    [/href=["']([^"']*privacy[^"']*)["']/i],
    /privacy\s*policy/i,
    ['/privacy', '/privacy-policy', '/legal/privacy', '/policies/privacy'],
    /privacy/i,
  );
  if (result.found) {
    return trust('privacy_policy', 'pass', 'Privacy policy link or page found.', {
      linkOnHomepage: !!result.href,
      href: result.href,
      textMention: result.textMention,
      probedUrl: result.probedUrl,
    });
  }
  return trust('privacy_policy', 'warn', 'No privacy policy link or common path found.', {
    linkOnHomepage: false,
    textMention: false,
  });
}

export async function checkTerms(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  html?: string | null,
): Promise<CheckResult> {
  const body =
    html ??
    (await (async () => {
      const res = await safeFetch(deps, target.url);
      return res ? await res.text() : null;
    })());
  if (body == null) {
    return trust('terms', 'unknown', 'Could not load page to look for terms.', { reachable: false });
  }
  const result = await findPolicy(
    body,
    target.url,
    deps,
    [
      /href=["']([^"']*terms[^"']*)["']/i,
      /href=["']([^"']*tos[^"']*)["']/i,
      /href=["']([^"']*legal[^"']*)["']/i,
    ],
    /terms\s*(of\s*(service|use)|and\s*conditions)/i,
    ['/terms', '/terms-of-service', '/tos', '/legal/terms', '/terms-of-use'],
    /terms/i,
  );
  if (result.found) {
    return trust('terms', 'pass', 'Terms of service / use found.', {
      href: result.href,
      textMention: result.textMention,
      probedUrl: result.probedUrl,
    });
  }
  return trust('terms', 'warn', 'No terms of service link or common path found.', {
    linkOnHomepage: false,
  });
}

export async function checkThirdParties(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  html?: string | null,
): Promise<CheckResult> {
  const body =
    html ??
    (await (async () => {
      const res = await safeFetch(deps, target.url);
      return res ? await res.text() : null;
    })());
  if (body == null) {
    return trust('third_parties', 'unknown', 'Could not load page to inspect third-party scripts.', {
      reachable: false,
    });
  }

  const scriptSrcs = [...body.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
  const hosts = new Set<string>();
  for (const src of scriptSrcs) {
    try {
      hosts.add(new URL(src, target.url).hostname.toLowerCase());
    } catch {
      /* ignore */
    }
  }
  const pageHost = new URL(target.url).hostname.replace(/^www\./, '').toLowerCase();
  const thirdPartyHosts = [...hosts].filter((h) => h !== pageHost && !h.endsWith('.' + pageHost));

  const detected: string[] = [];
  for (const t of KNOWN_TRACKERS) {
    const needle = t.host.replace(/\.$/, '').toLowerCase();
    if (thirdPartyHosts.some((h) => h === needle || h.endsWith('.' + needle) || h.includes(needle))) {
      detected.push(t.name);
    }
  }
  const unique = [...new Set(detected)];

  if (unique.length >= 3) {
    return trust(
      'third_parties',
      'warn',
      `Multiple known trackers/analytics detected: ${unique.join(', ')}.`,
      { scriptCount: scriptSrcs.length, thirdPartyHosts: thirdPartyHosts.slice(0, 40), knownTrackers: unique },
    );
  }
  if (unique.length > 0) {
    return trust('third_parties', 'warn', `Known tracker/analytics detected: ${unique.join(', ')}.`, {
      scriptCount: scriptSrcs.length,
      thirdPartyHosts: thirdPartyHosts.slice(0, 40),
      knownTrackers: unique,
    });
  }
  return trust(
    'third_parties',
    'pass',
    `Observed ${thirdPartyHosts.length} third-party script host(s); no well-known trackers matched.`,
    { scriptCount: scriptSrcs.length, thirdPartyHosts: thirdPartyHosts.slice(0, 40), knownTrackers: [] },
  );
}

export async function checkCompanyIdentity(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  html?: string | null,
): Promise<CheckResult> {
  const body =
    html ??
    (await (async () => {
      const res = await safeFetch(deps, target.url);
      return res ? await res.text() : null;
    })());
  if (body == null) {
    return trust('company_identity', 'unknown', 'Could not load page to inspect identity signals.', {
      reachable: false,
    });
  }

  const signals: string[] = [];
  if (/href=["'][^"']*about/i.test(body) || /about\s+us/i.test(body)) signals.push('about');
  if (/href=["'][^"']*team/i.test(body) || /\bour team\b/i.test(body)) signals.push('team');
  if (/href=["'][^"']*contact/i.test(body) || /\bcontact\s+us\b/i.test(body)) signals.push('contact');
  if (/linkedin\.com\/company\//i.test(body)) signals.push('linkedin-company');
  if (/\b(pty\s*ltd|llc|inc\.|limited|gmbh|a\.?b\.?n\.?)\b/i.test(body)) signals.push('legal-entity');
  if (/href=["'][^"']*company/i.test(body)) signals.push('company');

  if (signals.length >= 2) {
    return trust('company_identity', 'pass', `Company/identity signals found: ${signals.join(', ')}.`, {
      signals,
    });
  }
  if (signals.length === 1) {
    return trust('company_identity', 'warn', `Only weak identity signal: ${signals[0]}.`, { signals });
  }
  return trust('company_identity', 'warn', 'No clear company/team/about identity signals on the homepage.', {
    signals: [],
  });
}

export async function checkRepoHealth(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  if (!target.githubUrl) {
    return trust('repo_health', 'skip', 'No public GitHub repository linked.', {});
  }
  const parsed = parseGithubRepo(target.githubUrl);
  if (!parsed) {
    return trust('repo_health', 'warn', 'GitHub URL could not be parsed.', { githubUrl: target.githubUrl });
  }

  const api = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`;
  const res = await safeFetch(deps, api, {
    headers: { accept: 'application/vnd.github+json' },
  });
  if (!res || res.status === 404) {
    return trust('repo_health', 'fail', 'GitHub repository not found or not public.', {
      owner: parsed.owner,
      repo: parsed.repo,
      status: res?.status ?? null,
    });
  }
  if (!res.ok) {
    return trust('repo_health', 'warn', `GitHub API returned HTTP ${res.status}.`, { status: res.status });
  }

  const data = (await res.json()) as {
    license?: { spdx_id?: string; name?: string } | null;
    pushed_at?: string;
    archived?: boolean;
    stargazers_count?: number;
    open_issues_count?: number;
    html_url?: string;
  };

  const license = data.license?.spdx_id || data.license?.name || null;
  const pushedAt = data.pushed_at ?? null;
  const daysSincePush = pushedAt
    ? Math.floor((Date.now() - new Date(pushedAt).getTime()) / (24 * 60 * 60 * 1000))
    : null;

  const issues: string[] = [];
  if (!license || license === 'NOASSERTION') issues.push('no OSI-style license detected');
  if (data.archived) issues.push('repository is archived');
  if (daysSincePush != null && daysSincePush > 365) issues.push('no push in over a year');

  const evidence = {
    owner: parsed.owner,
    repo: parsed.repo,
    license,
    pushedAt,
    daysSincePush,
    archived: !!data.archived,
    stars: data.stargazers_count ?? 0,
    openIssues: data.open_issues_count ?? 0,
    htmlUrl: data.html_url,
  };

  if (data.archived || (daysSincePush != null && daysSincePush > 365 && !license)) {
    return trust('repo_health', 'fail', `Repository issues: ${issues.join('; ')}.`, evidence);
  }
  if (issues.length) {
    return trust('repo_health', 'warn', `Repository warnings: ${issues.join('; ')}.`, evidence);
  }
  return trust(
    'repo_health',
    'pass',
    `Public repo with license ${license}; last push ${pushedAt}.`,
    evidence,
  );
}

export async function defaultLookupDomainAge(
  hostname: string,
  deps: TrustCheckDeps,
): Promise<DomainAgeResult | null> {
  const res = await safeFetch(deps, `https://rdap.org/domain/${encodeURIComponent(hostname)}`);
  if (!res || !res.ok) return null;
  try {
    const json = (await res.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
    };
    const reg = json.events?.find((e) => e.eventAction === 'registration');
    const registeredAt = reg?.eventDate ?? null;
    let ageDays: number | null = null;
    if (registeredAt) {
      ageDays = Math.floor((Date.now() - new Date(registeredAt).getTime()) / (24 * 60 * 60 * 1000));
    }
    return { registeredAt, ageDays, source: 'rdap.org' };
  } catch {
    return null;
  }
}

export async function checkDomainAge(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  let hostname: string;
  try {
    hostname = new URL(target.url).hostname.replace(/^www\./, '');
  } catch {
    return trust('domain_age', 'skip', 'Could not parse hostname.', {});
  }

  const lookup = deps.lookupDomainAge ?? ((h) => defaultLookupDomainAge(h, deps));
  const result = await lookup(hostname);
  if (!result || result.ageDays == null) {
    return trust('domain_age', 'skip', 'Domain registration date unavailable via RDAP.', {
      hostname,
      source: result?.source ?? null,
    });
  }

  const evidence = {
    hostname,
    registeredAt: result.registeredAt,
    ageDays: result.ageDays,
    source: result.source,
  };
  if (result.ageDays < 30) {
    return trust('domain_age', 'fail', `Domain is only ${result.ageDays} days old.`, evidence);
  }
  if (result.ageDays < 180) {
    return trust('domain_age', 'warn', `Domain is ${result.ageDays} days old (under 6 months).`, evidence);
  }
  return trust(
    'domain_age',
    'pass',
    `Domain is about ${Math.floor(result.ageDays / 30)} months old.`,
    evidence,
  );
}

export async function checkSecurityContact(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  html?: string | null,
): Promise<CheckResult> {
  const paths = ['/.well-known/security.txt', '/security.txt'];
  for (const path of paths) {
    try {
      const u = new URL(path, target.url);
      const res = await safeFetch(deps, u.toString());
      if (res && res.ok) {
        const text = await res.text();
        if (/contact\s*:/i.test(text) || /mailto:/i.test(text) || text.length > 40) {
          return sec('security_contact', 'pass', `Found security contact at ${path}.`, {
            path,
            status: res.status,
            preview: text.slice(0, 200),
          });
        }
      }
    } catch {
      /* try next */
    }
  }
  const body = html ?? null;
  if (body && /security@|responsible\s*disclosure|vulnerability\s*disclosure/i.test(body)) {
    return sec(
      'security_contact',
      'pass',
      'Homepage mentions security / disclosure contact.',
      { homepageMention: true },
    );
  }
  if (body == null) {
    return sec('security_contact', 'unknown', 'Could not load page to look for security contact.', {
      reachable: false,
    });
  }
  return sec('security_contact', 'warn', 'No security.txt or obvious disclosure contact found.', {
    pathsChecked: paths,
  });
}

/** Run the full dual-score suite. */
export async function runTrustChecks(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<DualTrustReport> {
  const home = await safeFetch(deps, target.url, { method: 'GET' });
  const html = home ? await home.text() : null;

  const checks = await Promise.all([
    checkHttpsTls(target, deps),
    checkSecurityHeaders(target, deps, home),
    checkExposedSecrets(target, deps),
    checkKnownVulnerabilities(target, deps),
    checkMcpPermissions(target, deps),
    checkAuthSignals(target, deps, html),
    checkSecurityContact(target, deps, html),
    checkPrivacyPolicy(target, deps, html),
    checkTerms(target, deps, html),
    checkThirdParties(target, deps, html),
    checkCompanyIdentity(target, deps, html),
    checkRepoHealth(target, deps),
    checkDomainAge(target, deps),
  ]);

  const now = deps.now?.() ?? new Date();
  return buildDualReport(checks, now.toISOString());
}
