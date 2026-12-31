/**
 * Shared shapes and dedupe helpers for catalogue importers.
 * Prefer real public facts only — no invented marketing copy.
 */

import type { ListingKind, ListingSubmission } from './types';
import { LISTING_CATEGORIES } from './types';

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

/** Primary dedupe key: GitHub repo when present, else listing URL host+pathname. */
export function importDedupeKey(candidate: Pick<ImportCandidate, 'url' | 'githubUrl'>): string {
  const repo = normalizeGithubRepoUrl(candidate.githubUrl) || normalizeGithubRepoUrl(candidate.url);
  if (repo) return `repo:${repo}`;
  try {
    const u = new URL(candidate.url);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return `url:${host}${path}`;
  } catch {
    return `url:${candidate.url.trim().toLowerCase()}`;
  }
}

export function dedupeImportCandidates(entries: ImportCandidate[]): ImportCandidate[] {
  const map = new Map<string, ImportCandidate>();
  for (const e of entries) {
    const key = importDedupeKey(e);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, e);
      continue;
    }
    // Prefer the richer description / more categories when colliding.
    const score = (x: ImportCandidate) =>
      (x.description?.length || 0) + (x.categories?.length || 0) * 10 + (x.mcpEndpoint ? 20 : 0);
    if (score(e) > score(prev)) map.set(key, e);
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

export function candidateToSubmission(candidate: ImportCandidate): ListingSubmission {
  const githubUrl = normalizeGithubRepoUrl(candidate.githubUrl) || undefined;
  const description = ensureImportDescription(
    candidate.description,
    `Listed via ${candidate.sourceId}${candidate.sourceRef ? ` (${candidate.sourceRef})` : ''}.`,
  );
  return {
    name: candidate.name.trim().slice(0, 80),
    description,
    url: candidate.url.trim(),
    kind: candidate.kind,
    categories: candidate.categories,
    githubUrl,
    mcpEndpoint: candidate.mcpEndpoint,
    builtWith: candidate.builtWith,
    submittedBy: 'seed',
  };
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
