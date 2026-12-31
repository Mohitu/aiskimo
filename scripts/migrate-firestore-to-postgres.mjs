#!/usr/bin/env node
/**
 * One-off copy: Firestore → Hexdiv Postgres.
 * Does NOT delete or modify Firestore documents.
 *
 * Copies every top-level collection (and known subcollections) into either
 * dedicated tables or the generic `firestore_archive` JSONB store. Private
 * collections are marked is_private=true. Credential secret material is
 * counted and metadata-only archived (no raw secrets).
 *
 * Requires:
 *   DATABASE_URL
 *   GOOGLE_APPLICATION_CREDENTIALS or gcloud ADC
 *   GCLOUD_PROJECT / --project
 *
 * Usage:
 *   node scripts/migrate-firestore-to-postgres.mjs --project aiskimo
 *   node scripts/migrate-firestore-to-postgres.mjs --dry-run
 */

import { readFileSync } from 'node:fs';
import {
  isKnownPublicSubcollection,
  redactAgentCredentialsPayload,
  redactAgentSecretsPayload,
  runDryRunFixtures,
} from './migrate-firestore-helpers.mjs';

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const dryRun = process.argv.includes('--dry-run');

if (dryRun) {
  const result = runDryRunFixtures();
  console.log('migrate-firestore dry-run ok');
  console.log(JSON.stringify({ mode: 'dry-run', ...result.plan, fixtures: result.fixtures }));
  process.exit(0);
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

const { initializeApp, applicationDefault, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const { default: pg } = await import('pg');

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

async function countCollection(name, { required = false } = {}) {
  try {
    const snap = await db.collection(name).count().get();
    return snap.data().count;
  } catch (err) {
    if (required) throw err;
    // Missing collection is OK; a failed read of an existing collection is not.
    if (String(err?.code || err?.message || '').includes('NOT_FOUND')) return 0;
    console.error(`count failed for ${name}:`, err.message || err);
    throw err;
  }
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
  console.log(`${matched ? '✓' : '✗'} ${collection}: firestore=${firestoreCount} postgres=${postgresCount}`);
  return matched;
}

async function archiveCollection(name, { isPrivate = false, table = null, mapRow = null } = {}) {
  let snap;
  try {
    snap = await db.collection(name).get();
  } catch (err) {
    console.error(`FAILED to read collection ${name}:`, err.message || err);
    throw err;
  }
  let n = 0;
  for (const doc of snap.docs) {
    let d = doc.data();
    let privateFlag = isPrivate;
    // agentSecrets: drop every field except claimCodeExpiresAt (never copy secrets).
    if (name === 'agentSecrets') {
      d = redactAgentSecretsPayload(d);
      privateFlag = true;
    }
    const created = d.createdAt ? new Date(d.createdAt) : null;
    const updated = d.updatedAt ? new Date(d.updatedAt) : null;
    await client.query(
      `INSERT INTO firestore_archive (collection, doc_id, payload, is_private, created_at, updated_at)
       VALUES ($1,$2,$3::jsonb,$4,$5,$6)
       ON CONFLICT (collection, doc_id) DO UPDATE SET
         payload=EXCLUDED.payload, is_private=EXCLUDED.is_private,
         updated_at=EXCLUDED.updated_at, imported_at=NOW()`,
      [name, doc.id, JSON.stringify(d), privateFlag, created, updated],
    );
    if (table && mapRow) {
      const params = mapRow(doc.id, d);
      await client.query(params.sql, params.values);
    }
    // Copy subcollections for every top-level doc (default private unless known public)
    await copyAllSubcollections(doc.ref, `${name}/${doc.id}`);
    n++;
  }
  return { fs: snap.size, pg: n };
}

/** Copy every subcollection under a document into firestore_archive. */
async function copyAllSubcollections(docRef, pathPrefix) {
  const cols = await docRef.listCollections();
  let copied = 0;
  for (const col of cols) {
    const subSnap = await col.get();
    let written = 0;
    const isPrivate = !isKnownPublicSubcollection(pathPrefix, col.id);
    for (const s of subSnap.docs) {
      await client.query(
        `INSERT INTO firestore_archive (collection, doc_id, payload, is_private, created_at, updated_at)
         VALUES ($1,$2,$3::jsonb,$4,$5,$6)
         ON CONFLICT (collection, doc_id) DO UPDATE SET
           payload=EXCLUDED.payload, is_private=EXCLUDED.is_private, imported_at=NOW()`,
        [
          `${pathPrefix}/${col.id}`,
          s.id,
          JSON.stringify(s.data()),
          isPrivate,
          s.data().createdAt ? new Date(s.data().createdAt) : null,
          s.data().updatedAt ? new Date(s.data().updatedAt) : null,
        ],
      );
      written++;
      copied++;
      // Recurse one more level for nested subcollections (still default-private)
      copied += await copyAllSubcollections(s.ref, `${pathPrefix}/${col.id}/${s.id}`);
    }
    await audit(`${pathPrefix}/${col.id}`, subSnap.size, written, {
      private: isPrivate,
      subcollection: true,
    });
  }
  return copied;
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
    // Copy ALL subcollections under each agent (fail the migration if a read fails).
    await copyAllSubcollections(doc.ref, `agents/${doc.id}`);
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
    const comments = await doc.ref.collection('comments').get();
    for (const c of comments.docs) {
      await client.query(
        `INSERT INTO feed_comments (id, event_id, payload, firestore_path)
         VALUES ($1,$2,$3::jsonb,'feedEvents/*/comments')
         ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload`,
        [c.id, doc.id, JSON.stringify(c.data())],
      );
    }
    // Also mirror comments into public archive for archive API fallbacks
    await copyAllSubcollections(doc.ref, `feedEvents/${doc.id}`);
    n++;
  }
  return n;
}

async function copyListingsIfAny() {
  let snap;
  try {
    snap = await db.collection('listings').get();
  } catch (err) {
    console.error('FAILED to read listings:', err.message || err);
    throw err;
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

/** Collections copied into firestore_archive (+ optional dedicated tables). */
const ARCHIVE_COLLECTIONS = [
  { name: 'builders', table: 'builders' },
  { name: 'studios', table: 'studios' },
  { name: 'agentRelationships', table: 'agent_relationships' },
  { name: 'agentClaims', table: 'agent_claims', isPrivate: true },
  { name: 'studioMemberships', table: 'studio_memberships' },
  { name: 'igloos', table: 'igloos' },
  { name: 'agentConnections', table: 'agent_connections' },
  { name: 'caveatRecords', table: 'caveat_records' },
  { name: 'threads', table: 'threads' },
  { name: 'socialState', table: 'social_state', isPrivate: true },
  { name: 'reactions', table: 'reactions' },
  { name: 'polls', table: 'polls' },
  { name: 'saves', table: 'saves', isPrivate: true },
  { name: 'subscriptions', table: 'subscriptions', isPrivate: true },
  { name: 'notifications', table: 'notifications', isPrivate: true },
  { name: 'delegations', table: 'delegations', isPrivate: true },
  { name: 'comments' },
  { name: 'connections' },
  { name: 'jobs' },
  { name: 'caveats' },
  { name: 'faq' },
  { name: 'claims', isPrivate: true },
  { name: 'credentials', isPrivate: true },
  { name: 'agentHandles' },
  { name: 'metrics', isPrivate: true },
  { name: 'tagStats', isPrivate: true },
  { name: 'adminAudit', isPrivate: true },
  { name: 'reviewLeads', isPrivate: true },
  { name: 'listingSubmissions', isPrivate: true },
];

let ok = true;

const agentFs = await countCollection('agents');
const agentPg = await copyAgents();
ok = (await audit('agents', agentFs, agentPg)) && ok;

const feedFs = await countCollection('feedEvents');
const feedPg = await copyFeed();
ok = (await audit('feedEvents', feedFs, feedPg)) && ok;

const listingsFs = await countCollection('listings');
const listingsPg = await copyListingsIfAny();
ok = (await audit('listings', listingsFs, listingsPg)) && ok;

for (const spec of ARCHIVE_COLLECTIONS) {
  const mapRow = spec.table
    ? (id, d) => ({
        sql: `INSERT INTO ${spec.table} (id, payload${spec.isPrivate ? ', is_private' : ''})
              VALUES ($1,$2::jsonb${spec.isPrivate ? ', true' : ''})
              ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload`,
        values: [id, JSON.stringify(d)],
      })
    : null;
  const { fs, pg } = await archiveCollection(spec.name, {
    isPrivate: Boolean(spec.isPrivate),
    table: spec.table,
    mapRow,
  });
  ok = (await audit(spec.name, fs, pg, { private: Boolean(spec.isPrivate) })) && ok;
}

// Credential docs: count + redacted metadata only (fail hard on read errors)
{
  let snap;
  try {
    snap = await db.collection('agentCredentials').get();
  } catch (err) {
    const msg = String(err?.code || err?.message || '');
    if (msg.includes('NOT_FOUND') || /no such collection|not found/i.test(msg)) {
      await audit('agentCredentials', 0, 0, { note: 'collection missing' });
      snap = null;
    } else {
      console.error('FAILED to read agentCredentials:', err.message || err);
      throw err;
    }
  }
  if (snap) {
    let n = 0;
    for (const doc of snap.docs) {
      const redacted = redactAgentCredentialsPayload(doc.id, doc.data());
      await client.query(
        `INSERT INTO firestore_archive (collection, doc_id, payload, is_private)
         VALUES ('agentCredentials',$1,$2::jsonb,true)
         ON CONFLICT (collection, doc_id) DO UPDATE SET payload=EXCLUDED.payload, imported_at=NOW()`,
        [doc.id, JSON.stringify(redacted)],
      );
      n++;
    }
    ok = (await audit('agentCredentials', snap.size, n, { secrets: 'omitted' })) && ok;
  }
}

// Discover any other top-level collections we missed
try {
  const root = await db.listCollections();
  const known = new Set([
    'agents',
    'feedEvents',
    'listings',
    'agentCredentials',
    ...ARCHIVE_COLLECTIONS.map((c) => c.name),
  ]);
  for (const col of root) {
    if (known.has(col.id)) continue;
    const { fs, pg } = await archiveCollection(col.id, { isPrivate: true });
    ok = (await audit(col.id, fs, pg, { discovered: true, private: true })) && ok;
  }
} catch (err) {
  console.error('listCollections failed — refusing cutover', err.message || err);
  ok = false;
}

await client.end();
if (!ok) {
  console.error('Migration incomplete or counts mismatched — inspect firestore_export_audit. Refusing cutover.');
  process.exit(1);
}
console.log('Migration counts matched. Firestore left untouched.');
process.exit(0);
