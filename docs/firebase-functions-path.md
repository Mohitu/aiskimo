# Duplicate Firebase Functions Trust Index path

The Cloudflare Worker + Hexdiv Postgres path is the intended production surface
(`worker/`). Firebase Cloud Functions still expose a parallel Trust Index router
in `functions/src/trustRoutes.ts` for continuity during cutover.

## Behaviour

- When `DATABASE_URL` is set, Functions use the same Postgres repos as the Worker
  (`src/db/listingsRepo.ts`).
- When `DATABASE_URL` is **unset**, Functions fall back to the legacy Firestore
  store (`functions/src/listingsStore.ts`).

## Status

- **Prefer the Worker** for public SSR, badges, sitemaps, redirects, and APIs.
- Keep Functions available until DNS/cutover (CEO-owned). Do not delete the
  Firestore fallback yet; it is intentional for rollback.
- New review-round features (pending moderation, SSRF guards, consent, disputes,
  methodology labels) live in shared `src/` modules and apply to both paths when
  Postgres is configured.

## Retire later

After cutover and a soak period, remove Firestore trust writes and the
`usePostgres()` branch, or pin Functions to Postgres-only.
