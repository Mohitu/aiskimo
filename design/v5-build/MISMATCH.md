# v5 build mismatch report

Captured 2027-01-01T01:04:44.035Z from SSR fixtures (handoff tools/listings) at full-page 1440 and 390.

## Matched
- Header / footer structure and copy from handoff (logo + search + Submit / Connect; footer columns).
- Page bodies for how-scoring-works, connect, submit, 404 from handoff mains (links rewritten to live paths).
- Safety report keeps listing overview (hero + fact strip) above the report; `/l/<slug>` stays 301 → `/tools/<slug>/safety`.
- Status label rules and tool-type colours come from handoff CSS; Geist / Geist Mono self-hosted.
- Submit posts to existing `POST /api/trust/listings` with field errors + success panel.
- Search empty state for `?q=invoice robot`.
- Live AI stats drop-in component (`.st8`) + `GET /api/trust/visits` (sample label until days exist); stats shots use `page.emulateMedia({ reducedMotion: 'reduce' })` so digits/charts are final (not mid-roll).
- Homepage held (no Front Row / sponsor rows yet).

## Could not match / intentional differences
- Header search is a real `<form action="/search">` (design uses a non-submitting `<label>`).
- Footer / connect machine-file links use live site paths (`/search`, `https://aiskimo.com/…`) instead of `*-single-file.html` / workers.dev preview hosts.
- Use-case and search catalogues are live/fixture pools, not the exact handoff sample order/count copy (“1,064 tools”).
- Safety / use-case / search content is real listing data (scores, findings, similar tools), not Botpress-only design fixture text.
- Homepage Live AI stats is component-only (not mounted on `/`); sponsor positions still pending from Mohit.
- Cloudflare Analytics history seed not available in this preview — visits API returns empty days so the UI keeps the Sample data label; no remote KV writes (`AISKIMO_VISITS_KV_WRITE` off).
- Design Google Fonts import replaced with self-hosted OFL Geist files (required).
