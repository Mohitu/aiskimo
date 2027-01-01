# Preview procedure: low-write compare / is-safe KV fill

Preview only. Do not merge, deploy, or write remote KV from this procedure unless Mohit explicitly asks.

## Why

`40aa41d` wrote one KV key per compare pair and per listing (~800 + 271 + index + text ≈ 1,076 puts). That exceeds the Workers KV Free-plan cap of **1,000 writes/day**. Shards also had no TTL, so score changes, removals, and newly disallowed pairs could stay live.

## What changed

- Compare payloads are **hash-bucketed**: `compare:v2:index` + 32 listing buckets + 32 pair buckets (~65 keys).
- Index carries a **catalogue generation** (slugs, scores, checked/updated times).
- Each bucket stores the same generation. A mismatch, missing key, or expired index is **stale** → DB fallback.
- Removed slugs and disallowed pairs are decided from the index, not leftover bucket bodies.
- KV `expirationTtl` is 48 hours. Unchanged bodies are skipped. TTL is refreshed when the index is older than 24 hours.
- Edge HTML for compare / is-safe is keyed by generation, with `s-maxage=120` and short SWR.
- `writeRequestSpeedCachesOnly` hash-skips unchanged text/hub keys and **reads** `seo:v1:meta` (does not write it).

## Local / CI check (no remote KV)

```bash
npx vitest run src/domain/listings/comparePairsCache.test.ts src/domain/listings/seoCacheRebuild.test.ts
```

## Preview fill (only if asked)

1. Confirm Free-plan remaining writes: read `seo:v1:meta.writesToday` (do not put).
2. Run `writeRequestSpeedCachesOnly` against preview KV only if remaining writes cover the fill.
3. First fill at current catalogue size is **69 puts** (65 compare buckets/index + home + llms + llms-full + scale hubs), not ~1,076.
4. A second fill with no catalogue change is **0 puts**.
5. After a one-listing score change, measured rewrite is **4 puts** (index + touched buckets).
6. Warm compare / is-safe should stay under 300ms; inspect `Server-Timing` (`cache`, `kv`, `db`, `render`).

## Write budget (measured on in-memory KV, 271 listings / 160 pairs)

| Event | KV puts |
| --- | --- |
| Old first fill (`40aa41d`) | ~1,076 (over cap) |
| New first fill (`writeRequestSpeedCachesOnly`) | 69 |
| Steady state, no changes | 0 |
| One listing score change | 4 |
| Full SEO rebuild first run (includes buckets) | 80 |
| Full SEO rebuild, no change | 0 |
| Daily TTL refresh (index older than 24h) | up to 65 compare keys |

Free-plan daily cap remains 1,000. No paid KV upgrade.

Free-plan daily cap remains 1,000. No paid KV upgrade.
