#!/usr/bin/env node
/**
 * Apply SQL files in db/migrations/ against DATABASE_URL (Hexdiv Postgres).
 * Hexdiv invokes this via hexdiv.toml [database] migrate on each change copy.
 *
 * Secrets: DATABASE_URL only from the environment — never argv or committed files.
 *
 * TLS follows libpq sslmode semantics (also PGSSLMODE when the URL has no sslmode):
 *   disable                 no TLS
 *   allow / prefer / require  TLS, certificate not verified (libpq "require")
 *   verify-ca / verify-full certificate verified (sslrootcert / PGSSLROOTCERT as CA)
 *   no sslmode              verified TLS, except plain local sockets / localhost (CI)
 */

import { readdir, readFile } from 'node:fs/promises';
import { readFileSync as readFileSyncFs } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));

export function sslConfig(url, env = process.env) {
  let mode = '';
  let rootCert = env.PGSSLROOTCERT || '';
  let host = '';
  if (url.startsWith('/')) {
    host = url; // unix socket directory
  } else {
    try {
      const u = new URL(url);
      mode = (u.searchParams.get('sslmode') || '').toLowerCase();
      rootCert = u.searchParams.get('sslrootcert') || rootCert;
      host = u.hostname || decodeURIComponent(u.searchParams.get('host') || '');
    } catch {
      // key=value conninfo
      const kv = Object.fromEntries(
        [...url.matchAll(/(\w+)=('([^']*)'|\S+)/g)].map((m) => [m[1], m[3] ?? m[2]]),
      );
      mode = (kv.sslmode || '').toLowerCase();
      rootCert = kv.sslrootcert || rootCert;
      host = kv.host || '';
    }
  }
  if (!mode) mode = (env.PGSSLMODE || '').toLowerCase();

  const local = !host || host.startsWith('/') || host === 'localhost' || host === '127.0.0.1' || host === '::1';

  if (mode === 'disable') return false;
  if (mode === 'allow' || mode === 'prefer' || mode === 'require') {
    return { rejectUnauthorized: false };
  }
  if (mode === 'no-verify') return { rejectUnauthorized: false };
  if (mode === 'verify-ca' || mode === 'verify-full') {
    const ssl = { rejectUnauthorized: true };
    if (rootCert && rootCert !== 'system') ssl.ca = readFileSyncFs(rootCert, 'utf8');
    if (mode === 'verify-ca') ssl.checkServerIdentity = () => undefined;
    return ssl;
  }
  // No sslmode anywhere.
  if (local) return false;
  const ssl = { rejectUnauthorized: true };
  if (rootCert && rootCert !== 'system') ssl.ca = readFileSyncFs(rootCert, 'utf8');
  return ssl;
}

export function stripSslmode(url) {
  if (url.startsWith('/')) return url;
  if (/^postgres(ql)?:\/\//i.test(url)) {
    try {
      const u = new URL(url);
      u.searchParams.delete('sslmode');
      return u.toString();
    } catch {
      return url;
    }
  }
  return url.replace(/(^|\s)sslmode=('([^']*)'|\S+)/g, '').trim();
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required (Hexdiv: hexdiv db url <name>).');
    process.exit(1);
  }

  // node-postgres lets sslmode in the URL override the ssl option (and treats
  // sslmode=require as verify-full), so drop sslmode from the URL and decide TLS here.
  const client = new pg.Client({
    connectionString: stripSslmode(url),
    ssl: sslConfig(url),
  });
  await client.connect();

  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const dir = join(__dirname, 'migrations');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    const id = file;
    const { rows } = await client.query('SELECT 1 FROM schema_migrations WHERE id = $1', [id]);
    if (rows.length) {
      console.log(`skip ${id}`);
      continue;
    }
    const sql = await readFile(join(dir, file), 'utf8');
    console.log(`apply ${id}`);
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [id]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  }

  await client.end();
  console.log('migrations up to date');
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
