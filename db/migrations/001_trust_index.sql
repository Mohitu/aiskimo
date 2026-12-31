-- Aiskimo Trust Index (Hexdiv Postgres)
-- Applied by: npm run db:migrate  (see db/migrate.mjs)
-- Hexdiv runs this on a per-change DB copy first, then on main when tests pass.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS listings (
  id              TEXT PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  description     TEXT NOT NULL,
  url             TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('tool', 'agent', 'mcp_server')),
  categories      TEXT[] NOT NULL DEFAULT '{}',
  github_url      TEXT,
  mcp_endpoint    TEXT,
  logo_url        TEXT,
  built_with      TEXT[] NOT NULL DEFAULT '{}',
  submitted_by    TEXT NOT NULL CHECK (submitted_by IN ('human', 'agent', 'seed')),
  status          TEXT NOT NULL CHECK (status IN ('published', 'pending', 'rejected')),
  host            TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Denormalised latest dual scores for directory / SSR pages
  security_score  INTEGER,
  trust_score     INTEGER,
  last_checked_at TIMESTAMPTZ,
  latest_scan_id  TEXT
);

CREATE INDEX IF NOT EXISTS listings_status_updated_idx
  ON listings (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS listings_categories_gin
  ON listings USING GIN (categories);
CREATE INDEX IF NOT EXISTS listings_built_with_gin
  ON listings USING GIN (built_with);
CREATE INDEX IF NOT EXISTS listings_host_idx ON listings (host);
CREATE UNIQUE INDEX IF NOT EXISTS listings_url_unique ON listings (url);

CREATE TABLE IF NOT EXISTS trust_scans (
  id                   TEXT PRIMARY KEY,
  listing_id           TEXT NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  checked_at           TIMESTAMPTZ NOT NULL,
  version              TEXT NOT NULL,
  security_score       INTEGER,
  trust_score          INTEGER,
  security_points      INTEGER NOT NULL DEFAULT 0,
  security_max_points  INTEGER NOT NULL DEFAULT 0,
  trust_points         INTEGER NOT NULL DEFAULT 0,
  trust_max_points     INTEGER NOT NULL DEFAULT 0,
  security_band        TEXT NOT NULL DEFAULT 'unscored',
  trust_band           TEXT NOT NULL DEFAULT 'unscored',
  security_summary     TEXT NOT NULL DEFAULT '',
  trust_summary        TEXT NOT NULL DEFAULT '',
  limitations          JSONB NOT NULL DEFAULT '[]'::jsonb,
  methodology_path     TEXT NOT NULL DEFAULT '/methodology',
  report               JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS trust_scans_listing_checked_idx
  ON trust_scans (listing_id, checked_at DESC);

CREATE TABLE IF NOT EXISTS trust_check_results (
  id            BIGSERIAL PRIMARY KEY,
  scan_id       TEXT NOT NULL REFERENCES trust_scans (id) ON DELETE CASCADE,
  check_id      TEXT NOT NULL,
  pillar        TEXT NOT NULL CHECK (pillar IN ('security', 'trust')),
  status        TEXT NOT NULL CHECK (status IN ('pass', 'warn', 'fail', 'skip')),
  summary       TEXT NOT NULL,
  evidence      JSONB NOT NULL DEFAULT '{}'::jsonb,
  points        INTEGER NOT NULL DEFAULT 0,
  max_points    INTEGER NOT NULL DEFAULT 0,
  scoring_note  TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS trust_check_results_scan_idx ON trust_check_results (scan_id);

CREATE TABLE IF NOT EXISTS listing_submissions (
  id           TEXT PRIMARY KEY,
  payload      JSONB NOT NULL,
  client_hash  TEXT,
  status       TEXT NOT NULL DEFAULT 'received',
  listing_id   TEXT REFERENCES listings (id) ON DELETE SET NULL,
  error        JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS review_leads (
  id            TEXT PRIMARY KEY,
  listing_id    TEXT REFERENCES listings (id) ON DELETE SET NULL,
  listing_slug  TEXT,
  listing_name  TEXT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  company       TEXT,
  message       TEXT,
  source        TEXT NOT NULL DEFAULT 'other',
  emailed       BOOLEAN NOT NULL DEFAULT FALSE,
  client_hash   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS review_leads_created_idx ON review_leads (created_at DESC);

CREATE TABLE IF NOT EXISTS submit_rate_limits (
  key         TEXT PRIMARY KEY,
  stamps      BIGINT[] NOT NULL DEFAULT '{}',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  id          TEXT PRIMARY KEY,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
