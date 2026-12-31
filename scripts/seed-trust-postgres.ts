#!/usr/bin/env tsx
/**
 * Seed Hexdiv Postgres Trust Index from public sources (nothing invented).
 * Same sources as functions/src/seedTrustIndex.ts — writes via src/db/listingsRepo.
 *
 *   DATABASE_URL='postgresql://hx_…@db.hexdiv.com:6432/hx_…?sslmode=require' \
 *     npx tsx scripts/seed-trust-postgres.ts --limit 250
 */

import { createPgSql } from '../src/db/pgClient';
import { upsertSeedListing } from '../src/db/listingsRepo';
import type { ListingKind, ListingSubmission } from '../src/domain/listings/types';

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

const WELL_KNOWN: ParsedEntry[] = [
  {
    name: 'ChatGPT',
    url: 'https://chatgpt.com',
    description: 'OpenAI consumer and team chat product for general-purpose AI assistance.',
    kind: 'tool',
    categories: ['llm', 'saas', 'productivity'],
    builtWith: ['openai'],
    sourceId: 'well-known-public',
  },
  {
    name: 'Claude',
    url: 'https://claude.ai',
    githubUrl: 'https://github.com/anthropics/anthropic-sdk-typescript',
    description: 'Anthropic assistant product with projects, artifacts and API-backed workflows.',
    kind: 'tool',
    categories: ['llm', 'saas', 'productivity'],
    builtWith: ['anthropic'],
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
];

function parseArgs(argv: string[]) {
  const out = { limit: 400, runChecks: false, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--limit') out.limit = Number(argv[++i]);
    else if (argv[i] === '--run-checks') out.runChecks = true;
    else if (argv[i] === '--dry-run') out.dryRun = true;
  }
  return out;
}

function categorize(text: string, base: string[]): string[] {
  const categories = [...base];
  const lower = text.toLowerCase();
  if (/secur|vault|auth|cve/.test(lower)) categories.push('security');
  if (/search|rag|retriev/.test(lower)) categories.push('search');
  if (/code|ide|git|dev/.test(lower)) categories.push('coding');
  if (/data|sql|db|postgres/.test(lower)) categories.push('data');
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
      headers: { accept: 'application/json', 'user-agent': 'AIskimoSeed/2.0' },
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
      const site = website || remote || repo;
      if (!site?.startsWith('https://')) continue;
      const description =
        (s.description || '').trim() || `${name} — listed in the official MCP Registry.`;
      entries.push({
        name: name.slice(0, 80),
        url: site,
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

function dedupe(entries: ParsedEntry[]): ParsedEntry[] {
  const map = new Map<string, ParsedEntry>();
  for (const e of entries) {
    try {
      const host = new URL(e.url).hostname.replace(/^www\./, '');
      const key = `${host}|${e.name.toLowerCase()}`;
      if (!map.has(key)) map.set(key, e);
    } catch {
      /* skip */
    }
  }
  return [...map.values()];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log('AIskimo Trust Index → Hexdiv Postgres seed', args);

  const collected: ParsedEntry[] = [...WELL_KNOWN];
  console.log('Fetching MCP Registry…');
  collected.push(...(await fetchMcpRegistry(Math.max(args.limit, 300))));

  const unique = dedupe(collected).slice(0, args.limit);
  console.log(`Deduped to ${unique.length}`);

  if (args.dryRun) {
    for (const e of unique.slice(0, 20)) console.log(`  - ${e.name} → ${e.url}`);
    return;
  }

  const sql = createPgSql();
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
      const listing = await upsertSeedListing(sql, submission, { runChecks: args.runChecks });
      ok++;
      console.log(
        `  ✓ ${listing.slug} sec=${listing.trust?.security.score ?? '-'} tru=${listing.trust?.trust.score ?? '-'}`,
      );
    } catch (err) {
      fail++;
      console.warn(`  ✗ ${e.name}`, err);
    }
  }
  await sql.end();
  console.log(`Done. wrote=${ok} failed=${fail}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
