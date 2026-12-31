/**
 * Report tool-type distribution across the ~1,167 seed catalogue sources.
 * Run: npx tsx scripts/report-type-distribution.ts
 */
import { toolTypeForListing, TOOL_TYPES } from '../src/domain/listings/toolTypes';
import type { Listing, ListingKind } from '../src/domain/listings/types';

function categorize(text: string, base: string[]): string[] {
  const categories = [...base];
  const lower = text.toLowerCase();
  if (/secur|vault|auth|cve|anticheat/.test(lower)) categories.push('security');
  if (/search|rag|retriev/.test(lower)) categories.push('search');
  if (/code|ide|lint|dev|git/.test(lower)) categories.push('coding');
  if (/data|sql|db|postgres|mongo|sheet/.test(lower)) categories.push('data');
  if (/image|vision|video/.test(lower)) categories.push('image');
  if (/voice|audio|speech/.test(lower)) categories.push('voice');
  if (/devops|docker|k8s|deploy|ci/.test(lower)) categories.push('devops');
  if (/design|figma/.test(lower)) categories.push('design');
  if (/agentic|ai agent|multi-agent/.test(lower)) categories.push('agent');
  if (/productiv|workflow|automat|notes/.test(lower)) categories.push('productivity');
  return [...new Set(categories)];
}

const WELL_KNOWN: Array<{
  name: string;
  description: string;
  kind: ListingKind;
  categories: string[];
}> = [
  {
    name: 'ChatGPT',
    description: 'OpenAI consumer and team chat product for general-purpose AI assistance.',
    kind: 'tool',
    categories: ['llm', 'saas', 'productivity'],
  },
  {
    name: 'Claude',
    description: 'Anthropic assistant product with projects, artifacts and API-backed workflows.',
    kind: 'tool',
    categories: ['llm', 'saas', 'productivity'],
  },
  {
    name: 'Gemini',
    description: 'Google AI assistant and multimodal models.',
    kind: 'tool',
    categories: ['llm', 'saas'],
  },
  {
    name: 'GitHub Copilot',
    description: 'AI pair programmer in the editor.',
    kind: 'tool',
    categories: ['coding', 'saas', 'agent'],
  },
  {
    name: 'Cursor',
    description: 'AI-first code editor with agentic coding workflows.',
    kind: 'tool',
    categories: ['coding', 'saas', 'agent'],
  },
  {
    name: 'Perplexity',
    description: 'AI answer engine with cited web search.',
    kind: 'tool',
    categories: ['search', 'saas', 'llm'],
  },
  {
    name: 'Hugging Face',
    description: 'Model hub, datasets, Spaces and open ML tooling.',
    kind: 'tool',
    categories: ['llm', 'open-source', 'data'],
  },
  {
    name: 'LangChain',
    description: 'Framework for building applications with large language models.',
    kind: 'tool',
    categories: ['llm', 'open-source', 'coding'],
  },
  {
    name: 'LlamaIndex',
    description: 'Data framework for LLM applications and RAG pipelines.',
    kind: 'tool',
    categories: ['llm', 'data', 'open-source'],
  },
  {
    name: 'n8n',
    description: 'Workflow automation platform with AI nodes and agents.',
    kind: 'tool',
    categories: ['productivity', 'agent', 'open-source'],
  },
];

async function fetchAwesome(): Promise<typeof WELL_KNOWN> {
  const res = await fetch(
    'https://raw.githubusercontent.com/punkpeye/awesome-mcp-servers/main/README.md',
    { headers: { 'user-agent': 'AIskimoDist/1' } },
  );
  if (!res.ok) return [];
  const md = await res.text();
  const entries: typeof WELL_KNOWN = [];
  const lineRe = /^\s*[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\)\s*[-–—:]?\s*(.*)$/gim;
  let m: RegExpExecArray | null;
  while ((m = lineRe.exec(md))) {
    const name = m[1]!.trim();
    const url = m[2]!.trim();
    const description = m[3]!
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .trim();
    if (!name || !url.startsWith('https://')) continue;
    if (/shields\.io|badge/i.test(url)) continue;
    entries.push({
      name: name.slice(0, 80),
      description: description || `${name} MCP server`,
      kind: 'mcp_server',
      categories: categorize(`${name} ${description}`, ['mcp', 'open-source']),
    });
  }
  return entries;
}

async function fetchRegistry(limit: number) {
  const entries: Array<{
    name: string;
    description: string;
    kind: ListingKind;
    categories: string[];
    url: string;
  }> = WELL_KNOWN.map((e) => ({
    ...e,
    url: `https://well-known.example/${encodeURIComponent(e.name)}`,
  }));
  let cursor: string | undefined;
  while (entries.length < limit + 400) {
    const url = new URL('https://registry.modelcontextprotocol.io/v0/servers');
    url.searchParams.set('limit', '100');
    if (cursor) url.searchParams.set('cursor', cursor);
    const res = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'AIskimoDist/1' },
    });
    if (!res.ok) throw new Error(String(res.status));
    const json = (await res.json()) as {
      servers: Array<{
        server: {
          name?: string;
          title?: string;
          description?: string;
          websiteUrl?: string;
          repository?: { url?: string };
          remotes?: Array<{ url?: string }>;
        };
      }>;
      metadata?: { nextCursor?: string };
    };
    for (const row of json.servers ?? []) {
      const s = row.server;
      const name = (s.title || s.name || '').trim();
      if (!name) continue;
      const website = s.websiteUrl?.trim();
      const remote = s.remotes?.find((r) => r.url?.startsWith('https://'))?.url;
      const repo = s.repository?.url?.startsWith('https://') ? s.repository.url : undefined;
      const site = website || remote || repo;
      if (!site?.startsWith('https://')) continue;
      const description = (s.description || '').trim() || `${name} MCP`;
      entries.push({
        name,
        description,
        kind: 'mcp_server',
        categories: categorize(`${name} ${description}`, ['mcp', 'open-source']),
        url: site,
      });
    }
    cursor = json.metadata?.nextCursor;
    if (!cursor) break;
  }
  for (const e of await fetchAwesome()) {
    entries.push({
      ...e,
      url: `https://github.com/awesome/${encodeURIComponent(e.name)}`,
    });
  }
  // Same host|name dedupe as seedTrustIndex
  const map = new Map<string, (typeof entries)[number]>();
  for (const e of entries) {
    try {
      const host = new URL(e.url).hostname.replace(/^www\./, '');
      const key = `${host}|${e.name.toLowerCase()}`;
      if (!map.has(key)) map.set(key, e);
    } catch {
      /* skip */
    }
  }
  return [...map.values()].slice(0, limit);
}

function asListing(
  e: { name: string; description: string; kind: ListingKind; categories: string[] },
  i: number,
): Listing {
  return {
    id: String(i),
    slug: `s${i}`,
    name: e.name,
    description: e.description,
    url: `https://example.com/${i}`,
    kind: e.kind,
    categories: e.categories,
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    host: 'example.com',
  };
}

async function main() {
  const entries = await fetchRegistry(1167);
  const counts = Object.fromEntries(TOOL_TYPES.map((t) => [t, 0])) as Record<string, number>;
  for (let i = 0; i < entries.length; i++) {
    const t = toolTypeForListing(asListing(entries[i]!, i));
    counts[t]! += 1;
  }
  const total = entries.length;
  console.log(
    JSON.stringify(
      {
        total,
        counts,
        pct: Object.fromEntries(
          TOOL_TYPES.map((t) => [t, +((100 * counts[t]!) / total).toFixed(1)]),
        ),
        agentPct: +((100 * counts.agent!) / total).toFixed(1),
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
