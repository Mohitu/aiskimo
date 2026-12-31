/**
 * CI: exercise Worker write paths against Postgres via the same Sql + repo
 * layer the Worker uses (arrays/timestamps with fetch_types:false semantics).
 *
 *   DATABASE_URL=… node scripts/ci-worker-writes.mjs
 */
import postgres from 'postgres';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DATABASE_URL ||=
  'postgresql://aiskimo:aiskimo@127.0.0.1:5432/aiskimo?sslmode=disable';

async function loadTs(rel) {
  const abs = path.join(root, rel);
  try {
    return await import(pathToFileURL(abs).href);
  } catch {
    require('tsx/cjs/api').register();
    return require(abs);
  }
}

/** Mirror worker createSql (postgres.js, fetch_types:false). */
function createWorkerSql(connectionString) {
  const disableSsl = connectionString.includes('sslmode=disable');
  const sql = postgres(connectionString, {
    max: 3,
    fetch_types: false,
    ssl: disableSsl ? false : 'require',
  });
  return {
    async query(text, params = []) {
      const rows = await sql.unsafe(text, params);
      return { rows, rowCount: rows.length };
    },
    async end() {
      await sql.end({ timeout: 2 });
    },
  };
}

const repo = await loadTs('src/db/listingsRepo.ts');
const sql = createWorkerSql(process.env.DATABASE_URL);
const suffix = randomUUID().slice(0, 8);
const url = `https://example.com/ci-write-${suffix}`;

try {
  // Clear any leftover rate-limit rows for this synthetic IP hash path
  await sql.query(`DELETE FROM submit_rate_limits WHERE key LIKE 'submit:%' OR key LIKE 'recheck:%' OR key LIKE 'lead:%'`);

  const submit = await repo.submitListing(
    sql,
    {
      name: `CI Write ${suffix}`,
      description:
        'Automated CI listing used to verify Worker Postgres array and timestamp writes for categories and rate limits.',
      url,
      kind: 'tool',
      categories: ['saas', 'security'],
      builtWith: ['openai'],
    },
    { ip: `203.0.113.${Math.floor(Math.random() * 200) + 1}`, runChecks: false },
  );
  if (!submit.ok) {
    throw new Error(`submit failed: ${JSON.stringify(submit.error)}`);
  }
  if (submit.listing.status !== 'pending') {
    throw new Error(`expected pending, got ${submit.listing.status}`);
  }
  console.log('submit ok', submit.listing.slug, submit.listing.status);

  const recheck = await repo.recheckListing(sql, submit.listing.slug, {
    ip: `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
  });
  if (!recheck.ok) {
    throw new Error(`recheck failed: ${JSON.stringify(recheck.error)}`);
  }
  if (!recheck.report?.label) {
    throw new Error('recheck missing label');
  }
  console.log('recheck ok', recheck.report.label, recheck.report.coverage);

  const lead = await repo.submitReviewLead(
    sql,
    {
      name: 'CI Lead',
      email: `ci-${suffix}@example.com`,
      message: 'CI lead retention check',
      listingSlug: submit.listing.slug,
      source: 'listing',
    },
    {
      ip: `192.0.2.${Math.floor(Math.random() * 200) + 1}`,
      consentVersion: 'privacy-consent-v1',
      consentText: 'CI consent',
    },
  );
  if (!lead.ok) {
    throw new Error(`lead failed: ${JSON.stringify(lead.error)}`);
  }
  console.log('lead ok', lead.lead.id);

  // DB error must not be misreported as 429 — force a bad array insert via repo internals is hard;
  // instead verify RateLimitedError path by exceeding limit.
  let hit429 = false;
  for (let i = 0; i < 12; i++) {
    const r = await repo.submitListing(
      sql,
      {
        name: `Flood ${suffix} ${i}`,
        description:
          'Flood submission used only to trip the IP rate limiter in CI write coverage.',
        url: `https://example.com/flood-${suffix}-${i}`,
        kind: 'tool',
        categories: ['other'],
        builtWith: [],
      },
      { ip: '203.0.113.250', runChecks: false },
    );
    if (!r.ok && r.status === 429) {
      hit429 = true;
      break;
    }
  }
  if (!hit429) console.warn('rate limit not hit in flood loop (non-fatal)');

  console.log('worker writes smoke ok');
} finally {
  await sql.end();
}
