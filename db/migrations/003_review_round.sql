-- Review-round schema: coverage/labels, unknown check status, consent, disputes,
-- full legacy archive tables, and unwrap double-encoded trust_scans.report.

ALTER TABLE trust_check_results DROP CONSTRAINT IF EXISTS trust_check_results_status_check;
ALTER TABLE trust_check_results
  ADD CONSTRAINT trust_check_results_status_check
  CHECK (status IN ('pass', 'warn', 'fail', 'skip', 'unknown'));

ALTER TABLE trust_scans
  ADD COLUMN IF NOT EXISTS coverage INTEGER,
  ADD COLUMN IF NOT EXISTS combined_label TEXT,
  ADD COLUMN IF NOT EXISTS stale BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE listings
  ADD COLUMN IF NOT EXISTS last_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS coverage INTEGER,
  ADD COLUMN IF NOT EXISTS combined_label TEXT,
  ADD COLUMN IF NOT EXISTS stale BOOLEAN NOT NULL DEFAULT FALSE;

-- Unwrap jsonb that was stored as a JSON string (double-encoded).
UPDATE trust_scans
SET report = (report #>> '{}')::jsonb
WHERE jsonb_typeof(report) = 'string';

UPDATE trust_check_results
SET evidence = (evidence #>> '{}')::jsonb
WHERE jsonb_typeof(evidence) = 'string';

ALTER TABLE review_leads
  ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consent_version TEXT,
  ADD COLUMN IF NOT EXISTS consent_text TEXT,
  ADD COLUMN IF NOT EXISTS delete_after TIMESTAMPTZ;

UPDATE review_leads
SET delete_after = created_at + INTERVAL '12 months'
WHERE delete_after IS NULL;

CREATE TABLE IF NOT EXISTS listing_disputes (
  id            TEXT PRIMARY KEY,
  listing_id    TEXT REFERENCES listings (id) ON DELETE CASCADE,
  listing_slug  TEXT,
  name          TEXT,
  email         TEXT,
  message       TEXT NOT NULL,
  client_hash   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status        TEXT NOT NULL DEFAULT 'received'
);

CREATE INDEX IF NOT EXISTS listing_disputes_listing_idx ON listing_disputes (listing_id);

-- Generic JSONB archive for every Firestore collection (private + public).
CREATE TABLE IF NOT EXISTS firestore_archive (
  collection    TEXT NOT NULL,
  doc_id        TEXT NOT NULL,
  payload       JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_private    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ,
  updated_at    TIMESTAMPTZ,
  imported_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (collection, doc_id)
);

CREATE INDEX IF NOT EXISTS firestore_archive_collection_idx
  ON firestore_archive (collection);

CREATE TABLE IF NOT EXISTS builders (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'builders'
);
CREATE TABLE IF NOT EXISTS studios (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'studios'
);
CREATE TABLE IF NOT EXISTS agent_relationships (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'agentRelationships'
);
CREATE TABLE IF NOT EXISTS agent_claims (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  firestore_path TEXT NOT NULL DEFAULT 'agentClaims'
);
CREATE TABLE IF NOT EXISTS studio_memberships (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'studioMemberships'
);
CREATE TABLE IF NOT EXISTS igloos (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'igloos'
);
CREATE TABLE IF NOT EXISTS feed_comments (
  id TEXT PRIMARY KEY,
  event_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'feedEvents/*/comments'
);
CREATE TABLE IF NOT EXISTS agent_faq (
  id TEXT PRIMARY KEY,
  agent_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'agents/*/faq'
);
CREATE TABLE IF NOT EXISTS agent_jobs (
  id TEXT PRIMARY KEY,
  agent_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'agents/*/jobs'
);
CREATE TABLE IF NOT EXISTS agent_connections (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'agentConnections'
);
CREATE TABLE IF NOT EXISTS caveat_records (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'caveatRecords'
);
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'threads'
);
CREATE TABLE IF NOT EXISTS social_state (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  firestore_path TEXT NOT NULL DEFAULT 'socialState'
);
CREATE TABLE IF NOT EXISTS reactions (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'reactions'
);
CREATE TABLE IF NOT EXISTS polls (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path TEXT NOT NULL DEFAULT 'polls'
);
CREATE TABLE IF NOT EXISTS saves (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  firestore_path TEXT NOT NULL DEFAULT 'saves'
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  firestore_path TEXT NOT NULL DEFAULT 'subscriptions'
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  firestore_path TEXT NOT NULL DEFAULT 'notifications'
);
CREATE TABLE IF NOT EXISTS delegations (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  firestore_path TEXT NOT NULL DEFAULT 'delegations'
);
