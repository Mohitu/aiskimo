#!/usr/bin/env tsx
/**
 * Seed the Trust Index from public sources (nothing invented).
 *
 * Primary source: Official MCP Registry JSON API
 *   https://registry.modelcontextprotocol.io/v0/servers
 * Secondary: punkpeye/awesome-mcp-servers (MIT) README links
 * Tertiary: modelcontextprotocol/servers reference list (MIT), relative paths
 *           resolved to github.com/modelcontextprotocol/servers
 * Plus a short list of well-known public AI product homepages (official URLs only).
 *
 * Usage:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx src/seedTrustIndex.ts --project aiskimo-emulator-test
 *   npx tsx src/seedTrustIndex.ts --project <id> --run-checks --limit 300
 *   npx tsx src/seedTrustIndex.ts --dry-run --limit 50
 */

import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import type { ListingKind, ListingSubmission } from '@/domain/listings/types';
import { upsertSeedListing } from './listingsStore';

interface ParsedEntry {
  name: string;
  url: string;
  githubUrl?: string;
  mcpEndpoint?: string;
  description: string;
  kind: ListingKind;
  categories: string[];
  builtWith: string[];
  sourceId: string;
}

/** Official product homepages — not scraped copy, just public URLs everyone knows. */
const WELL_KNOWN_TOOLS: ParsedEntry[] = [
  {
    name: 'ChatGPT',
    url: 'https://chatgpt.com',
    description:
      'OpenAI consumer and team chat product for general-purpose AI assistance.',
    kind: 'tool',
    categories: ['llm', 'saas', 'productivity'],
    builtWith: ['openai'],
    sourceId: 'well-known-public',
  },
  {
    name: 'Claude',
    url: 'https://claude.ai',
    githubUrl: 'https://github.com/anthropics/anthropic-sdk-typescript',
    description:
      'Anthropic assistant product with projects, artifacts and API-backed workflows.',
    kind: 'tool',
    categories: ['llm', 'saas', 'productivity'],
    builtWith: ['anthropic'],
    sourceId: 'well-known-public',
  },
  {
    name: 'Gemini',
    url: 'https://gemini.google.com',
    description: 'Google Gemini consumer assistant and related AI surfaces.',
    kind: 'tool',
    categories: ['llm', 'saas'],
    builtWith: ['google'],
    sourceId: 'well-known-public',
  },
  {
    name: 'GitHub Copilot',
    url: 'https://github.com/features/copilot',
    description: 'AI pair programmer integrated into GitHub and popular editors.',
    kind: 'tool',
    categories: ['coding', 'saas', 'llm'],
    builtWith: ['github'],
    sourceId: 'well-known-public',
  },
  {
    name: 'Cursor',
    url: 'https://cursor.com',
    description: 'AI-first code editor with agentic coding workflows.',
    kind: 'tool',
    categories: ['coding', 'saas', 'agent'],
    builtWith: [],
    sourceId: 'well-known-public',
  },
  {
    name: 'Perplexity',
    url: 'https://www.perplexity.ai',
    description: 'AI answer engine with cited web search.',
    kind: 'tool',
    categories: ['search', 'saas', 'llm'],
    builtWith: [],
    sourceId: 'well-known-public',
  },
  {
    name: 'Hugging Face',
    url: 'https://huggingface.co',
    githubUrl: 'https://github.com/huggingface/transformers',
    description: 'Model hub, datasets, Spaces and open ML tooling.',
    kind: 'tool',
    categories: ['llm', 'open-source', 'data'],
    builtWith: [],
    sourceId: 'well-known-public',
  },
  {
    name: 'LangChain',
    url: 'https://www.langchain.com',
    githubUrl: 'https://github.com/langchain-ai/langchain',
    description: 'Framework for building applications with large language models.',
    kind: 'tool',
    categories: ['llm', 'open-source', 'coding'],
    builtWith: [],
    sourceId: 'well-known-public',
  },
  {
    name: 'LlamaIndex',
    url: 'https://www.llamaindex.ai',
    githubUrl: 'https://github.com/run-llama/llama_index',
    description: 'Data framework for LLM applications and RAG pipelines.',
    kind: 'tool',
    categories: ['llm', 'data', 'open-source'],
    builtWith: [],
    sourceId: 'well-known-public',
  },
  {
    name: 'n8n',
    url: 'https://n8n.io',
    githubUrl: 'https://github.com/n8n-io/n8n',
    description: 'Workflow automation platform with AI nodes and agents.',
    kind: 'tool',
    categories: ['productivity', 'agent', 'open-source'],
    builtWith: [],
    sourceId: 'well-known-public',
  },
];

function parseArgs(argv: string[]) {
  const out = {
    project: process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'aiskimo-emulator-test',
    limit: 400,
    runChecks: false,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project') out.project = argv[++i];
    else if (a === '--limit') out.limit = Number(argv[++i]);
    else if (a === '--run-checks') out.runChecks = true;
    else if (a === '--dry-run') out.dryRun = true;
  }
  return out;
}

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
  return [...new Set(categories)];
}

async function fetchMcpRegistry(limit: number): Promise<ParsedEntry[]> {
  const entries: ParsedEntry[] = [];
  let cursor: string | undefined;
  while (entries.length < limit) {
    const url = new URL('https://registry.modelcontextprotocol.io/v0/servers');
    url.searchParams.set('limit', '100');
    if (cursor) url.searchParams.set('cursor', cursor);
    const res = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'AIskimoSeed/2.0 (+https://aiskimo.com)' },
    });
    if (!res.ok) throw new Error(`MCP registry HTTP ${res.status}`);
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
      const url = website || remote || repo;
      if (!url || !url.startsWith('https://')) continue;
      const description =
        (s.description || '').trim() ||
        `${name} — listed in the official MCP Registry.`;
      entries.push({
        name: name.slice(0, 80),
        url,
        githubUrl: repo?.includes('github.com') ? repo : undefined,
        mcpEndpoint: remote,
        description: description.slice(0, 2000),
        kind: 'mcp_server',
        categories: categorize(`${name} ${description}`, ['mcp', 'open-source']),
        builtWith: ['mcp'],
        sourceId: 'mcp-registry',
      });
    }

    cursor = json.metadata?.nextCursor;
    if (!cursor) break;
  }
  return entries;
}

async function fetchAwesomeMcp(): Promise<ParsedEntry[]> {
  const res = await fetch(
    'https://raw.githubusercontent.com/punkpeye/awesome-mcp-servers/main/README.md',
    { headers: { 'user-agent': 'AIskimoSeed/2.0 (+https://aiskimo.com)' } },
  );
  if (!res.ok) {
    console.warn(`awesome-mcp-servers HTTP ${res.status}`);
    return [];
  }
  const md = await res.text();
  const entries: ParsedEntry[] = [];
  const lineRe = /^\s*[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\)\s*[-–—:]?\s*(.*)$/gim;
  let m: RegExpExecArray | null;
  while ((m = lineRe.exec(md))) {
    const name = m[1].trim();
    const url = m[2].trim();
    const description = m[3].replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();
    if (!name || !url.startsWith('https://')) continue;
    if (/shields\.io|badge|glama\.ai\/mcp\/servers\/.+\/badges/i.test(url)) continue;
    const githubUrl = /github\.com\//i.test(url)
      ? url.replace(/\/$/, '').replace(/\/tree\/.*$/, '').replace(/\/blob\/.*$/, '')
      : undefined;
    entries.push({
      name: name.slice(0, 80),
      url: githubUrl || url,
      githubUrl,
      description:
        description.slice(0, 2000) ||
        `${name} — listed in awesome-mcp-servers (MIT).`,
      kind: 'mcp_server',
      categories: categorize(`${name} ${description}`, ['mcp', 'open-source']),
      builtWith: ['mcp'],
      sourceId: 'awesome-mcp-servers',
    });
  }
  return entries;
}

async function fetchOfficialReferenceServers(): Promise<ParsedEntry[]> {
  const res = await fetch(
    'https://raw.githubusercontent.com/modelcontextprotocol/servers/main/README.md',
    { headers: { 'user-agent': 'AIskimoSeed/2.0 (+https://aiskimo.com)' } },
  );
  if (!res.ok) return [];
  const md = await res.text();
  const entries: ParsedEntry[] = [];
  const lineRe = /^\s*[-*]\s+\*\*\[([^\]]+)\]\(([^)]+)\)\*\*\s*[-–—]?\s*(.*)$/gim;
  let m: RegExpExecArray | null;
  while ((m = lineRe.exec(md))) {
    const name = m[1].trim();
    let href = m[2].trim();
    const description = m[3].trim();
    if (href.startsWith('src/')) {
      href = `https://github.com/modelcontextprotocol/servers/tree/main/${href}`;
    }
    if (!href.startsWith('https://')) continue;
    entries.push({
      name,
      url: href,
      githubUrl: href.includes('github.com') ? href.replace(/\/tree\/.*$/, '') : undefined,
      description:
        description || `${name} — official MCP reference server (MIT).`,
      kind: 'mcp_server',
      categories: ['mcp', 'open-source', 'coding'],
      builtWith: ['mcp'],
      sourceId: 'mcp-official-servers',
    });
  }
  return entries;
}

function dedupe(entries: ParsedEntry[]): ParsedEntry[] {
  const map = new Map<string, ParsedEntry>();
  for (const e of entries) {
    let host = '';
    try {
      host = new URL(e.url).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }
    const key = `${host}|${e.name.toLowerCase()}`;
    if (!map.has(key)) map.set(key, e);
  }
  return [...map.values()];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  process.env.GCLOUD_PROJECT = args.project;

  console.log('AIskimo Trust Index seed');
  console.log(`  project: ${args.project}`);
  console.log(`  emulator: ${process.env.FIRESTORE_EMULATOR_HOST || '(production credentials)'}`);
  console.log(`  limit: ${args.limit}`);
  console.log(`  runChecks: ${args.runChecks}`);
  console.log(`  dryRun: ${args.dryRun}`);

  const collected: ParsedEntry[] = [...WELL_KNOWN_TOOLS];

  console.log('Fetching official MCP Registry…');
  try {
    const reg = await fetchMcpRegistry(Math.max(args.limit, 300));
    console.log(`  registry entries: ${reg.length}`);
    collected.push(...reg);
  } catch (err) {
    console.warn('  registry failed', err);
  }

  console.log('Fetching awesome-mcp-servers (MIT)…');
  collected.push(...(await fetchAwesomeMcp()));

  console.log('Fetching MCP official reference servers (MIT)…');
  collected.push(...(await fetchOfficialReferenceServers()));

  const unique = dedupe(collected).slice(0, args.limit);
  console.log(`Deduped to ${unique.length} entries`);

  if (args.dryRun) {
    for (const e of unique.slice(0, 25)) {
      console.log(`  - [${e.kind}] ${e.name} → ${e.url} (${e.sourceId})`);
    }
    console.log(`(dry run; ${unique.length} total)`);
    return;
  }

  initializeApp({ projectId: args.project });
  getFirestore().settings({ ignoreUndefinedProperties: true });

  let ok = 0;
  let fail = 0;
  for (const e of unique) {
    const description =
      e.description.length >= 40
        ? e.description
        : `${e.description} Public listing imported from ${e.sourceId} for AIskimo Trust Index scoring.`;
    const submission: ListingSubmission = {
      name: e.name,
      description,
      url: e.url,
      kind: e.kind,
      categories: e.categories,
      githubUrl: e.githubUrl,
      mcpEndpoint: e.mcpEndpoint,
      builtWith: e.builtWith,
      submittedBy: 'seed',
    };
    try {
      const listing = await upsertSeedListing(submission, { runChecks: args.runChecks });
      ok++;
      console.log(
        `  ✓ ${listing.slug} sec=${listing.trust?.security.score ?? '-'} tru=${listing.trust?.trust.score ?? '-'}`,
      );
    } catch (err) {
      fail++;
      console.warn(`  ✗ ${e.name}`, err);
    }
  }

  console.log(`Done. wrote=${ok} failed=${fail}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
