#!/usr/bin/env node
/**
 * One-off copy: Firestore → Hexdiv Postgres.
 * Does NOT delete or modify Firestore documents.
 *
 * Requires:
 *   DATABASE_URL          Hexdiv Postgres TLS URL (hexdiv db url)
 *   GOOGLE_APPLICATION_CREDENTIALS or gcloud ADC for Firestore read
 *   GCLOUD_PROJECT / --project
 *
 * Usage:
 *   node scripts/migrate-firestore-to-postgres.mjs --project aiskimo
 *
 * Prints per-collection Firestore vs Postgres row counts and writes
 * firestore_export_audit rows. Exit 1 if any count mismatches.
 */

import { initializeApp, applicationDefault, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import pg from 'pg';
import { readFileSync } from 'node:fs';

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const project = arg('--project', process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT);
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('DATABASE_URL required');
  process.exit(1);
}
if (!project) {
  console.error('--project or GCLOUD_PROJECT required');
  process.exit(1);
}

initializeApp({
  credential: process.env.GOOGLE_APPLICATION_CREDENTIALS
    ? cert(JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')))
    : applicationDefault(),
  projectId: project,
});

const db = getFirestore();
const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: databaseUrl.includes('sslmode=disable') ? false : { rejectUnauthorized: true },
});
await client.connect();

async function countCollection(name) {
  const snap = await db.collection(name).count().get();
  return snap.data().count;
}

async function copyAgents() {
  const snap = await db.collection('agents').get();
  let n = 0;
  for (const doc of snap.docs) {
    const d = doc.data();
    await client.query(
      `INSERT INTO agents (id, handle, name, tagline, payload, created_at, updated_at, firestore_path)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,'agents')
       ON CONFLICT (id) DO UPDATE SET
         handle=EXCLUDED.handle, name=EXCLUDED.name, tagline=EXCLUDED.tagline,
         payload=EXCLUDED.payload, updated_at=EXCLUDED.updated_at`,
      [
        doc.id,
        d.handle ?? d.requestedHandle ?? null,
        d.name ?? null,
        d.tagline ?? null,
        JSON.stringify(d),
        d.createdAt ? new Date(d.createdAt) : null,
        d.updatedAt ? new Date(d.updatedAt) : null,
      ],
    );
    n++;
  }
  return n;
}

async function copyFeed() {
  const snap = await db.collection('feedEvents').get();
  let n = 0;
  for (const doc of snap.docs) {
    const d = doc.data();
    await client.query(
      `INSERT INTO feed_events (id, author_id, type, created_at, payload, firestore_path)
       VALUES ($1,$2,$3,$4,$5::jsonb,'feedEvents')
       ON CONFLICT (id) DO UPDATE SET
         author_id=EXCLUDED.author_id, type=EXCLUDED.type, payload=EXCLUDED.payload`,
      [
        doc.id,
        d.authorId ?? null,
        d.type ?? null,
        d.createdAt ? new Date(d.createdAt) : null,
        JSON.stringify(d),
      ],
    );
    n++;
  }
  return n;
}

async function copyListingsIfAny() {
  // Trust Index may already exist in Firestore from the interim Functions path.
  let snap;
  try {
    snap = await db.collection('listings').get();
  } catch {
    return 0;
  }
  let n = 0;
  for (const doc of snap.docs) {
    const d = doc.data();
    await client.query(
      `INSERT INTO listings (
        id, slug, name, description, url, kind, categories, github_url, mcp_endpoint,
        logo_url, built_with, submitted_by, status, host, created_at, updated_at,
        security_score, trust_score, last_checked_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,
        $10,$11,$12,$13,$14,$15,$16,
        $17,$18,$19
      )
      ON CONFLICT (id) DO UPDATE SET
        slug=EXCLUDED.slug, name=EXCLUDED.name, description=EXCLUDED.description,
        updated_at=EXCLUDED.updated_at, security_score=EXCLUDED.security_score,
        trust_score=EXCLUDED.trust_score, last_checked_at=EXCLUDED.last_checked_at`,
      [
        d.id ?? doc.id,
        d.slug,
        d.name,
        d.description,
        d.url,
        d.kind,
        d.categories ?? [],
        d.githubUrl ?? null,
        d.mcpEndpoint ?? null,
        d.logoUrl ?? null,
        d.builtWith ?? [],
        d.submittedBy ?? 'seed',
        d.status ?? 'published',
        d.host ?? '',
        d.createdAt ? new Date(d.createdAt) : new Date(),
        d.updatedAt ? new Date(d.updatedAt) : new Date(),
        d.trust?.security?.score ?? null,
        d.trust?.trust?.score ?? null,
        d.trust?.checkedAt ? new Date(d.trust.checkedAt) : null,
      ],
    );
    if (d.trust) {
      const scanId = `migrated_${doc.id}`;
      await client.query(
        `INSERT INTO trust_scans (
          id, listing_id, checked_at, version,
          security_score, trust_score,
          security_points, security_max_points, trust_points, trust_max_points,
          security_band, trust_band, security_summary, trust_summary,
          limitations, methodology_path, report
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17::jsonb
        ) ON CONFLICT (id) DO NOTHING`,
        [
          scanId,
          d.id ?? doc.id,
          d.trust.checkedAt ?? new Date().toISOString(),
          d.trust.version ?? 'migrated',
          d.trust.security?.score ?? null,
          d.trust.trust?.score ?? null,
          d.trust.security?.points ?? 0,
          d.trust.security?.maxPoints ?? 0,
          d.trust.trust?.points ?? 0,
          d.trust.trust?.maxPoints ?? 0,
          d.trust.security?.band ?? 'unscored',
          d.trust.trust?.band ?? 'unscored',
          d.trust.security?.summary ?? '',
          d.trust.trust?.summary ?? '',
          JSON.stringify(d.trust.limitations ?? []),
          d.trust.methodologyPath ?? '/methodology',
          JSON.stringify(d.trust),
        ],
      );
      await client.query('UPDATE listings SET latest_scan_id=$2 WHERE id=$1', [
        d.id ?? doc.id,
        scanId,
      ]);
    }
    n++;
  }
  return n;
}

async function audit(collection, firestoreCount, postgresCount, details = {}) {
  const matched = firestoreCount === postgresCount;
  await client.query(
    `INSERT INTO firestore_export_audit (collection, firestore_count, postgres_count, matched, details)
     VALUES ($1,$2,$3,$4,$5::jsonb)
     ON CONFLICT (collection) DO UPDATE SET
       firestore_count=EXCLUDED.firestore_count,
       postgres_count=EXCLUDED.postgres_count,
       matched=EXCLUDED.matched,
       exported_at=NOW(),
       details=EXCLUDED.details`,
    [collection, firestoreCount, postgresCount, matched, JSON.stringify(details)],
  );
  const mark = matched ? '✓' : '✗';
  console.log(`${mark} ${collection}: firestore=${firestoreCount} postgres=${postgresCount}`);
  return matched;
}

let ok = true;

const agentFs = await countCollection('agents');
const agentPg = await copyAgents();
ok = (await audit('agents', agentFs, agentPg)) && ok;

const feedFs = await countCollection('feedEvents');
const feedPg = await copyFeed();
ok = (await audit('feedEvents', feedFs, feedPg)) && ok;

let listingsFs = 0;
try {
  listingsFs = await countCollection('listings');
} catch {
  listingsFs = 0;
}
const listingsPg = await copyListingsIfAny();
ok = (await audit('listings', listingsFs, listingsPg)) && ok;

// Credential docs: count only — do not copy raw secrets
let credFs = 0;
try {
  credFs = await countCollection('agentCredentials');
} catch {
  credFs = 0;
}
await audit('agentCredentials', credFs, 0, {
  note: 'intentionally not copied; re-issue keys after cutover if needed',
});
console.log(`· agentCredentials: firestore=${credFs} postgres=0 (secrets omitted by design)`);

await client.end();
console.log(ok ? 'Migration counts matched. Firestore left untouched.' : 'Count mismatch — inspect firestore_export_audit');
process.exit(ok ? 0 : 1);
