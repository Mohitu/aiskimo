/**
 * Hash-gated KV writes for Free-plan Workers KV (1,000 writes/day).
 * Read one manifest of content hashes, put only changed keys, update
 * manifest/meta only when something actually changed.
 *
 * Docs: https://developers.cloudflare.com/kv/platform/pricing/
 */

import type { CacheKv, CacheKvMetadata } from './cacheKv';

/** Cloudflare Workers KV Free plan daily write cap (UTC reset). */
export const KV_FREE_WRITES_PER_DAY = 1_000;

/** Warn in logs / meta once daily writes exceed this soft budget. */
export const SEO_CACHE_WRITE_WARN = 800;

/**
 * Hard ceiling for puts in one full rebuild at current catalogue size.
 * Compare shards are hash-bucketed (~65 keys) so a first rebuild still fits
 * well under the Free-plan 1,000 writes/day cap.
 */
export const SEO_CACHE_MAX_WRITES_PER_REBUILD = 120;

/** Post-rescan debounce window. */
export const SEO_REBUILD_DEBOUNCE_MS = 15 * 60 * 1000;

export const SEO_MANIFEST_KEY = 'seo:v1:manifest';
export const SEO_META_KEY = 'seo:v1:meta';

export type SeoCacheMeta = {
  day: string;
  writesToday: number;
  lastRebuildAt?: string;
  builtAt?: string;
  childPaths?: string[];
  etag?: string;
  published?: number;
  warnWrites?: boolean;
};

export type SeoManifest = {
  hashes: Record<string, string>;
};

export function utcDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/** FNV-1a over the full body (stable, cheap, no crypto dependency). */
export function contentHash(body: string): string {
  let h = 2166136261;
  for (let i = 0; i < body.length; i++) {
    h ^= body.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Mix length so short collisions are rarer.
  h ^= body.length;
  return (h >>> 0).toString(16).padStart(8, '0');
}

export type KvWriteGate = {
  putIfChanged(
    key: string,
    value: string,
    metadata?: CacheKvMetadata,
    opts?: { expirationTtl?: number },
  ): Promise<boolean>;
  readonly putCount: number;
  readonly skippedCount: number;
  readonly pendingHashes: Record<string, string>;
};

export type OpenedWriteGate = {
  gate: KvWriteGate;
  meta: SeoCacheMeta;
  /** True when lastRebuildAt is within the debounce window. */
  shouldDebounce: (debounceMs?: number) => boolean;
  /**
   * Persist manifest + meta only when content puts happened.
   * No-change rebuild → 0 puts (manifest and meta untouched).
   */
  finalize: (extra?: Partial<SeoCacheMeta>) => Promise<{
    wroteManifest: boolean;
    wroteMeta: boolean;
    puts: number;
    skipped: number;
    writesToday: number;
    warned: boolean;
  }>;
};

export async function openKvWriteGate(kv: CacheKv, now = new Date()): Promise<OpenedWriteGate> {
  const day = utcDay(now);
  const [manifestRaw, metaRaw] = await Promise.all([
    kv.get(SEO_MANIFEST_KEY),
    kv.get(SEO_META_KEY),
  ]);

  let hashes: Record<string, string> = {};
  if (manifestRaw) {
    try {
      const parsed = JSON.parse(manifestRaw) as SeoManifest;
      if (parsed?.hashes && typeof parsed.hashes === 'object') hashes = { ...parsed.hashes };
    } catch {
      hashes = {};
    }
  }

  let meta: SeoCacheMeta = { day, writesToday: 0 };
  if (metaRaw) {
    try {
      const parsed = JSON.parse(metaRaw) as SeoCacheMeta;
      if (parsed && typeof parsed === 'object') {
        meta = {
          ...parsed,
          day: parsed.day === day ? parsed.day : day,
          writesToday: parsed.day === day ? Number(parsed.writesToday) || 0 : 0,
        };
      }
    } catch {
      meta = { day, writesToday: 0 };
    }
  } else {
    meta = { day, writesToday: 0 };
  }

  const pendingHashes = { ...hashes };
  let putCount = 0;
  let skippedCount = 0;
  let dirty = false;

  const gate: KvWriteGate = {
    get putCount() {
      return putCount;
    },
    get skippedCount() {
      return skippedCount;
    },
    get pendingHashes() {
      return pendingHashes;
    },
    async putIfChanged(key, value, metadata, opts) {
      const hash = contentHash(value);
      if (pendingHashes[key] === hash) {
        skippedCount += 1;
        return false;
      }
      await kv.put(key, value, {
        ...(metadata ? { metadata } : {}),
        ...(opts?.expirationTtl ? { expirationTtl: opts.expirationTtl } : {}),
      });
      pendingHashes[key] = hash;
      putCount += 1;
      dirty = true;
      return true;
    },
  };

  return {
    gate,
    meta,
    shouldDebounce(debounceMs = SEO_REBUILD_DEBOUNCE_MS) {
      if (!meta.lastRebuildAt) return false;
      const t = Date.parse(meta.lastRebuildAt);
      if (!Number.isFinite(t)) return false;
      return now.getTime() - t < debounceMs;
    },
    async finalize(extra = {}) {
      if (!dirty) {
        return {
          wroteManifest: false,
          wroteMeta: false,
          puts: 0,
          skipped: skippedCount,
          writesToday: meta.writesToday,
          warned: meta.writesToday >= SEO_CACHE_WRITE_WARN,
        };
      }

      const builtAt = extra.builtAt ?? now.toISOString();
      const writesToday = meta.writesToday + putCount + 1; // +1 for manifest
      // Meta write is separate; count it too when we persist.
      const writesWithMeta = writesToday + 1;
      const warned = writesWithMeta >= SEO_CACHE_WRITE_WARN;

      const manifestBody = JSON.stringify({ hashes: pendingHashes } satisfies SeoManifest);
      await kv.put(SEO_MANIFEST_KEY, manifestBody, {
        metadata: { lastModified: builtAt },
      });

      const nextMeta: SeoCacheMeta = {
        ...meta,
        ...extra,
        day,
        writesToday: writesWithMeta,
        lastRebuildAt: builtAt,
        builtAt,
        warnWrites: warned || undefined,
      };
      await kv.put(SEO_META_KEY, JSON.stringify(nextMeta), {
        metadata: { lastModified: builtAt },
      });
      meta = nextMeta;

      return {
        wroteManifest: true,
        wroteMeta: true,
        puts: putCount + 2, // content puts already done; + manifest + meta
        skipped: skippedCount,
        writesToday: writesWithMeta,
        warned,
      };
    },
  };
}
