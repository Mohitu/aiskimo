/**
 * GitHub topic search importer.
 * Works without GITHUB_TOKEN (60 req/hr unauthenticated); prefers a token when set.
 */

import {
  type ImportCandidate,
  categorizeImportText,
  normalizeGithubRepoUrl,
  retryAfterMs,
  sleep,
} from './importSources';

const SEARCH_URL = 'https://api.github.com/search/repositories';
const USER_AGENT = 'AIskimoImport/1 (+https://aiskimo.com; catalogue ingest)';

/** Default topics that grow the AI-tool / MCP catalogue. */
export const DEFAULT_GITHUB_TOPICS = [
  'mcp-server',
  'mcp',
  'model-context-protocol',
  'ai-agent',
  'ai-agents',
  'llm-agent',
] as const;

type GithubRepo = {
  full_name?: string;
  name?: string;
  html_url?: string;
  description?: string | null;
  homepage?: string | null;
  topics?: string[];
  archived?: boolean;
  fork?: boolean;
  stargazers_count?: number;
  license?: string | { spdx_id?: string | null; key?: string | null } | null;
};

export type GithubTopicFetchOpts = {
  topics?: readonly string[];
  /** Max candidates across all topics. */
  limit?: number;
  /** Per-topic page size (GitHub max 100). */
  perPage?: number;
  /** Max pages per topic. */
  maxPagesPerTopic?: number;
  /** Skip forks and archived repos (default true). */
  skipForksArchived?: boolean;
  githubToken?: string;
  /** Pause between requests (ms). Higher when unauthenticated. */
  pauseMs?: number;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
};

function authHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': USER_AGENT,
    'x-github-api-version': '2022-11-28',
  };
  if (token?.trim()) headers.authorization = `Bearer ${token.trim()}`;
  return headers;
}

function kindForTopics(topics: string[]): ImportCandidate['kind'] {
  const joined = topics.join(' ').toLowerCase();
  if (/\bmcp\b|model-context-protocol|mcp-server/.test(joined)) return 'mcp_server';
  if (/ai-agent|ai-agents|llm-agent/.test(joined)) return 'agent';
  return 'tool';
}

function homepageOrRepo(repo: GithubRepo, githubUrl: string): string {
  const home = (repo.homepage || '').trim();
  if (home.startsWith('https://') && !/github\.com/i.test(home)) return home;
  if (home.startsWith('http://')) {
    try {
      const u = new URL(home);
      u.protocol = 'https:';
      if (!/github\.com/i.test(u.hostname)) return u.toString();
    } catch {
      /* fall through */
    }
  }
  return githubUrl;
}

export async function fetchGithubTopicCandidates(
  opts: GithubTopicFetchOpts = {},
): Promise<ImportCandidate[]> {
  const topics = opts.topics ?? DEFAULT_GITHUB_TOPICS;
  const limit = opts.limit ?? 2_000;
  const perPage = Math.min(opts.perPage ?? 50, 100);
  const maxPages = opts.maxPagesPerTopic ?? 4;
  const skipForksArchived = opts.skipForksArchived !== false;
  const token = opts.githubToken ?? process.env.GITHUB_TOKEN;
  const pauseMs = opts.pauseMs ?? (token ? 400 : 1_500);
  const fetchImpl = opts.fetchImpl ?? fetch;
  const maxRetries = opts.maxRetries ?? 4;
  const entries: ImportCandidate[] = [];
  const seenRepos = new Set<string>();

  for (const topic of topics) {
    if (entries.length >= limit) break;
    for (let page = 1; page <= maxPages; page++) {
      if (entries.length >= limit) break;
      const url = new URL(SEARCH_URL);
      // Prefer non-archived; sort by stars so useful projects come first.
      url.searchParams.set('q', `topic:${topic} archived:false`);
      url.searchParams.set('sort', 'stars');
      url.searchParams.set('order', 'desc');
      url.searchParams.set('per_page', String(perPage));
      url.searchParams.set('page', String(page));

      let attempt = 0;
      let json: { items?: GithubRepo[]; incomplete_results?: boolean } | null = null;
      while (attempt <= maxRetries) {
        const res = await fetchImpl(url, { headers: authHeaders(token) });
        if (res.status === 403 || res.status === 429) {
          attempt += 1;
          const retry = retryAfterMs(res.headers.get('retry-after'), 2_000 * attempt);
          // Unauthenticated rate limit: stop this topic early rather than hammering.
          if (!token && attempt > 1) {
            json = { items: [] };
            break;
          }
          await sleep(retry);
          continue;
        }
        if (!res.ok) throw new Error(`GitHub search HTTP ${res.status} for topic:${topic}`);
        json = (await res.json()) as typeof json;
        break;
      }
      if (!json) throw new Error(`GitHub search: exhausted retries for topic:${topic}`);

      const items = json.items ?? [];
      if (items.length === 0) break;

      for (const repo of items) {
        if (skipForksArchived && (repo.fork || repo.archived)) continue;
        const githubUrl = normalizeGithubRepoUrl(repo.html_url);
        if (!githubUrl) continue;
        if (seenRepos.has(githubUrl)) continue;
        seenRepos.add(githubUrl);
        const name = (repo.name || repo.full_name || '').trim();
        if (!name) continue;
        const topicsList = repo.topics ?? [topic];
        const description = (repo.description || '').trim();
        if (!description) continue;
        const kind = kindForTopics(topicsList);
        const license =
          typeof repo.license === 'object' && repo.license && 'spdx_id' in repo.license
            ? String((repo.license as { spdx_id?: string }).spdx_id || '')
            : typeof repo.license === 'string'
              ? repo.license
              : undefined;
        const baseCats =
          kind === 'mcp_server' ? ['mcp'] : kind === 'agent' ? ['agent'] : [];
        const categories = categorizeImportText(
          `${name} ${description} ${topicsList.join(' ')}`,
          baseCats,
        );
        entries.push({
          name: name.slice(0, 80),
          url: homepageOrRepo(repo, githubUrl),
          githubUrl,
          description: description.slice(0, 2000),
          kind,
          categories,
          builtWith: kind === 'mcp_server' ? ['mcp'] : [],
          sourceId: 'github-topic',
          sourceRef: topic,
          license: license || undefined,
        });
        if (entries.length >= limit) break;
      }

      if (items.length < perPage) break;
      await sleep(pauseMs);
    }
  }

  return entries.slice(0, limit);
}
