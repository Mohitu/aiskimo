# v6 build mismatch report

Captured 2027-01-01T01:26:59.676Z from SSR fixtures (v6 handoff tools/listings) at full-page 1440 and 390 with `page.emulateMedia({ reducedMotion: 'reduce' })`.

## Matched
- Homepage page order: Live AI stats → hero → paid spots → Featured (1–23 desktop, 1–8 mobile) → More from the directory → deeper review → footer.
- Dual-line AI stats chart (AI solid white, human dashed #8FF3E4) + daily averages; empty AI stats sponsor line → /advertise.
- Paid spots empty by default (“Your tool here”); sample-filled homepage only via preview flag `?sponsors=sample` / capture `home-sample-sponsors`.
- Category sponsor on use-case; search sponsor above results (“Sponsor search in …, US$3 a week”); Deep review modal line “Maker? Get the US$10 package” → safety `#contact`.
- Temporary /advertise (submit layout + slot prices + sponsorship review-leads form).

## Could not match / intentional differences
- **/advertise** and **/pricing** are not designed yet. /advertise is a temporary page using the submit layout; **/pricing is omitted** (no link).
- Invented handoff sponsors are never on the default homepage (empty slots only). Sample-filled shots are preview-only.
- No tool has a deep review yet, so every pop-up shows the Maker package line (not “Unlock for 1 credit”).
- CF Analytics / human visit history not seeded here → Sample data label on Live AI stats; no remote KV writes (`AISKIMO_VISITS_KV_WRITE` off). There is no Cloudflare zone-history seed path in the repo; with writes enabled, counts appear after one `flushVisitsIfNeeded`.
- Self-hosted Geist instead of Google Fonts.
- Use-case/search catalogues are fixture pools, not live production order/counts.
- Homepage featured order follows Trust Score of the capture fixtures, so the sample ranks in the handoff (Botpress at #1) are not frozen.
- Tile chips stay crawlable links. The handoff tiles use non-link chip spans.
