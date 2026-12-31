/**
 * Bulk-recompute Security/Trust scores from stored check results (methodology v0.4+).
 * Does not re-hit the network — only rebuilds scores/labels into DB columns + scan report JSON.
 *
 *   DATABASE_URL=… npm run rescore
 *   DATABASE_URL=… npm run rescore -- --dry-run
 *   DATABASE_URL=… npm run rescore -- --limit 100
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DATABASE_URL ||=
  'postgresql://aiskimo:aiskimo@127.0.0.1:5432/aiskimo?sslmode=disable';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const limitIdx = args.indexOf('--limit');
const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : null;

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
const { buildDualReport } = await loadTs('src/domain/trust/aggregate.ts');
const { TRUST_CHECK_VERSION } = await loadTs('src/domain/trust/types.ts');

const sql = createPgSql();

function decodeJson(value) {
  if (value == null) return null;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value;
}

try {
  const { rows } = await sql.query(
    `SELECT l.id, l.slug, l.latest_scan_id, s.report, s.checked_at, s.version
     FROM listings l
     JOIN trust_scans s ON s.id = l.latest_scan_id
     WHERE l.status = 'published'
       AND l.latest_scan_id IS NOT NULL
     ORDER BY l.slug
     ${limit && Number.isFinite(limit) ? `LIMIT ${Math.max(1, Math.floor(limit))}` : ''}`,
  );

  const buckets = {
    '0': 0,
    '1-49': 0,
    '50-79': 0,
    '80-84': 0,
    '85-95': 0,
    '96-100': 0,
    null: 0,
  };
  const labels = {};
  let updated = 0;
  let skipped = 0;
  let maxTrust = null;
  let trustZero = 0;
  let highConcern = 0;

  for (const row of rows) {
    const report = decodeJson(row.report);
    const checks = Array.isArray(report?.checks) ? report.checks : [];
    if (!checks.length) {
      skipped += 1;
      continue;
    }

    const rebuilt = buildDualReport(checks, report.checkedAt || row.checked_at || new Date().toISOString(), {
      lastChangedAt: report.lastChangedAt,
      lastAttemptAt: report.lastAttemptAt,
      scanFailed: report.scanFailed,
      stale: report.stale ?? false,
      limitations: report.limitations,
    });

    const t = rebuilt.trust.score;
    if (t == null) buckets.null += 1;
    else if (t === 0) {
      buckets['0'] += 1;
      trustZero += 1;
    } else if (t < 50) buckets['1-49'] += 1;
    else if (t < 80) buckets['50-79'] += 1;
    else if (t < 85) buckets['80-84'] += 1;
    else if (t <= 95) buckets['85-95'] += 1;
    else buckets['96-100'] += 1;
    if (t != null && (maxTrust == null || t > maxTrust)) maxTrust = t;
    labels[rebuilt.label] = (labels[rebuilt.label] ?? 0) + 1;
    if (rebuilt.label === 'high_concern') highConcern += 1;

    if (dryRun) continue;

    const nextReport = {
      ...report,
      ...rebuilt,
      checks, // keep original check evidence/summaries
      version: TRUST_CHECK_VERSION,
    };

    await sql.query(
      `UPDATE trust_scans SET
         security_score = $2,
         trust_score = $3,
         coverage = $4,
         combined_label = $5,
         stale = $6,
         version = $7,
         security_points = $8,
         security_max_points = $9,
         trust_points = $10,
         trust_max_points = $11,
         security_band = $12,
         trust_band = $13,
         security_summary = $14,
         trust_summary = $15,
         report = $16::jsonb
       WHERE id = $1`,
      [
        row.latest_scan_id,
        rebuilt.security.score,
        rebuilt.trust.score,
        rebuilt.coverage,
        rebuilt.label,
        rebuilt.stale,
        TRUST_CHECK_VERSION,
        rebuilt.security.points,
        rebuilt.security.maxPoints,
        rebuilt.trust.points,
        rebuilt.trust.maxPoints,
        rebuilt.security.band,
        rebuilt.trust.band,
        rebuilt.security.summary,
        rebuilt.trust.summary,
        JSON.stringify(nextReport),
      ],
    );

    await sql.query(
      `UPDATE listings SET
         security_score = $2,
         trust_score = $3,
         coverage = $4,
         combined_label = $5,
         stale = $6,
         updated_at = NOW()
       WHERE id = $1`,
      [
        row.id,
        rebuilt.security.score,
        rebuilt.trust.score,
        rebuilt.coverage,
        rebuilt.label,
        rebuilt.stale,
      ],
    );
    updated += 1;
  }

  console.log(
    JSON.stringify(
      {
        methodology: TRUST_CHECK_VERSION,
        dryRun,
        scannedRows: rows.length,
        updated,
        skipped,
        maxTrust,
        trustZero,
        highConcern,
        trustBuckets: buckets,
        labels,
      },
      null,
      2,
    ),
  );
} finally {
  await sql.end();
}
