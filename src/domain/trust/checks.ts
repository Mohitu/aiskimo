/**
 * Automated Security (S1–S7) + Trust (T1–T6) checks — docs/methodology.md.
 *
 * Network I/O goes through injected `fetch` so tests run offline.
 * safeFetch never auto-follows redirects; every hop is validated for SSRF.
 */

import type { ListingKind } from '@/domain/listings/types';
import {
  assertPublicHttpsUrl,
  assertPublicHttpsUrlResolved,
  isBlockedRedirectUrl,
  type DnsLookup,
} from '@/domain/ssrf/publicUrl';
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
  /** Optional DNS resolver for SSRF (Node dns or Cloudflare). */
  dnsLookup?: DnsLookup;
  /** GitHub personal access token / fine-grained token for authenticated API (5k req/hr). */
  githubToken?: string;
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
    points: status === 'skip' || status === 'unknown' ? 0 : points,
    maxPoints: weight,
    scoringNote,
  };
}

function sec(
  id: SecurityCheckId,
  status: CheckStatus,
  summary: string,
  evidence: Record<string, unknown>,
) {
  return finish(id, 'security', status, summary, evidence, SECURITY_WEIGHTS[id]);
}

function trust(
  id: TrustCheckId,
  status: CheckStatus,
  summary: string,
  evidence: Record<string, unknown>,
) {
  return finish(id, 'trust', status, summary, evidence, TRUST_WEIGHTS[id]);
}

async function assertFetchUrl(deps: TrustCheckDeps, url: string): Promise<void> {
  // Hostname literals always blocked. DNS resolution runs when the Worker/CI
  // injects dnsLookup (DoH); without it, skip auto node:dns so unit tests stay
  // deterministic offline.
  if (deps.dnsLookup) {
    await assertPublicHttpsUrlResolved(url, 'fetch', deps.dnsLookup);
  } else {
    assertPublicHttpsUrl(url, 'fetch');
  }
}

/**
 * Fetch without automatic redirects. Validate every Location hop.
 * Returns the final non-redirect response, or null on failure / SSRF block.
 */
export async function safeFetch(
  deps: TrustCheckDeps,
  url: string,
  init?: RequestInit,
  maxRedirects = 5,
): Promise<Response | null> {
  let current = url;
  for (let i = 0; i <= maxRedirects; i++) {
    try {
      await assertFetchUrl(deps, current);
    } catch {
      return null;
    }
    let res: Response | null | undefined;
    try {
      res = await deps.fetch(current, {
        redirect: 'manual',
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
    if (!res) return null;

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      let next: string;
      try {
        next = new URL(loc, current).toString();
      } catch {
        return null;
      }
      if (isBlockedRedirectUrl(next)) return null;
      current = next;
      continue;
    }
    return res;
  }
  return null;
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

/** S1 — Transport security */
export async function checkTransportSecurity(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  let parsed: URL;
  try {
    parsed = new URL(target.url);
  } catch {
    return sec('transport_security', 'fail', 'URL is not parseable.', { url: target.url });
  }
  if (parsed.protocol === 'http:') {
    return sec('transport_security', 'fail', 'Site is not served over HTTPS.', {
      protocol: parsed.protocol,
      url: target.url,
    });
  }
  if (parsed.protocol !== 'https:') {
    return sec('transport_security', 'fail', 'Unsupported URL scheme.', {
      protocol: parsed.protocol,
    });
  }

  const res = await safeFetch(deps, target.url, { method: 'GET' });
  if (!res) {
    return sec('transport_security', 'unknown', 'Could not reach the site over HTTPS.', {
      url: target.url,
      reachable: false,
    });
  }

  // Probe HTTP→HTTPS redirect (best-effort; SSRF-safe)
  let httpRedirects = false;
  try {
    const httpUrl = new URL(target.url);
    httpUrl.protocol = 'http:';
    // Only probe if hostname is not a literal private IP
    assertPublicHttpsUrl(target.url, 'probe');
    const probe = await deps.fetch(httpUrl.toString(), {
      redirect: 'manual',
      method: 'GET',
      headers: { 'user-agent': 'AIskimoTrustCheck/2.0 (+https://aiskimo.com)' },
    });
    if (probe.status >= 300 && probe.status < 400) {
      const loc = probe.headers.get('location') || '';
      httpRedirects = /^https:/i.test(loc) || loc.startsWith('https:');
    }
  } catch {
    /* ignore probe failures */
  }

  if (httpRedirects) {
    return sec(
      'transport_security',
      'pass',
      `Reached over HTTPS (HTTP ${res.status}); HTTP redirects to HTTPS.`,
      { url: target.url, status: res.status, httpRedirects: true, reachable: true },
    );
  }
  return sec(
    'transport_security',
    'warn',
    `Reached over HTTPS (HTTP ${res.status}); HTTP→HTTPS redirect not confirmed.`,
    { url: target.url, status: res.status, httpRedirects: false, reachable: true },
  );
}

/** @deprecated use checkTransportSecurity */
export const checkHttpsTls = checkTransportSecurity;

/** S7 — Web security configuration */
export async function checkWebSecurityConfig(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  cached?: Response | null,
): Promise<CheckResult> {
  const res = cached ?? (await safeFetch(deps, target.url, { method: 'GET' }));
  if (!res) {
    return sec('web_security_config', 'unknown', 'Could not fetch headers.', { reachable: false });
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
    // Soft finding: missing headers are WARN, not FAIL (v0.5).
    return sec('web_security_config', 'warn', 'No common security headers observed.', {
      present,
      missing,
      values,
    });
  }
  if (hasHsts && present.length >= 3) {
    return sec(
      'web_security_config',
      'pass',
      `Found ${present.length}/${SECURITY_HEADERS.length} security headers including HSTS.`,
      { present, missing, values },
    );
  }
  return sec(
    'web_security_config',
    'warn',
    `Partial security headers (${present.length}/${SECURITY_HEADERS.length}). Missing: ${missing.join(', ')}.`,
    { present, missing, values },
  );
}

/** @deprecated use checkWebSecurityConfig */
export const checkSecurityHeaders = checkWebSecurityConfig;

/** S2 — Authentication */
export async function checkAuthentication(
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
    return sec('authentication', 'unknown', 'Could not load page to inspect auth signals.', {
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
    return sec('authentication', 'pass', 'Page appears to require or offer account authentication.', {
      matched: hits,
    });
  }
  if (hits.length === 1) {
    return sec('authentication', 'warn', 'Weak auth signal on the public page.', { matched: hits });
  }
  // Missing evidence is Unknown — never half-credit for silence.
  return sec(
    'authentication',
    'unknown',
    'No clear login/SSO/API-key requirement detected on the homepage.',
    { matched: [] },
  );
}

/** @deprecated */
export const checkAuthSignals = checkAuthentication;

/** S3 — Permissions and least privilege */
export async function checkPermissions(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  const hasMcpSurface = target.kind === 'mcp_server' || Boolean(target.mcpEndpoint);
  if (!hasMcpSurface && !target.githubUrl) {
    // Hosted product with no permission manifest — unknown, not skip (still applicable for remote tools)
    if (target.kind === 'tool' || target.kind === 'agent') {
      return sec(
        'permissions',
        'unknown',
        'No MCP endpoint or public repo to inspect requested permissions.',
        { kind: target.kind },
      );
    }
    return sec('permissions', 'unknown', 'No permission manifest available.', {});
  }

  if (!hasMcpSurface && target.githubUrl) {
    // Sample README for permission claims
    const parsed = parseGithubRepo(target.githubUrl);
    if (!parsed) {
      return sec('permissions', 'unknown', 'GitHub URL could not be parsed for permissions.', {});
    }
    const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/HEAD/README.md`;
    const res = await safeFetch(deps, rawUrl);
    if (!res || !res.ok) {
      return sec('permissions', 'unknown', 'Could not read README for permission claims.', {
        owner: parsed.owner,
        repo: parsed.repo,
      });
    }
    const text = await res.text();
    const risky = RISKY_MCP_TOOLS.filter((r) => new RegExp(`\\b${r}\\b`, 'i').test(text));
    if (risky.length) {
      return sec(
        'permissions',
        'warn',
        `README mentions broad access terms: ${risky.slice(0, 5).join(', ')}.`,
        { risky, source: 'readme' },
      );
    }
    return sec(
      'permissions',
      'pass',
      'README sampled; no obviously unrestricted shell/filesystem/credential claims.',
      { risky: [], source: 'readme' },
    );
  }

  const endpoint = target.mcpEndpoint || target.url;
  const res = await safeFetch(deps, endpoint);
  if (!res) {
    return sec('permissions', 'unknown', 'MCP endpoint was not reachable.', {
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
      'permissions',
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
      'permissions',
      'warn',
      `MCP manifest declares ${toolNames.length} tool(s); risky names: ${risky.join(', ')}.`,
      { endpoint, toolNames, risky, permissions },
    );
  }

  if (toolNames.length || permissions) {
    return sec(
      'permissions',
      'pass',
      `MCP-like JSON found with ${toolNames.length} tool(s); no obviously risky tool names matched.`,
      { endpoint, toolNames, permissions, keys: Object.keys(json).slice(0, 30) },
    );
  }

  return sec(
    'permissions',
    'warn',
    'JSON found at MCP endpoint but tools/permissions were not obvious.',
    { endpoint, keys: Object.keys(json).slice(0, 30) },
  );
}

/** @deprecated */
export const checkMcpPermissions = checkPermissions;

/** Cap concurrent GitHub advisories queries across rescans so we get real results. */
const ADVISORIES_MAX_IN_FLIGHT = 2;
let advisoriesInFlight = 0;
const advisoriesWaiters: Array<() => void> = [];

async function withAdvisoriesSlot<T>(fn: () => Promise<T>): Promise<T> {
  while (advisoriesInFlight >= ADVISORIES_MAX_IN_FLIGHT) {
    await new Promise<void>((resolve) => {
      advisoriesWaiters.push(resolve);
    });
  }
  advisoriesInFlight += 1;
  try {
    return await fn();
  } finally {
    advisoriesInFlight -= 1;
    const next = advisoriesWaiters.shift();
    if (next) next();
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function githubApiHeaders(deps: TrustCheckDeps): Record<string, string> {
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
  };
  if (deps.githubToken) {
    headers.authorization = `Bearer ${deps.githubToken}`;
  }
  return headers;
}

/** Retry GitHub advisories on 429/503 with exponential backoff. */
export async function fetchAdvisoriesWithRetry(
  deps: TrustCheckDeps,
  url: string,
  opts: { attempts?: number; baseDelayMs?: number } = {},
): Promise<Response | null> {
  const attempts = opts.attempts ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 300;
  let last: Response | null = null;
  for (let i = 0; i < attempts; i++) {
    last = await safeFetch(deps, url, {
      headers: githubApiHeaders(deps),
    });
    if (!last) return null;
    if (last.status !== 429 && last.status !== 503) return last;
    if (i < attempts - 1) {
      const delay = Math.min(4000, baseDelayMs * 2 ** i) + Math.floor(Math.random() * 120);
      await sleepMs(delay);
    }
  }
  return last;
}

/** Incomplete advisories check — lowers coverage only; never a tile finding. */
function advisoriesIncomplete(evidence: Record<string, unknown>): CheckResult {
  return sec(
    'known_vulnerabilities',
    'unknown',
    'Advisories check not completed.',
    { incomplete: true, ...evidence },
  );
}

/** S4 — Known vulnerabilities */
export async function checkKnownVulnerabilities(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  if (!target.githubUrl) {
    return sec(
      'known_vulnerabilities',
      'unknown',
      'No GitHub repository linked; advisory surface unavailable.',
      {},
    );
  }
  const parsed = parseGithubRepo(target.githubUrl);
  if (!parsed) {
    return sec('known_vulnerabilities', 'unknown', 'GitHub URL could not be parsed.', {});
  }

  const url = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/security-advisories`;
  const res = await withAdvisoriesSlot(() => fetchAdvisoriesWithRetry(deps, url));

  if (!res || res.status === 404 || res.status === 403) {
    return sec(
      'known_vulnerabilities',
      'unknown',
      'GitHub security advisories are not publicly listed for this repository.',
      { status: res?.status ?? null },
    );
  }
  if (res.status === 429 || res.status === 503) {
    // Rate limit / upstream overload: incomplete evidence, not a tool finding.
    return advisoriesIncomplete({ status: res.status });
  }
  if (!res.ok) {
    return advisoriesIncomplete({ status: res.status });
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
  // FAIL only for critical / exploited / malicious; high-only is WARN (v0.5).
  const status: CheckStatus = critical.length ? 'fail' : 'warn';
  return sec(
    'known_vulnerabilities',
    status,
    `${open.length} published advisory(ies); critical=${critical.length}, high=${high.length}.`,
    {
      count: open.length,
      kev: false,
      malicious: false,
      critical: critical.length > 0,
      items: open.slice(0, 10).map((a) => ({
        id: a.ghsa_id,
        severity: a.severity,
        summary: a.summary,
      })),
    },
  );
}

/** S5 — Dependencies and release integrity */
export async function checkDependenciesIntegrity(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  if (!target.githubUrl) {
    return sec(
      'dependencies_integrity',
      'unknown',
      'Hosted product with no linked repository; dependency provenance unavailable.',
      {},
    );
  }
  const parsed = parseGithubRepo(target.githubUrl);
  if (!parsed) {
    return sec('dependencies_integrity', 'unknown', 'GitHub URL could not be parsed.', {});
  }

  const files = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'Cargo.lock', 'go.sum'];
  const found: string[] = [];
  for (const path of files) {
    const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/HEAD/${path}`;
    const res = await safeFetch(deps, rawUrl);
    if (res && res.ok) found.push(path);
  }

  const releasesUrl = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases?per_page=1`;
  const rel = await safeFetch(deps, releasesUrl, {
    headers: githubApiHeaders(deps),
  });
  let hasRelease = false;
  if (rel && rel.ok) {
    const data = (await rel.json()) as unknown[];
    hasRelease = Array.isArray(data) && data.length > 0;
  }

  const evidence = { owner: parsed.owner, repo: parsed.repo, lockfiles: found, hasRelease };
  if (found.length && hasRelease) {
    return sec(
      'dependencies_integrity',
      'pass',
      `Lockfile(s) present (${found.join(', ')}) and at least one GitHub release.`,
      evidence,
    );
  }
  if (found.length || hasRelease) {
    return sec(
      'dependencies_integrity',
      'warn',
      'Partial release/dependency traceability on the public repository.',
      evidence,
    );
  }
  return sec(
    'dependencies_integrity',
    'warn',
    'No lockfile or releases found on the public repository.',
    evidence,
  );
}

/** S6 — Maintenance */
export async function checkMaintenance(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  if (!target.githubUrl) {
    // Try Last-Modified on homepage
    const res = await safeFetch(deps, target.url, { method: 'GET' });
    if (!res) {
      return sec('maintenance', 'unknown', 'No repository and homepage unreachable.', {});
    }
    const lm = res.headers.get('last-modified');
    if (!lm) {
      return sec(
        'maintenance',
        'unknown',
        'No repository linked and no Last-Modified header on the homepage.',
        {},
      );
    }
    const ageDays = Math.floor((Date.now() - new Date(lm).getTime()) / 86400000);
    if (ageDays <= 180) {
      return sec('maintenance', 'pass', `Homepage Last-Modified within 180 days (${ageDays}d).`, {
        lastModified: lm,
        ageDays,
        source: 'last-modified',
      });
    }
    if (ageDays <= 365) {
      return sec('maintenance', 'warn', `Homepage Last-Modified ${ageDays} days ago.`, {
        lastModified: lm,
        ageDays,
        source: 'last-modified',
      });
    }
    return sec('maintenance', 'fail', `Homepage Last-Modified more than a year ago (${ageDays}d).`, {
      lastModified: lm,
      ageDays,
      source: 'last-modified',
    });
  }

  const parsed = parseGithubRepo(target.githubUrl);
  if (!parsed) {
    return sec('maintenance', 'unknown', 'GitHub URL could not be parsed.', {});
  }
  const api = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`;
  const res = await safeFetch(deps, api, {
    headers: githubApiHeaders(deps),
  });
  if (!res || res.status === 429 || res.status === 503) {
    return sec('maintenance', 'unknown', 'GitHub check not completed.', {
      status: res?.status ?? null,
      incomplete: true,
    });
  }
  if (!res.ok) {
    return sec('maintenance', 'unknown', 'GitHub check not completed.', {
      status: res.status,
      incomplete: true,
    });
  }
  const data = (await res.json()) as {
    pushed_at?: string;
    archived?: boolean;
    updated_at?: string;
  };
  if (data.archived) {
    // Archived alone is WARN; serious only when paired with critical vulns at label time.
    return sec('maintenance', 'warn', 'Repository is archived.', {
      archived: true,
      pushedAt: data.pushed_at,
    });
  }
  const pushedAt = data.pushed_at ?? data.updated_at;
  if (!pushedAt) {
    return sec('maintenance', 'unknown', 'No push/update timestamp from GitHub.', {});
  }
  const ageDays = Math.floor((Date.now() - new Date(pushedAt).getTime()) / 86400000);
  const evidence = { pushedAt, ageDays, archived: false, source: 'github' };
  if (ageDays <= 180) {
    return sec('maintenance', 'pass', `Last push within 180 days (${ageDays}d).`, evidence);
  }
  if (ageDays <= 365) {
    return sec('maintenance', 'warn', `Last push ${ageDays} days ago.`, evidence);
  }
  return sec('maintenance', 'fail', `No maintenance for more than 365 days (${ageDays}d).`, evidence);
}

async function findPolicy(
  body: string,
  targetUrl: string,
  deps: TrustCheckDeps,
  linkRes: RegExp[],
  textRe: RegExp,
  paths: string[],
  keyword: RegExp,
): Promise<{
  found: boolean;
  href?: string;
  textMention: boolean;
  probedUrl: string | null;
  policyText?: string;
}> {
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
  let policyText: string | undefined;
  for (const path of paths) {
    const res = await safeFetch(deps, origin + path, { method: 'GET' });
    if (res && res.ok) {
      const t = await res.text();
      if (t.length > 400 && keyword.test(t)) {
        probedUrl = res.url || origin + path;
        policyText = t.slice(0, 8000);
        break;
      }
    }
  }
  if (!policyText && href) {
    try {
      const abs = new URL(href, targetUrl).toString();
      if (!isBlockedRedirectUrl(abs) || abs.startsWith('https:')) {
        const res = await safeFetch(deps, abs);
        if (res && res.ok) policyText = (await res.text()).slice(0, 8000);
      }
    } catch {
      /* ignore */
    }
  }
  return {
    found: linkFound || textMention || !!probedUrl,
    href: href ?? probedUrl ?? undefined,
    textMention,
    probedUrl,
    policyText,
  };
}

/** T2 — Privacy policy */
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
  // Soft finding: missing privacy policy is WARN, not FAIL (v0.5).
  return trust('privacy_policy', 'warn', 'No privacy policy link or common path found.', {
    linkOnHomepage: false,
    textMention: false,
  });
}

/** T3 — Data collection, retention and deletion */
export async function checkDataRetention(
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
    return trust('data_retention', 'unknown', 'Could not load page for retention language.', {
      reachable: false,
    });
  }
  const policy = await findPolicy(
    body,
    target.url,
    deps,
    [/href=["']([^"']*privacy[^"']*)["']/i],
    /privacy\s*policy/i,
    ['/privacy', '/privacy-policy', '/legal/privacy'],
    /privacy/i,
  );
  const text = `${body}\n${policy.policyText ?? ''}`;
  const hasCollection = /collect|personal\s+data|information\s+we\s+collect/i.test(text);
  const hasRetention = /retain|retention|stored\s+for|how\s+long/i.test(text);
  const hasDeletion = /delet(e|ion)|erasure|right\s+to\s+be\s+forgotten|remove\s+your\s+data/i.test(
    text,
  );
  const explained = [hasCollection, hasRetention, hasDeletion].filter(Boolean).length;
  const evidence = {
    hasCollection,
    hasRetention,
    hasDeletion,
    href: policy.href,
    vendorDeclared: true,
  };
  if (explained === 3) {
    return trust(
      'data_retention',
      'pass',
      'Policy language covers collection, retention, and deletion.',
      evidence,
    );
  }
  if (explained > 0) {
    return trust(
      'data_retention',
      'warn',
      `Only ${explained}/3 of collection, retention, and deletion are explained.`,
      evidence,
    );
  }
  if (/indefinite|unlimited\s+retention|as\s+long\s+as\s+we\s+wish/i.test(text) && !hasDeletion) {
    return trust(
      'data_retention',
      'fail',
      'Policy suggests unrestricted retention without a deletion option.',
      evidence,
    );
  }
  return trust(
    'data_retention',
    'unknown',
    'Could not find collection/retention/deletion language.',
    evidence,
  );
}

/** T4 — Training and sharing */
export async function checkTrainingSharing(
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
    return trust('training_sharing', 'unknown', 'Could not load page for training/sharing signals.', {
      reachable: false,
    });
  }

  const policy = await findPolicy(
    body,
    target.url,
    deps,
    [/href=["']([^"']*privacy[^"']*)["']/i],
    /privacy\s*policy/i,
    ['/privacy', '/privacy-policy'],
    /privacy/i,
  );
  const text = `${body}\n${policy.policyText ?? ''}`;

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

  const mentionsTraining = /train(ing)?\s+(our\s+)?(models?|ai)|improve\s+our\s+models?/i.test(text);
  const optOut = /opt[\s-]?out|do\s+not\s+train|control/i.test(text);
  const shares = /share[sd]?\s+with\s+third|third[\s-]part(y|ies)|service\s+providers/i.test(text);

  const evidence = {
    knownTrackers: unique,
    thirdPartyHosts: thirdPartyHosts.slice(0, 40),
    mentionsTraining,
    optOut,
    shares,
    vendorDeclared: true,
  };

  if (mentionsTraining && !optOut) {
    return trust(
      'training_sharing',
      'fail',
      'Training use disclosed without a clear user control / opt-out.',
      evidence,
    );
  }
  if (mentionsTraining && optOut) {
    return trust(
      'training_sharing',
      'pass',
      'Training practices disclosed with a documented control.',
      evidence,
    );
  }
  // Never mention model training → Unknown (even when a privacy page exists).
  return trust(
    'training_sharing',
    'unknown',
    policy.policyText
      ? 'Privacy page found but it never mentions model training; training/sharing status is unknown.'
      : 'No training/sharing disclosure found on sampled pages.',
    evidence,
  );
}

/** @deprecated */
export const checkThirdParties = checkTrainingSharing;

/** T1 — Publisher identity */
export async function checkPublisherIdentity(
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
    return trust('publisher_identity', 'unknown', 'Could not load page to inspect identity signals.', {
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
  if (target.githubUrl && parseGithubRepo(target.githubUrl)) signals.push('github-link');

  if (signals.length >= 2) {
    return trust(
      'publisher_identity',
      'pass',
      `Publisher/identity signals found: ${signals.join(', ')}.`,
      { signals },
    );
  }
  if (signals.length === 1) {
    return trust(
      'publisher_identity',
      'warn',
      `Publisher named with limited verification: ${signals[0]}.`,
      { signals },
    );
  }
  return trust(
    'publisher_identity',
    'warn',
    'No clear company/team/about identity signals on the homepage.',
    { signals: [] },
  );
}

/** @deprecated */
export const checkCompanyIdentity = checkPublisherIdentity;

/** T5 — Security and incident disclosure */
export async function checkSecurityDisclosure(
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
          const hasProcess = /policy|acknowledg|disclosure/i.test(text);
          return trust(
            'security_disclosure',
            hasProcess ? 'pass' : 'warn',
            hasProcess
              ? `Found security.txt with contact and disclosure signals at ${path}.`
              : `Found security contact at ${path}.`,
            { path, status: res.status, preview: text.slice(0, 200), hasProcess },
          );
        }
      }
    } catch {
      /* try next */
    }
  }
  const body = html ?? null;
  if (body && /security@|responsible\s*disclosure|vulnerability\s*disclosure/i.test(body)) {
    return trust(
      'security_disclosure',
      'warn',
      'Homepage mentions security / disclosure contact (general contact only).',
      { homepageMention: true },
    );
  }
  if (body == null) {
    return trust(
      'security_disclosure',
      'unknown',
      'Could not load page to look for security contact.',
      { reachable: false },
    );
  }
  // Soft finding: missing security.txt / disclosure is WARN, not FAIL (v0.5).
  return trust('security_disclosure', 'warn', 'No security.txt or obvious disclosure contact found.', {
    pathsChecked: paths,
  });
}

/** @deprecated */
export const checkSecurityContact = checkSecurityDisclosure;

/** T6 — Ownership and change transparency */
export async function checkOwnershipTransparency(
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
    return trust('ownership_transparency', 'unknown', 'Could not load page for ownership signals.', {
      reachable: false,
    });
  }

  const signals: string[] = [];
  if (/changelog|release\s+notes|what.?s\s+new/i.test(body)) signals.push('changelog');
  if (/acquired|acquisition|under\s+new\s+ownership/i.test(body)) signals.push('ownership-change');
  if (/href=["'][^"']*(about|company|legal)/i.test(body)) signals.push('about-or-legal');
  if (target.githubUrl) signals.push('public-repo');

  // Domain age as weak ownership continuity signal
  let ageDays: number | null = null;
  try {
    const hostname = new URL(target.url).hostname.replace(/^www\./, '');
    const lookup = deps.lookupDomainAge ?? ((h) => defaultLookupDomainAge(h, deps));
    const result = await lookup(hostname);
    ageDays = result?.ageDays ?? null;
    if (ageDays != null && ageDays >= 180) signals.push('established-domain');
  } catch {
    /* ignore */
  }

  const evidence = { signals, ageDays };
  if (signals.includes('changelog') && signals.length >= 2) {
    return trust(
      'ownership_transparency',
      'pass',
      `Ownership/change transparency signals: ${signals.join(', ')}.`,
      evidence,
    );
  }
  if (signals.length >= 1) {
    return trust(
      'ownership_transparency',
      'warn',
      `Partial ownership/change documentation: ${signals.join(', ')}.`,
      evidence,
    );
  }
  return trust(
    'ownership_transparency',
    'unknown',
    'No ownership or change-history signals found on sampled pages.',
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

/** @deprecated — domain age folded into ownership_transparency / publisher signals */
export async function checkDomainAge(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  return checkOwnershipTransparency(target, deps);
}

/** @deprecated — secrets sampling is no longer a dedicated Security check */
export async function checkExposedSecrets(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  // Keep export for older tests; map into dependencies integrity probe surface.
  return checkDependenciesIntegrity(target, deps);
}

/** @deprecated */
export async function checkRepoHealth(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<CheckResult> {
  return checkMaintenance(target, deps);
}

/** @deprecated */
export async function checkTerms(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
  html?: string | null,
): Promise<CheckResult> {
  return checkDataRetention(target, deps, html);
}

/** Run the full dual-score suite (S1–S7 + T1–T6). */
export async function runTrustChecks(
  target: TrustCheckTarget,
  deps: TrustCheckDeps,
): Promise<DualTrustReport> {
  const home = await safeFetch(deps, target.url, { method: 'GET' });
  const html = home ? await home.clone().text() : null;

  const checks = await Promise.all([
    checkTransportSecurity(target, deps),
    checkAuthentication(target, deps, html),
    checkPermissions(target, deps),
    checkKnownVulnerabilities(target, deps),
    checkDependenciesIntegrity(target, deps),
    checkMaintenance(target, deps),
    checkWebSecurityConfig(target, deps, home),
    checkPublisherIdentity(target, deps, html),
    checkPrivacyPolicy(target, deps, html),
    checkDataRetention(target, deps, html),
    checkTrainingSharing(target, deps, html),
    checkSecurityDisclosure(target, deps, html),
    checkOwnershipTransparency(target, deps, html),
  ]);

  const now = deps.now?.() ?? new Date();
  return buildDualReport(checks, now.toISOString());
}
