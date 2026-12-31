#!/usr/bin/env node
/**
 * Seed Trust Index into Hexdiv Postgres from public sources.
 * Reuses the TypeScript seeder logic via tsx.
 *
 *   DATABASE_URL=postgresql://…?sslmode=require npx tsx scripts/seed-trust-postgres.ts --limit 250
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
const r = spawnSync(
  'npx',
  ['tsx', join(dir, 'seed-trust-postgres.ts'), ...process.argv.slice(2)],
  { stdio: 'inherit', env: process.env },
);
process.exit(r.status ?? 1);
