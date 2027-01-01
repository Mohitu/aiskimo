/**
 * Shared shapes and dedupe helpers for catalogue importers.
 * Prefer real public facts only — no invented marketing copy.
 */

import type { ListingKind, ListingSubmission } from './types';
import { LISTING_CATEGORIES } from './types';
import { validateSubmission } from './validate';
import { assertPublicHttpsUrl } from '@/domain/ssrf/publicUrl';

export type ImportSourceId = 'mcp-registry' | 'github-topic' | 'well-known-public';

export interface ImportCandidate {
  name: string;
  url: string;
  githubUrl?: string;
  mcpEndpoint?: string;
  description: string;
  kind: ListingKind;
  categories: string[];
  builtWith: string[];
  sourceId: ImportSourceId;
  /** Optional topic / registry name for debugging. */
  sourceRef?: string;
  /** SPDX-ish licence when the source exposes one. */
  license?: string;
}

/** Normalize a GitHub repo URL to https://github.com/owner/repo (no .git, no trailing slash). */
export function normalizeGithubRepoUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;
  // git@github.com:owner/repo.git
  const ssh = value.match(/^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/i);
  if (ssh) return `https://github.com/${ssh[1].toLowerCase()}/${ssh[2].toLowerCase()}`;
  try {
    if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
    const u = new URL(value);
    if (!/(^|\.)github\.com$/i.test(u.hostname)) return null;
    const parts = u.pathname.replace(/\.git$/i, '').split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0].toLowerCase();
    const repo = parts[1].toLowerCase().replace(/\.git$/i, '');
    if (!owner || !repo || owner === 'topics' || owner === 'search') return null;
    return `https://github.com/${owner}/${repo}`;
  } catch {
    return null;
  }
}

/** Subpath under a GitHub repo (monorepo package), empty when the URL is the repo root. */
export function githubRepoSubpath(raw: string | undefined | null): string {
  if (!raw) return '';
  try {
    let value = raw.trim();
    if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
    const u = new URL(value);
    if (!/(^|\.)github\.com$/i.test(u.hostname)) return '';
    const parts = u.pathname.replace(/\.git$/i, '').split('/').filter(Boolean);
    if (parts.length <= 2) return '';
    // Drop GitHub UI prefixes; keep package / folder identity.
    const rest = parts.slice(2);
    if (rest[0] === 'tree' || rest[0] === 'blob') {
      return rest.slice(2).join('/').toLowerCase();
    }
    return rest.join('/').toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Canonical key for matching product / registry / GitHub URLs.
 * Lowercases host (and path, so GitHub owner/repo and npm/PyPI package names match),
 * strips www., trailing slash, .git, query, and fragment; ignores http vs https;
 * accepts bare domains (e2b.dev) and host/path without a scheme.
 */
export function normalizeListingUrlKey(raw: string): string {
  let value = raw.trim();
  if (!value) return '';
  // git@github.com:owner/repo(.git) → comparable https form
  const ssh = value.match(/^git@([^:]+):(.+)$/i);
  if (ssh) value = `https://${ssh[1]}/${ssh[2]}`;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const u = new URL(value);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    const path = u.pathname
      .replace(/\.git$/i, '')
      .replace(/\/+$/, '')
      .toLowerCase();
    return `${host}${path}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

/** True when two URLs refer to the same install target under normalizeListingUrlKey. */
export function listingUrlsMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a?.trim() || !b?.trim()) return false;
  const ka = normalizeListingUrlKey(a);
  const kb = normalizeListingUrlKey(b);
  if (ka && kb && ka === kb) return true;
  const ra = normalizeGithubRepoUrl(a);
  const rb = normalizeGithubRepoUrl(b);
  return Boolean(ra && rb && ra === rb);
}

/**
 * Primary dedupe key. Monorepo subfolders stay distinct.
 * Repo-root GitHub URLs collapse with matching website URLs via secondary keys.
 */
export function importDedupeKey(
  candidate: Pick<ImportCandidate, 'url' | 'githubUrl' | 'mcpEndpoint' | 'sourceRef' | 'kind'>,
): string {
  const repo = normalizeGithubRepoUrl(candidate.githubUrl) || normalizeGithubRepoUrl(candidate.url);
  if (repo) {
    const sub =
      githubRepoSubpath(candidate.githubUrl) ||
      githubRepoSubpath(candidate.url) ||
      githubRepoSubpath(candidate.mcpEndpoint);
    if (sub) return `repo:${repo}#${sub}`;
    // Distinct MCP Registry packages that share one monorepo root.
    if (candidate.kind === 'mcp_server' && candidate.sourceRef?.trim()) {
      return `repo:${repo}#pkg:${candidate.sourceRef.trim().toLowerCase()}`;
    }
    return `repo:${repo}`;
  }
  if (candidate.mcpEndpoint) {
    try {
      return `mcp:${normalizeListingUrlKey(candidate.mcpEndpoint)}`;
    } catch {
      /* fall through */
    }
  }
  return `url:${normalizeListingUrlKey(candidate.url)}`;
}

function candidateScore(x: ImportCandidate): number {
  return (x.description?.length || 0) + (x.categories?.length || 0) * 10 + (x.mcpEndpoint ? 20 : 0);
}

/** Distinct monorepo packages must not collapse just because they share a homepage URL. */
export function importKeysCompatible(a: string, b: string): boolean {
  if (a === b) return true;
  const aSpec = a.includes('#');
  const bSpec = b.includes('#');
  if (aSpec && bSpec) return false;
  if (aSpec || bSpec) {
    const specific = aSpec ? a : b;
    const other = aSpec ? b : a;
    // repo:owner/repo may merge with a website key, but not with a different package key.
    return other.startsWith('url:') || other.startsWith('mcp:') || specific.startsWith(other);
  }
  return true;
}

export function dedupeImportCandidates(entries: ImportCandidate[]): ImportCandidate[] {
  const map = new Map<string, ImportCandidate>();
  const alias = new Map<string, string>(); // secondary key → primary key

  const remember = (key: string, e: ImportCandidate) => {
    const prev = map.get(key);
    if (!prev || candidateScore(e) > candidateScore(prev)) map.set(key, e);
  };

  const resolveAlias = (secondary: string, primary: string): string | undefined => {
    const hit = alias.get(secondary);
    if (!hit) return undefined;
    return importKeysCompatible(hit, primary) ? hit : undefined;
  };

  for (const e of entries) {
    const primary = importDedupeKey(e);
    const urlKey = `url:${normalizeListingUrlKey(e.url)}`;
    const mcpKey = e.mcpEndpoint ? `mcp:${normalizeListingUrlKey(e.mcpEndpoint)}` : '';
    const existingPrimary =
      (map.has(primary) && primary) ||
      resolveAlias(urlKey, primary) ||
      (mcpKey ? resolveAlias(mcpKey, primary) : undefined) ||
      primary;

    remember(existingPrimary, e);
    if (!alias.has(urlKey) || importKeysCompatible(alias.get(urlKey)!, existingPrimary)) {
      alias.set(urlKey, existingPrimary);
    }
    if (mcpKey && (!alias.has(mcpKey) || importKeysCompatible(alias.get(mcpKey)!, existingPrimary))) {
      alias.set(mcpKey, existingPrimary);
    }
    alias.set(primary, existingPrimary);
  }
  return [...map.values()];
}

const CATEGORY_SET = new Set<string>(LISTING_CATEGORIES);

/** Map free text into known listing categories (additive). */
export function categorizeImportText(text: string, base: string[] = []): string[] {
  const categories = [...base];
  const lower = text.toLowerCase();
  if (/secur|vault|auth|cve|anticheat/.test(lower)) categories.push('security');
  if (/search|rag|retriev|vector/.test(lower)) categories.push('search');
  if (/code|ide|git|dev|sdk|compiler/.test(lower)) categories.push('coding');
  if (/data|sql|db|postgres|mongo|etl/.test(lower)) categories.push('data');
  if (/devops|deploy|kubernet|docker|ci\b/.test(lower)) categories.push('devops');
  if (/design|figma|image|vision/.test(lower)) categories.push('image');
  if (/voice|speech|audio|tts|stt/.test(lower)) categories.push('voice');
  if (/agent/.test(lower)) categories.push('agent');
  if (/llm|gpt|claude|model/.test(lower)) categories.push('llm');
  if (/saas|cloud|hosted/.test(lower)) categories.push('saas');
  if (/open.?source|mit\b|apache/.test(lower)) categories.push('open-source');
  if (/\bmcp\b|model context protocol/.test(lower)) categories.push('mcp');
  return [...new Set(categories.filter((c) => CATEGORY_SET.has(c)))];
}

/** Ensure description meets submit validation (≥40 chars) without inventing claims. */
export function ensureImportDescription(text: string, fallback: string): string {
  const trimmed = (text || '').trim();
  if (trimmed.length >= 40) return trimmed.slice(0, 2000);
  const padded = `${trimmed} ${fallback}`.trim();
  if (padded.length >= 40) return padded.slice(0, 2000);
  return `${padded} Public listing imported for AIskimo Trust Index scoring.`.slice(0, 2000);
}

/** OSI-ish licences that may keep an open-source category label. */
const OPEN_SOURCE_LICENCES = new Set(
  [
    'mit',
    'apache-2.0',
    'apache 2.0',
    'bsd-2-clause',
    'bsd-3-clause',
    'isc',
    'mpl-2.0',
    'gpl-2.0',
    'gpl-3.0',
    'agpl-3.0',
    'lgpl-2.1',
    'lgpl-3.0',
    'unlicense',
    '0bsd',
    'cc0-1.0',
  ].map((s) => s.toLowerCase()),
);

export function isOpenSourceLicence(license: string | undefined | null): boolean {
  if (!license) return false;
  const key = license.trim().toLowerCase();
  if (OPEN_SOURCE_LICENCES.has(key)) return true;
  return /^(mit|apache|bsd|mpl|gpl|agpl|lgpl|isc|unlicense)\b/.test(key);
}

/** Drop spam, tutorials, empty shells, and other non-product catalogue noise. */
export function isSpamOrIrrelevantCandidate(candidate: ImportCandidate): boolean {
  const name = (candidate.name || '').trim();
  const description = (candidate.description || '').trim();
  const blob = `${name} ${description} ${candidate.url} ${candidate.githubUrl || ''}`.toLowerCase();
  if (!name || name.length < 2) return true;
  if (description.length < 20 && !candidate.mcpEndpoint) return true;
  if (
    /awesome[- ]?list|tutorial|cheat.?sheet|course\b|boilerplate|hello.?world|example.?repo|sample.?project|my-first|learning[- ]?path/.test(
      blob,
    )
  ) {
    return true;
  }
  if (/^test\b|^demo\b|lorem ipsum/.test(blob)) return true;
  return false;
}

/** Strip open-source unless a known licence is present; keep other categories. */
export function categoriesForImport(
  categories: string[],
  license: string | undefined,
): string[] {
  const next = [...new Set(categories.filter((c) => CATEGORY_SET.has(c)))];
  if (!isOpenSourceLicence(license)) {
    return next.filter((c) => c !== 'open-source');
  }
  if (!next.includes('open-source')) next.push('open-source');
  return next;
}

export function candidateToSubmission(candidate: ImportCandidate): ListingSubmission {
  const githubUrl = normalizeGithubRepoUrl(candidate.githubUrl) || undefined;
  const attribution = `Listed via ${candidate.sourceId}${candidate.sourceRef ? ` (${candidate.sourceRef})` : ''}.`;
  const description = ensureImportDescription(candidate.description, attribution);
  const license = (candidate as ImportCandidate & { license?: string }).license?.trim();
  return {
    name: candidate.name.trim().slice(0, 80),
    description,
    url: candidate.url.trim(),
    kind: candidate.kind,
    categories: categoriesForImport(candidate.categories, license),
    githubUrl,
    mcpEndpoint: candidate.mcpEndpoint,
    builtWith: candidate.builtWith,
    submittedBy: 'seed',
    importSource: candidate.sourceId,
    importRef: candidate.sourceRef,
    license,
  };
}

/** Filter + map candidates for insert (spam out, attribution in, validation). */
export function prepareImportCandidates(entries: ImportCandidate[]): ListingSubmission[] {
  const out: ListingSubmission[] = [];
  for (const e of dedupeImportCandidates(entries)) {
    if (isSpamOrIrrelevantCandidate(e)) continue;
    const submission = candidateToSubmission(e);
    if (validateSubmission(submission).length) continue;
    try {
      assertPublicHttpsUrl(submission.url, 'url');
      if (submission.githubUrl) assertPublicHttpsUrl(submission.githubUrl, 'githubUrl');
      if (submission.mcpEndpoint) assertPublicHttpsUrl(submission.mcpEndpoint, 'mcpEndpoint');
    } catch {
      continue;
    }
    out.push(submission);
  }
  return out;
}

export async function sleep(ms: number): Promise<void> {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Parse Retry-After as seconds; fall back to suggestedMs. */
export function retryAfterMs(header: string | null, suggestedMs: number): number {
  if (!header) return suggestedMs;
  const asInt = Number(header);
  if (Number.isFinite(asInt) && asInt >= 0) return Math.min(asInt * 1000, 120_000);
  const when = Date.parse(header);
  if (!Number.isNaN(when)) return Math.min(Math.max(when - Date.now(), 0), 120_000);
  return suggestedMs;
}
