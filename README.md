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

1. **Hexdiv** (project name **`aiskimo`**)
   - Import this repo into Hexdiv project `aiskimo`
   - Linked database: `hexdiv db create aiskimo --name main` then `hexdiv db url main`
   - URL shape: `postgresql://hx_…:…@db.hexdiv.com:6432/hx_…?sslmode=require` (TLS required)
   - `hexdiv.toml` `[database] migrate = "node db/migrate.mjs"` applies `db/migrations/*.sql` on each change copy
   - Optional: enable DB REST API + `hxk_svc_…` service key if not using Hyperdrive
2. **Cloudflare**
   - Account ID
   - API token: Workers Scripts Edit, Hyperdrive Edit (or write), Account read, Analytics Engine, zone route edit for `aiskimo.com`
   - Hyperdrive config targeting the Hexdiv TLS URL; put its id in `worker/wrangler.toml` `[[hyperdrive]]` (Worker prefers `env.HYPERDRIVE` over `DATABASE_URL`)
   - Analytics Engine binding `AISKIMO_AE` / dataset `aiskimo_requests` is enabled in wrangler (writes no-op if binding absent). Free-plan budget ≈ **100k writes/day**; the Worker **randomly** samples ~10% of successful HTML/SEO hits per request and always records API/MCP + error statuses (sample rate stored on each point)
   - Hyperdrive `id` in `worker/wrangler.toml` is `PLACEHOLDER_HEXDIV_HYPERDRIVE_ID` (`00000000-0000-4000-8000-ffffffffffff`) until you paste the real config UUID at deploy
   - Remote MCP: `POST https://aiskimo.com/api/mcp` (Streamable HTTP); registry `server.json` name `com.aiskimo/aiskimo`; HTTP domain verification at `/.well-known/mcp-registry-auth` (private key stays in `secrets/`, not committed)
   - Footer “Listed on” strip is config-driven (`src/config/listedOn.ts`); Glama stays disabled until the connector exists; Fazier uses `https://fazier.com/` until a listing URL exists
   - Confirm **AI bot blocking OFF** on the zone
3. **Firebase (legacy until cutover)**
   - Read access / ADC to run `migrate:firestore`
   - Keep Functions deployed for `/api/agents/*` until that surface moves
4. **Optional**
   - `GITHUB_TOKEN` for seed/check GitHub rate limits (never commit)

## Cutover steps (Mohit — not this PR)

1. Create Hexdiv project **`aiskimo`** + Postgres (`hexdiv db create aiskimo --name main`); store `DATABASE_URL` from `hexdiv db url`.
2. Land this PR on Hexdiv so the queue runs `node db/migrate.mjs` on the DB copy first (or `npm run db:migrate` against that URL).
3. `npm run migrate:firestore -- --project <firebase>` — confirm `firestore_export_audit` all ✓. **Do not delete Firestore.**
4. `npm run seed:trust -- --limit 400` (and optionally `--run-checks`).
5. `npm run build`
6. Create Cloudflare Hyperdrive → Hexdiv `db.hexdiv.com:6432` TLS URL; set `[[hyperdrive]].id` in `worker/wrangler.toml`; set Worker `PUBLIC_ORIGIN`; optional `FUNCTIONS_ORIGIN` for legacy agents API.
7. `cd worker && npx wrangler deploy` (Analytics Engine dataset `aiskimo_requests` is created on first write)
8. Point `aiskimo.com` DNS at the Worker (Mohit’s DNS change).
9. Cloudflare dashboard: disable AI bot blocking for the zone.
10. Verify `/`, `/methodology`, `/l/<slug>`, `/sitemap.xml`, submit, review-lead.
11. Keep GitHub mirror if desired after Hexdiv import.
12. Only after Trust Index + agents are happy on Cloudflare/Hexdiv: stop writing to Firestore (data retained).

## Legacy Firebase

`functions/`, `firestore.rules`, and Firebase Hosting config remain for the agent API and local emulators. Trust Index production path is Worker + Postgres. Interim Firestore Trust collections can exist; migrator copies them.

## Licence

MIT
