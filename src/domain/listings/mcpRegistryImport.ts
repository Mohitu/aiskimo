/**
 * Official MCP Registry importer — https://registry.modelcontextprotocol.io
 */

import {
  type ImportCandidate,
  categorizeImportText,
  normalizeGithubRepoUrl,
  retryAfterMs,
  sleep,
} from './importSources';

const REGISTRY_URL = 'https://registry.modelcontextprotocol.io/v0/servers';
const USER_AGENT = 'AIskimoImport/1 (+https://aiskimo.com; catalogue ingest)';

type RegistryServer = {
  server?: {
    name?: string;
    title?: string;
    description?: string;
    websiteUrl?: string;
    repository?: { url?: string };
    remotes?: Array<{ url?: string; type?: string }>;
  };
  _meta?: {
    'io.modelcontextprotocol.registry/official'?: { status?: string; isLatest?: boolean };
  };
};

export type McpRegistryFetchOpts = {
  limit?: number;
  pageSize?: number;
  /** Pause between pages (ms). */
  pauseMs?: number;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
};

export async function fetchMcpRegistryCandidates(
  opts: McpRegistryFetchOpts = {},
): Promise<ImportCandidate[]> {
  const limit = opts.limit ?? 5_000;
  const pageSize = Math.min(opts.pageSize ?? 100, 100);
  const pauseMs = opts.pauseMs ?? 150;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const maxRetries = opts.maxRetries ?? 4;
  const entries: ImportCandidate[] = [];
  let cursor: string | undefined;

  while (entries.length < limit) {
    const url = new URL(REGISTRY_URL);
    url.searchParams.set('limit', String(pageSize));
    if (cursor) url.searchParams.set('cursor', cursor);

    let attempt = 0;
    type RegistryPage = { servers?: RegistryServer[]; metadata?: { nextCursor?: string } };
    let json: RegistryPage | null = null;
    while (attempt <= maxRetries) {
      const res = await fetchImpl(url, {
        headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      });
      if (res.status === 429 || res.status === 503) {
        attempt += 1;
        await sleep(retryAfterMs(res.headers.get('retry-after'), 1_000 * attempt));
        continue;
      }
      if (!res.ok) throw new Error(`MCP registry HTTP ${res.status}`);
      json = (await res.json()) as RegistryPage;
      break;
    }
    if (!json) throw new Error('MCP registry: exhausted retries');

    for (const row of json.servers ?? []) {
      const status = row._meta?.['io.modelcontextprotocol.registry/official']?.status;
      if (status && status !== 'active') continue;
      const s = row.server;
      if (!s) continue;
      const name = (s.title || s.name || '').trim();
      if (!name) continue;
      const website = s.websiteUrl?.trim();
      const remote = s.remotes?.find((r: { url?: string }) => r.url?.startsWith('https://'))?.url;
      const repoRaw = s.repository?.url?.startsWith('https://') ? s.repository.url : undefined;
      const githubUrl = normalizeGithubRepoUrl(repoRaw) || undefined;
      const site = website || remote || repoRaw || githubUrl;
      if (!site?.startsWith('https://')) continue;
      const description = (s.description || '').trim();
      if (!description) continue;
      const license =
        typeof (s as { license?: string }).license === 'string'
          ? (s as { license?: string }).license
          : undefined;
      entries.push({
        name: name.slice(0, 80),
        url: site,
        githubUrl,
        mcpEndpoint: remote,
        description: description.slice(0, 2000),
        kind: 'mcp_server',
        categories: categorizeImportText(`${name} ${description}`, ['mcp']),
        builtWith: ['mcp'],
        sourceId: 'mcp-registry',
        sourceRef: s.name,
        license,
      });
      if (entries.length >= limit) break;
    }

    cursor = json.metadata?.nextCursor;
    if (!cursor) break;
    await sleep(pauseMs);
  }

  return entries.slice(0, limit);
}
