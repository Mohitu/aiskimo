/**
 * Pre-rendered home + llms.txt bodies in Workers KV (AISKIMO_CACHE).
 * Built on the SEO cron so request handlers avoid loading the full catalogue.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import { ssrDesignCacheToken } from './mosaicCache';
import { renderHome } from '@/ssr/pages';
import {
  LLMS_FULL_PAGE_SIZE,
  isLlmsFullPageInRange,
  renderLlmsFullTxt,
  renderLlmsTxt,
} from './llmsTxt';
import { isListingIndexable } from './seoIndexability';
import { sortByTrustScore } from './mosaic';

/** Design + optional deploy id so a new upload never reads a previous KV HTML body. */
export function textKvPrefix(deployId?: string | null): string {
  return `text:${ssrDesignCacheToken(deployId)}:`;
}

export function homeKvHtmlKey(deployId?: string | null): string {
  return `${textKvPrefix(deployId)}home:html`;
}

export function llmsKvTxtKey(deployId?: string | null): string {
  return `${textKvPrefix(deployId)}llms.txt`;
}

export function llmsFullKvPrefix(deployId?: string | null): string {
  return `${textKvPrefix(deployId)}llms-full:`;
}

/** Design-only default (no deploy id). Prefer the *Key helpers when a deploy id is known. */
export const TEXT_KV_PREFIX = textKvPrefix();
export const HOME_KV_HTML = homeKvHtmlKey();
export const LLMS_KV_TXT = llmsKvTxtKey();
export const LLMS_FULL_KV_PREFIX = llmsFullKvPrefix();

export function llmsFullKvKey(page: number, deployId?: string | null): string {
  return `${llmsFullKvPrefix(deployId)}${page}`;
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
  deployId?: string | null,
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

  const homeKey = homeKvHtmlKey(deployId);
  const llmsKey = llmsKvTxtKey(deployId);
  const homeResult = await putBody(kv, gate, homeKey, homeHtml, {
    builtAt,
    kind: 'home',
    n: String(published.length),
  });
  keys.push(homeKey);
  if (homeResult === 'put') puts += 1;
  else skipped += 1;
  remember(homeKey, homeHtml);

  const llmsResult = await putBody(kv, gate, llmsKey, llms, {
    builtAt,
    kind: 'llms',
  });
  keys.push(llmsKey);
  if (llmsResult === 'put') puts += 1;
  else skipped += 1;
  remember(llmsKey, llms);

  for (let page = 1; page <= fullPages; page++) {
    if (!isLlmsFullPageInRange(indexableCount, page)) continue;
    const body = renderLlmsFullTxt(origin, published, { page });
    const key = llmsFullKvKey(page, deployId);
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

export async function loadHomeHtml(
  kv: CacheKv | undefined,
  deployId?: string | null,
): Promise<string | null> {
  if (!kv) return null;
  return readCached(kv, homeKvHtmlKey(deployId));
}

export async function loadLlmsTxt(
  kv: CacheKv | undefined,
  deployId?: string | null,
): Promise<string | null> {
  if (!kv) return null;
  return readCached(kv, llmsKvTxtKey(deployId));
}

export async function loadLlmsFullTxt(
  kv: CacheKv | undefined,
  page: number,
  deployId?: string | null,
): Promise<string | null> {
  if (!kv) return null;
  if (!Number.isInteger(page) || page < 1) return null;
  return readCached(kv, llmsFullKvKey(page, deployId));
}
