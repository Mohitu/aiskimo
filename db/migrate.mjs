#!/usr/bin/env node
/**
 * Apply SQL files in db/migrations/ against DATABASE_URL (Hexdiv Postgres).
 * Hexdiv invokes this via hexdiv.toml [database] migrate on each change copy.
 *
 * Secrets: DATABASE_URL only from the environment — never argv or committed files.
 *
 * TCP connections always verify TLS (certificate chain and hostname), using the
 * system CAs or the CA named by sslrootcert / PGSSLROOTCERT. Local Unix sockets
 * (used by Hexdiv's test database copies) need no TLS, and localhost may use an
 * explicit sslmode=disable (CI and local development).
 */

import { readdir, readFile } from 'node:fs/promises';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootRequire = createRequire(import.meta.url);
const pgRequire = createRequire(rootRequire.resolve('pg/package.json'));
const parseConnectionString = pgRequire('pg-connection-string');

// node-postgres lets TLS settings in the connection string override the ssl option.
const TLS_PARAMS = ['sslmode', 'ssl', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function splitQuery(url) {
  if (url.startsWith('/')) return { before: url, query: null, after: '' };
  const q = url.indexOf('?');
  if (q < 0) return { before: url, query: null, after: '' };
  const hash = url.indexOf('#', q);
  const end = hash < 0 ? url.length : hash;
  return { before: url.slice(0, q), query: url.slice(q + 1, end), after: url.slice(end) };
}

function paramName(part) {
  const key = part.split('=')[0].replace(/\+/g, ' ');
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

export function stripTlsParams(url) {
  const { before, query, after } = splitQuery(url);
  if (query === null) return url;
  const kept = query.split('&').filter((part) => part && !TLS_PARAMS.includes(paramName(part)));
  return before + (kept.length ? '?' + kept.join('&') : '') + after;
}

export function sslConfig(url, env = process.env) {
  const params = new URLSearchParams(splitQuery(url).query || '');
  let parsed;
  try {
    parsed = parseConnectionString(stripTlsParams(url));
  } catch {
    // Do not include the connection string in the error; it may contain a password.
    throw new Error('DATABASE_URL could not be parsed as a Postgres connection string.');
  }

  // Same precedence as node-postgres: connection string, then PGHOST, then localhost.
  const host = String(parsed.host || env.PGHOST || '');
  if (host.startsWith('/')) return false; // Unix socket: never leaves the machine.
  if (!host) return false; // No host and no PGHOST: node-postgres connects to localhost.

  const urlMode = (params.get('sslmode') || '').toLowerCase();
  const mode = urlMode || (env.PGSSLMODE || '').toLowerCase();
  const local = LOCAL_HOSTS.has(host.toLowerCase());
  if (urlMode === 'disable' && local) return false;
  if (mode === 'disable') {
    throw new Error('sslmode=disable is only allowed for a local database.');
  }

  const ssl = { rejectUnauthorized: true };
  const rootCert = params.get('sslrootcert') || env.PGSSLROOTCERT || '';
  if (rootCert && rootCert !== 'system') ssl.ca = readFileSync(rootCert, 'utf8');
  if (host.toLowerCase() === 'db.hexdiv.com') ssl.servername = 'db.hexdiv.com';
  return ssl;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required (Hexdiv: hexdiv db url <name>).');
    process.exit(1);
  }

  const ssl = sslConfig(url);
  const client = new pg.Client({
    connectionString: stripTlsParams(url),
    ssl,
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

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
