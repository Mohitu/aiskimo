/**
 * IndexNow key for aiskimo.com. The key is public by design (served at /<key>.txt).
 * Automatic submissions are production-only unless INDEXNOW_ENABLED=1.
 */

import { scaleSitemapEntries } from './scalePages';
import { gaugeDayPath, isGaugeArchiveIndexable, type ThreatGaugeSnapshot } from './threatGauge';
import type { CacheKv } from './cacheKv';
import type { Listing } from './types';

export const INDEXNOW_KEY = 'd383958e13dbd51fab752a91598785c7';
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
/** IndexNow allows up to 10k URLs per request; process the full queue in batches. */
export const INDEXNOW_BATCH_LIMIT = 10_000;
export const INDEXNOW_STATE_KEY = 'indexnow:v1:sent';
export const INDEXNOW_MAX_RETRIES = 2;
/** Base delay (ms) for IndexNow batch retry backoff. */
export const INDEXNOW_RETRY_BASE_MS = 250;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type IndexNowSentEntry = {
  /** Content fingerprint; empty string means URL presence only. */
  hash: string;
  sentAt: string;
};

export type IndexNowState = {
  updatedAt: string;
  urls: Record<string, IndexNowSentEntry>;
};

export function indexNowKey(envKey?: string): string {
  const fromEnv = envKey?.trim();
  if (fromEnv && /^[0-9a-f]{32}$/i.test(fromEnv)) return fromEnv.toLowerCase();
  return INDEXNOW_KEY;
}

export function indexNowKeyPath(key: string = INDEXNOW_KEY): string {
  return `/${key}.txt`;
}

export function isIndexNowKeyPath(pathname: string, key: string = INDEXNOW_KEY): boolean {
  return pathname.toLowerCase() === indexNowKeyPath(key).toLowerCase();
}

/**
 * Automatic IndexNow stays off outside production.
 * Enable with INDEXNOW_ENABLED=1; force off with INDEXNOW_ENABLED=0.
 */
export function isIndexNowEnabled(opts: {
  origin?: string;
  envFlag?: string | null;
}): boolean {
  const flag = (opts.envFlag ?? '').trim().toLowerCase();
  if (flag === '0' || flag === 'false' || flag === 'off') return false;
  if (flag === '1' || flag === 'true' || flag === 'on') return true;
  try {
    const host = new URL(opts.origin || 'https://aiskimo.com').hostname.replace(/^www\./, '');
    return host === 'aiskimo.com';
  } catch {
    return false;
  }
}

export function indexNowPayload(opts: {
  host?: string;
  key?: string;
  urls: string[];
}): { host: string; key: string; keyLocation: string; urlList: string[] } {
  const host = (opts.host || 'aiskimo.com').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const key = opts.key || INDEXNOW_KEY;
  return {
    host,
    key,
    keyLocation: `https://${host}${indexNowKeyPath(key)}`,
    urlList: opts.urls,
  };
}

export type IndexNowUrl = { loc: string; hash?: string };

/** Absolute indexable scale + gauge URLs for IndexNow (no truncation). */
export function scaleUrlsForIndexNow(
  origin: string,
  listings: Listing[],
  categories: string[],
  opts: {
    gaugeDays?: string[];
    gaugeSnapshots?: ThreatGaugeSnapshot[];
    limit?: number;
  } = {},
): string[] {
  const base = origin.replace(/\/$/, '');
  const urls = scaleSitemapEntries(base, listings, categories).map((e) => e.loc);
  if (opts.gaugeSnapshots?.length) {
    for (const snap of opts.gaugeSnapshots) {
      if (!isGaugeArchiveIndexable(snap)) continue;
      urls.push(`${base}${gaugeDayPath(snap.dayKey)}`);
    }
  } else {
    for (const day of opts.gaugeDays ?? []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      urls.push(`${base}${gaugeDayPath(day)}`);
    }
  }
  urls.push(`${base}/threat-gauge`);
  // /gauge stays out of IndexNow while it has no indexable archive days (page is noindex).
  const hasIndexableGaugeDay =
    (opts.gaugeSnapshots?.some((snap) => isGaugeArchiveIndexable(snap)) ?? false) ||
    (opts.gaugeDays?.some((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)) ?? false);
  if (hasIndexableGaugeDay) urls.push(`${base}/gauge`);
  const unique = [...new Set(urls)];
  if (opts.limit != null && opts.limit >= 0) return unique.slice(0, opts.limit);
  return unique;
}

export async function loadIndexNowState(kv: CacheKv | undefined): Promise<IndexNowState> {
  if (!kv) return { updatedAt: '', urls: {} };
  const raw = await kv.get(INDEXNOW_STATE_KEY);
  if (!raw) return { updatedAt: '', urls: {} };
  try {
    const parsed = JSON.parse(raw) as IndexNowState;
    if (!parsed || typeof parsed.urls !== 'object' || !parsed.urls) {
      return { updatedAt: '', urls: {} };
    }
    return { updatedAt: parsed.updatedAt || '', urls: parsed.urls };
  } catch {
    return { updatedAt: '', urls: {} };
  }
}

export async function saveIndexNowState(kv: CacheKv, state: IndexNowState): Promise<void> {
  await kv.put(INDEXNOW_STATE_KEY, JSON.stringify(state), {
    metadata: { updatedAt: state.updatedAt },
  });
}

/**
 * Diff desired URLs against persisted state.
 * Returns URLs to submit once (new, changed, or removed) and the next state
 * assuming every submit succeeds.
 */
export function indexNowDiff(
  desired: IndexNowUrl[],
  state: IndexNowState,
  opts: { removeMissing?: boolean } = {},
): {
  toSubmit: string[];
  removed: string[];
  nextOnSuccess: Record<string, IndexNowSentEntry>;
} {
  const desiredMap = new Map<string, string>();
  for (const row of desired) {
    if (!row.loc.startsWith('https://')) continue;
    desiredMap.set(row.loc, row.hash ?? '');
  }

  const now = new Date().toISOString();
  const toSubmit: string[] = [];
  const nextOnSuccess: Record<string, IndexNowSentEntry> = {};

  for (const [loc, hash] of desiredMap) {
    const prev = state.urls[loc];
    if (!prev || prev.hash !== hash) {
      toSubmit.push(loc);
      nextOnSuccess[loc] = { hash, sentAt: now };
    } else {
      nextOnSuccess[loc] = prev;
    }
  }

  const removed: string[] = [];
  if (opts.removeMissing !== false) {
    for (const loc of Object.keys(state.urls)) {
      if (desiredMap.has(loc)) continue;
      removed.push(loc);
      toSubmit.push(loc);
    }
  } else {
    for (const [loc, entry] of Object.entries(state.urls)) {
      if (!nextOnSuccess[loc]) nextOnSuccess[loc] = entry;
    }
  }

  return { toSubmit: [...new Set(toSubmit)], removed, nextOnSuccess };
}

function chunkUrls(urls: string[], size: number): string[][] {
  if (urls.length === 0) return [];
  const out: string[][] = [];
  for (let i = 0; i < urls.length; i += size) out.push(urls.slice(i, i + size));
  return out;
}

/** POST one IndexNow batch (max INDEXNOW_BATCH_LIMIT). */
export async function submitIndexNowUrls(opts: {
  urls: string[];
  host?: string;
  key?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; submitted: number }> {
  const urls = [...new Set(opts.urls)]
    .filter((u) => u.startsWith('https://'))
    .slice(0, INDEXNOW_BATCH_LIMIT);
  if (!urls.length) return { ok: true, status: 0, submitted: 0 };
  const body = indexNowPayload({
    host: opts.host,
    key: opts.key,
    urls,
  });
  try {
    const fetchImpl = opts.fetchImpl ?? fetch;
    const res = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
    });
    return { ok: res.ok || res.status === 202, status: res.status, submitted: urls.length };
  } catch {
    return { ok: false, status: 0, submitted: urls.length };
  }
}

export type IndexNowSyncResult = {
  enabled: boolean;
  skipped?: string;
  submitted: number;
  batches: number;
  failed: number;
  removed: number;
  ok: boolean;
};

/**
 * Persist-aware IndexNow sync: send only new/changed/removed URLs, batch the
 * whole queue, retry failed batches, and persist only successful sends.
 */
export async function syncIndexNowQueue(opts: {
  kv?: CacheKv;
  desired: IndexNowUrl[];
  origin?: string;
  host?: string;
  key?: string;
  envFlag?: string | null;
  fetchImpl?: typeof fetch;
  batchSize?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  /** When false, desired is a partial update and missing URLs are not treated as removals. */
  removeMissing?: boolean;
}): Promise<IndexNowSyncResult> {
  if (!isIndexNowEnabled({ origin: opts.origin, envFlag: opts.envFlag })) {
    return {
      enabled: false,
      skipped: 'disabled',
      submitted: 0,
      batches: 0,
      failed: 0,
      removed: 0,
      ok: true,
    };
  }

  const state = await loadIndexNowState(opts.kv);
  const { toSubmit, removed, nextOnSuccess } = indexNowDiff(opts.desired, state, {
    removeMissing: opts.removeMissing,
  });
  if (!toSubmit.length) {
    return { enabled: true, submitted: 0, batches: 0, failed: 0, removed: 0, ok: true };
  }

  const batchSize = opts.batchSize ?? INDEXNOW_BATCH_LIMIT;
  const maxRetries = opts.maxRetries ?? INDEXNOW_MAX_RETRIES;
  const batches = chunkUrls(toSubmit, batchSize);
  const succeeded = new Set<string>();
  let failed = 0;
  let submitted = 0;

  for (const batch of batches) {
    let ok = false;
    let lastStatus = 0;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const result = await submitIndexNowUrls({
        urls: batch,
        host: opts.host,
        key: opts.key,
        fetchImpl: opts.fetchImpl,
      });
      lastStatus = result.status;
      if (result.ok) {
        ok = true;
        submitted += result.submitted;
        for (const u of batch) succeeded.add(u);
        break;
      }
      if (attempt < maxRetries) {
        const delay =
          (opts.retryBaseMs ?? INDEXNOW_RETRY_BASE_MS) * 2 ** attempt +
          Math.floor(Math.random() * 50);
        await sleepMs(delay);
      }
    }
    if (!ok) {
      failed += 1;
      console.warn(
        JSON.stringify({
          kind: 'indexnow_batch_failed',
          status: lastStatus,
          size: batch.length,
        }),
      );
    }
  }

  // Persist only successful sends. Failed new/changed URLs stay unsent so they retry.
  const persisted: Record<string, IndexNowSentEntry> = { ...state.urls };
  for (const loc of removed) {
    if (succeeded.has(loc)) delete persisted[loc];
  }
  for (const [loc, entry] of Object.entries(nextOnSuccess)) {
    if (succeeded.has(loc)) {
      persisted[loc] = entry;
      continue;
    }
    // Unchanged desired URLs were not in toSubmit — keep prior or copy through.
    if (!toSubmit.includes(loc)) {
      persisted[loc] = entry;
    }
  }

  if (opts.kv) {
    await saveIndexNowState(opts.kv, {
      updatedAt: new Date().toISOString(),
      urls: persisted,
    });
  }

  return {
    enabled: true,
    submitted,
    batches: batches.length,
    failed,
    removed: removed.filter((u) => succeeded.has(u)).length,
    ok: failed === 0,
  };
}
