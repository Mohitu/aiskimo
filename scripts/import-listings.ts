#!/usr/bin/env tsx
/**
 * Catalogue ingest: official MCP Registry + GitHub topic search.
 *
 * New listings are published without a scan (Not checked) so cron rescan
 * picks them up via last_checked_at IS NULL. Dedupe is by GitHub repo URL.
 *
 *   DATABASE_URL=… npx tsx scripts/import-listings.ts --dry-run
 *   DATABASE_URL=… npx tsx scripts/import-listings.ts --limit 2000
 *   DATABASE_URL=… GITHUB_TOKEN=… npx tsx scripts/import-listings.ts --source github
 *
 * Without GITHUB_TOKEN, GitHub search uses the unauthenticated 60 req/hr budget.
 */

import { createPgSql } from '../src/db/pgClient';
import { upsertSeedListing } from '../src/db/listingsRepo';
import {
  prepareImportCandidates,
  type ImportCandidate,
} from '../src/domain/listings/importSources';
import { fetchGithubTopicCandidates } from '../src/domain/listings/githubTopicImport';
import { fetchMcpRegistryCandidates } from '../src/domain/listings/mcpRegistryImport';

function parseArgs(argv: string[]) {
  const out = {
    limit: 3_000,
    source: 'all' as 'all' | 'mcp' | 'github',
    dryRun: false,
    runChecks: false,
    githubLimit: 1_500,
    mcpLimit: 5_000,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--limit') out.limit = Number(argv[++i]);
    else if (arg === '--mcp-limit') out.mcpLimit = Number(argv[++i]);
    else if (arg === '--github-limit') out.githubLimit = Number(argv[++i]);
    else if (arg === '--source') {
      const v = argv[++i];
      if (v === 'mcp' || v === 'github' || v === 'all') out.source = v;
      else throw new Error(`Unknown --source ${v}`);
    } else if (arg === '--dry-run') out.dryRun = true;
    else if (arg === '--run-checks') out.runChecks = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const hasToken = Boolean(process.env.GITHUB_TOKEN?.trim());
  console.log(
    JSON.stringify({
      kind: 'import_listings_start',
      ...args,
      githubToken: hasToken,
    }),
  );

  const collected: ImportCandidate[] = [];
  if (args.source === 'all' || args.source === 'mcp') {
    console.log('Fetching MCP Registry…');
    const mcp = await fetchMcpRegistryCandidates({ limit: args.mcpLimit });
    console.log(`  mcp-registry raw=${mcp.length}`);
    collected.push(...mcp);
  }
  if (args.source === 'all' || args.source === 'github') {
    console.log(`Fetching GitHub topics… (token=${hasToken ? 'yes' : 'no'})`);
    const gh = await fetchGithubTopicCandidates({
      limit: args.githubLimit,
      githubToken: process.env.GITHUB_TOKEN,
      // Stay polite without a token.
      pauseMs: hasToken ? 400 : 1_800,
      maxPagesPerTopic: hasToken ? 6 : 2,
    });
    console.log(`  github-topic raw=${gh.length}`);
    collected.push(...gh);
  }

  const prepared = prepareImportCandidates(collected).slice(0, args.limit);
  const unique = prepared;
  console.log(
    `Prepared ${prepared.length} validated candidates (cap ${args.limit}) from ${collected.length} raw`,
  );

  if (args.dryRun) {
    for (const e of unique.slice(0, 30)) {
      console.log(
        `  - [${e.importSource || 'import'}] ${e.name} → ${e.url}${e.githubUrl ? ` (${e.githubUrl})` : ''}`,
      );
    }
    if (unique.length > 30) console.log(`  … ${unique.length - 30} more`);
    return;
  }

  const sql = createPgSql();
  let wrote = 0;
  let updated = 0;
  let failed = 0;
  try {
    for (const submission of unique) {
      try {
        const before = submission.githubUrl
          ? await sql.query<{ id: string }>(
              `SELECT id FROM listings WHERE lower(regexp_replace(coalesce(github_url,''), '/+$', '')) = $1 LIMIT 1`,
              [submission.githubUrl.toLowerCase()],
            )
          : await sql.query<{ id: string }>('SELECT id FROM listings WHERE url = $1 LIMIT 1', [
              submission.url,
            ]);
        const listing = await upsertSeedListing(sql, submission, { runChecks: args.runChecks });
        if (before.rows[0]) updated += 1;
        else wrote += 1;
        if ((wrote + updated) % 50 === 0) {
          console.log(`  … progress wrote=${wrote} updated=${updated} last=${listing.slug}`);
        }
      } catch (err) {
        failed += 1;
        console.warn(`  ✗ ${submission.name}`, err instanceof Error ? err.message : err);
      }
    }
  } finally {
    await sql.end();
  }

  console.log(
    JSON.stringify({
      kind: 'import_listings_done',
      wrote,
      updated,
      failed,
      queuedForScan: !args.runChecks,
      note: 'Unscanned imports stay Not checked until cron rescanDueListings',
    }),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
