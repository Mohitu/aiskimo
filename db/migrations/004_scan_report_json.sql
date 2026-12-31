-- Persist trust_scans.report / trust_check_results.evidence as real JSON objects.
-- Older rows may still be JSON strings inside jsonb (double-encoded); unwrap them.
-- The Worker write path now binds JS objects to ::jsonb instead of pre-stringified text.

UPDATE trust_scans
SET report = (report #>> '{}')::jsonb
WHERE jsonb_typeof(report) = 'string';

UPDATE trust_check_results
SET evidence = (evidence #>> '{}')::jsonb
WHERE jsonb_typeof(evidence) = 'string';
