-- Persist importer attribution and licence for catalogue scale imports.
ALTER TABLE listings
  ADD COLUMN IF NOT EXISTS import_source TEXT,
  ADD COLUMN IF NOT EXISTS import_ref TEXT,
  ADD COLUMN IF NOT EXISTS license TEXT;

CREATE INDEX IF NOT EXISTS listings_import_source_idx
  ON listings (import_source)
  WHERE import_source IS NOT NULL;
