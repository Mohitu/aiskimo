/**
 * Delete review_leads past delete_after (12-month retention).
 *   DATABASE_URL=… node scripts/purge-expired-leads.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

const { createPgSql } = await loadTs('src/db/pgClient.ts');
const { purgeExpiredReviewLeads } = await loadTs('src/db/listingsRepo.ts');
const sql = createPgSql();
try {
  const n = await purgeExpiredReviewLeads(sql);
  console.log(`purged ${n} expired review leads`);
} finally {
  await sql.end();
}
