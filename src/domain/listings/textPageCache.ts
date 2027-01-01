/**
 * Pre-rendered home + llms.txt bodies in Workers KV (AISKIMO_CACHE).
 * Built on the SEO cron so request handlers avoid loading the full catalogue.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import { SSR_DESIGN_CACHE_VERSION } from './mosaicCache';
import { renderHome } from '@/ssr/pages';
import {
  LLMS_FULL_PAGE_SIZE,
  isLlmsFullPageInRange,
  renderLlmsFullTxt,
  renderLlmsTxt,
} from './llmsTxt';
import { isListingIndexable } from './seoIndexability';
import { sortByTrustScore } from './mosaic';

/** Includes design version so a new homepage never reads a previous deploy's KV HTML. */
export const TEXT_KV_PREFIX = `text:${SSR_DESIGN_CACHE_VERSION}:`;
export const HOME_KV_HTML = `${TEXT_KV_PREFIX}home:html`;
export const LLMS_KV_TXT = `${TEXT_KV_PREFIX}llms.txt`;
export const LLMS_FULL_KV_PREFIX = `${TEXT_KV_PREFIX}llms-full:`;

export function llmsFullKvKey(page: number): string {
  return `${LLMS_FULL_KV_PREFIX}${page}`;
}

const ISOLATE_TTL_MS = 5 * 60 * 1000;
type MemoEntry = { at: number; value: string };
const memo = new Map<string, MemoEntry>();

/** Test helper. */
export function clearTextPageMemo(): void {
  memo.clear();
}

function remember(key: string, value: string): string {
  memo.set(key, { at: Date.now(), value });
  return value;
}

async function readCached(kv: CacheKv, key: string): Promise<string | null> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ISOLATE_TTL_MS) return hit.value;
  const raw = await kv.get(key);
  if (raw == null) {
    memo.delete(key);
    return null;
  }
  return remember(key, raw);
}

async function putBody(
  kv: CacheKv,
  gate: KvWriteGate | undefined,
  key: string,
  body: string,
  meta: Record<string, string>,
): Promise<'put' | 'skip'> {
  if (gate) {
    const changed = await gate.putIfChanged(key, body, meta);
    return changed ? 'put' : 'skip';
  }
  const existing = await kv.get(key);
  if (existing === body) return 'skip';
  await kv.put(key, body, { metadata: meta });
  return 'put';
}

export type TextPageCacheBuildResult = {
  keys: string[];
  puts: number;
  skipped: number;
  llmsFullPages: number;
};

/**
 * Cron-only: store home HTML + llms.txt (+ llms-full pages) for PUBLIC_ORIGIN.
 */
export async function buildAndStoreTextPages(
  kv: CacheKv,
  origin: string,
  listings: Listing[],
  gate?: KvWriteGate,
): Promise<TextPageCacheBuildResult> {
  const published = listings.filter((l) => l.status === 'published');
  const homeListings = sortByTrustScore(published).slice(0, 120);
  const homeHtml = renderHome(origin, homeListings, {
    totalPublished: published.length,
  });
  const llms = renderLlmsTxt(origin, published);
  const indexableCount = published.filter(isListingIndexable).length;
  const fullPages = Math.max(1, Math.ceil(indexableCount / LLMS_FULL_PAGE_SIZE));

  const builtAt = new Date().toISOString();
  const keys: string[] = [];
  let puts = 0;
  let skipped = 0;

  const homeResult = await putBody(kv, gate, HOME_KV_HTML, homeHtml, {
    builtAt,
    kind: 'home',
    n: String(published.length),
  });
  keys.push(HOME_KV_HTML);
  if (homeResult === 'put') puts += 1;
  else skipped += 1;
  remember(HOME_KV_HTML, homeHtml);

  const llmsResult = await putBody(kv, gate, LLMS_KV_TXT, llms, {
    builtAt,
    kind: 'llms',
  });
  keys.push(LLMS_KV_TXT);
  if (llmsResult === 'put') puts += 1;
  else skipped += 1;
  remember(LLMS_KV_TXT, llms);

  for (let page = 1; page <= fullPages; page++) {
    if (!isLlmsFullPageInRange(indexableCount, page)) continue;
    const body = renderLlmsFullTxt(origin, published, { page });
    const key = llmsFullKvKey(page);
    const result = await putBody(kv, gate, key, body, {
      builtAt,
      kind: 'llms-full',
      page: String(page),
    });
    keys.push(key);
    if (result === 'put') puts += 1;
    else skipped += 1;
    remember(key, body);
  }

  return { keys, puts, skipped, llmsFullPages: fullPages };
}

export async function loadHomeHtml(kv: CacheKv | undefined): Promise<string | null> {
  if (!kv) return null;
  return readCached(kv, HOME_KV_HTML);
}

export async function loadLlmsTxt(kv: CacheKv | undefined): Promise<string | null> {
  if (!kv) return null;
  return readCached(kv, LLMS_KV_TXT);
}

export async function loadLlmsFullTxt(
  kv: CacheKv | undefined,
  page: number,
): Promise<string | null> {
  if (!kv) return null;
  if (!Number.isInteger(page) || page < 1) return null;
  return readCached(kv, llmsFullKvKey(page));
}
