#!/usr/bin/env node
/**
 * CI: parse + dry-run the Firestore→Postgres migrator without Firebase credentials.
 * 1) node --check (catches block-comment terminator traps and other syntax errors)
 * 2) --dry-run fixtures against shared helpers / migrator entrypoint
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runDryRunFixtures } from './migrate-firestore-helpers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const migrator = join(root, 'scripts/migrate-firestore-to-postgres.mjs');

const check = spawnSync(process.execPath, ['--check', migrator], {
  encoding: 'utf8',
  cwd: root,
});
if (check.status !== 0) {
  console.error(check.stderr || check.stdout);
  process.exit(check.status || 1);
}
console.log('node --check ok');

const result = runDryRunFixtures();
console.log('helper fixtures ok', result.fixtures);

const dry = spawnSync(process.execPath, [migrator, '--dry-run'], {
  encoding: 'utf8',
  cwd: root,
  env: { ...process.env },
});
if (dry.status !== 0) {
  console.error(dry.stderr || dry.stdout);
  process.exit(dry.status || 1);
}
process.stdout.write(dry.stdout);
console.log('ci-migrate-firestore-check ok');
