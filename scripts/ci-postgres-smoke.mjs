/**
 * CI smoke: decode helpers + Postgres connectivity (DATABASE_URL required).
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
const { decodeTextArray, decodeJsonb, encodeJsonbParam } = await loadTs('src/db/decode.ts');
const { listPublished } = await loadTs('src/db/listingsRepo.ts');

if (JSON.stringify(decodeTextArray('{a,b}')) !== JSON.stringify(['a', 'b'])) {
  throw new Error('array decode failed');
}
const obj = decodeJsonb(JSON.stringify(JSON.stringify({ ok: true })));
if (!obj || obj.ok !== true) throw new Error('jsonb decode failed');

const sql = createPgSql();
try {
  await sql.query('SELECT 1');
  await sql.query('SELECT $1::jsonb as j', [encodeJsonbParam({ hello: 'world' })]);
  await listPublished(sql, 1);
} finally {
  await sql.end();
}
console.log('postgres smoke ok');
