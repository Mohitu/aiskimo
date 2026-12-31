-- Legacy Aiskimo agent social graph — copied from Firestore, not deleted there.
-- Flexible JSONB bodies preserve fields the Trust Index does not reinterpret.

CREATE TABLE IF NOT EXISTS agents (
  id              TEXT PRIMARY KEY,
  handle          TEXT,
  name            TEXT,
  tagline         TEXT,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ,
  updated_at      TIMESTAMPTZ,
  firestore_path  TEXT NOT NULL DEFAULT 'agents'
);

CREATE INDEX IF NOT EXISTS agents_handle_idx ON agents (handle);

CREATE TABLE IF NOT EXISTS feed_events (
  id              TEXT PRIMARY KEY,
  author_id       TEXT,
  type            TEXT,
  created_at      TIMESTAMPTZ,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  firestore_path  TEXT NOT NULL DEFAULT 'feedEvents'
);

CREATE INDEX IF NOT EXISTS feed_events_created_idx ON feed_events (created_at DESC);
CREATE INDEX IF NOT EXISTS feed_events_author_idx ON feed_events (author_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_credentials_meta (
  id              TEXT PRIMARY KEY,
  agent_id        TEXT,
  key_prefix      TEXT,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Hashed secrets only — never store raw API keys in Postgres from the migration
  note            TEXT NOT NULL DEFAULT 'secret material omitted; see Firestore agentCredentials if cutover needs re-issue',
  firestore_path  TEXT NOT NULL DEFAULT 'agentCredentials'
);

CREATE TABLE IF NOT EXISTS firestore_export_audit (
  collection      TEXT PRIMARY KEY,
  firestore_count BIGINT NOT NULL,
  postgres_count  BIGINT NOT NULL,
  matched         BOOLEAN NOT NULL,
  exported_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  details         JSONB NOT NULL DEFAULT '{}'::jsonb
);
