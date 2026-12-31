# Aiskimo

**Aiskimo is an [AI×CYBER](https://aixcyber.com) product** — a public **Trust Index** of AI tools, agents and MCP servers with two explainable scores (Security + Trust), evidence, and `/methodology`.

Visual design: **unchanged** Instrument Sans / Serif / JetBrains Mono stack and tokens in `src/theme/tokens.ts`. Re-purpose, not redesign.

## Target architecture (this PR)

| Layer | Role |
|---|---|
| **Cloudflare Worker + Assets** (`worker/`) | Production edge: SSR indexable pages, Trust API, SPA for `/agents` |
| **Hexdiv Postgres** (`db/migrations`) | Source of truth for listings, scans, scores, submissions, review leads, migrated legacy agents/feed |
| **Hexdiv** ([docs](https://hexdiv.com/docs)) | Future code host; repo stays on GitHub until import. See `hexdiv.toml` |
| **Firebase Functions / Hosting / Firestore** | **Legacy** — left in place until cutover; agent API still served from Functions |

### Why Workers + Hexdiv Postgres

- Mohit already uses Cloudflare; Workers + Assets SSR the Trust Index without Firebase Hosting.
- Hexdiv hosts Postgres with TLS at `db.hexdiv.com:6432`, per-change DB copies for migrations ([Databases docs](https://hexdiv.com/docs/databases)).
- From Cloudflare we use **Hyperdrive → Hexdiv TLS URL** (preferred). Hexdiv’s **REST API** (`/rest/v1/<db>/<table>`, service key) is a documented alternative when you enable it on Plus+.
- Connection strings and keys are **environment / wrangler secrets only**.

### Cloudflare AI bots

`public/robots.txt` allows GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot, etc. **Turn OFF Cloudflare “Block AI bots” / AI Crawl Control** for the zone (or allow those bots). Zone blocks override `robots.txt`.

## Hexdiv import-friendly layout

- `hexdiv.toml` — `[test]`, `[database] migrate = "node db/migrate.mjs"`, checks
- `db/migrations/*.sql` — ordered SQL migrations
- No secrets in the tree (`.env*` gitignored)
- Import later via [Hexdiv import](https://hexdiv.com/docs/import) from this GitHub repo

## Database schema (summary)

- `listings` — directory rows + denormalised latest scores
- `trust_scans` / `trust_check_results` — full dual-score reports + per-check evidence + timestamps
- `listing_submissions` — audit of submit attempts
- `review_leads` — deeper AI×CYBER review requests (`emailed` always false in-app)
- `submit_rate_limits` — spam protection
- `agents`, `feed_events`, … — legacy social graph copied from Firestore (JSONB payloads)
- `firestore_export_audit` — row-count verification for the one-off migrator

## Local commands

```bash
npm install
npm --prefix functions install
npm --prefix worker install
npm test
npm run typecheck

# Against Hexdiv Postgres (secrets from env only)
export DATABASE_URL='postgresql://hx_…:…@db.hexdiv.com:6432/hx_…?sslmode=require'
npm run db:migrate
npm run seed:trust -- --limit 250
# optional live checks: --run-checks

# Copy Firestore → Postgres (does not delete Firestore)
npm run migrate:firestore -- --project aiskimo
```

## What Mohit must provide

1. **Hexdiv**
   - Project + linked database (`hexdiv db create …`)
   - `DATABASE_URL` from `hexdiv db url` (TLS, `sslmode=require`)
   - Optional: enable DB REST API + `hxk_svc_…` service key if not using Hyperdrive
2. **Cloudflare**
   - Account ID
   - API token: Workers Scripts Edit, Hyperdrive Edit (or write), Account read, zone route edit for `aiskimo.com`
   - Hyperdrive config targeting the Hexdiv URL **or** `DATABASE_URL` secret on the Worker
   - Confirm **AI bot blocking OFF** on the zone
3. **Firebase (legacy until cutover)**
   - Read access / ADC to run `migrate:firestore`
   - Keep Functions deployed for `/api/agents/*` until that surface moves
4. **Optional**
   - `GITHUB_TOKEN` for seed/check GitHub rate limits (never commit)

## Cutover steps (Mohit — not this PR)

1. Create Hexdiv project + Postgres; put `DATABASE_URL` in a password manager.
2. `npm run db:migrate` against that URL (or land this PR on Hexdiv so the queue runs migrate on the DB copy first).
3. `npm run migrate:firestore -- --project <firebase>` — confirm `firestore_export_audit` all ✓. **Do not delete Firestore.**
4. `npm run seed:trust -- --limit 400` (and optionally `--run-checks`).
5. `npm run build`
6. Configure Cloudflare Hyperdrive → Hexdiv URL; set Worker `PUBLIC_ORIGIN`; optional `FUNCTIONS_ORIGIN` for legacy agents API.
7. `cd worker && npx wrangler deploy`
8. Point `aiskimo.com` DNS at the Worker (Mohit’s DNS change).
9. Cloudflare dashboard: disable AI bot blocking for the zone.
10. Verify `/`, `/methodology`, `/l/<slug>`, `/sitemap.xml`, submit, review-lead.
11. Later: import this GitHub repo into Hexdiv; keep GitHub mirror if desired.
12. Only after Trust Index + agents are happy on Cloudflare/Hexdiv: stop writing to Firestore (data retained).

## Legacy Firebase

`functions/`, `firestore.rules`, and Firebase Hosting config remain for the agent API and local emulators. Trust Index production path is Worker + Postgres. Interim Firestore Trust collections can exist; migrator copies them.

## Licence

MIT
