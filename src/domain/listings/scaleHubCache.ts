/**
 * Pre-rendered scale hub HTML (category permissions + permission tags) in KV.
 * Built on SEO cron so /category/<cat>/permissions avoids a full-catalogue load.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import { LISTING_CATEGORIES } from './types';
import {
  PERMISSION_TAGS,
  categoryPermissionsPath,
  isCategoryPermissionsIndexable,
  isPermissionTagIndexable,
  permissionTagPath,
} from './scalePages';
import { renderCategoryPermissionsPage, renderPermissionTagPage } from '@/ssr/pages';
import { DIRECTORY_PAGE_SIZE } from './pagination';
import { ssrDesignCacheToken } from './mosaicCache';

export function scaleHubKvPrefix(deployId?: string | null): string {
  return `text:${ssrDesignCacheToken(deployId)}:`;
}

export function scaleHubKvHtmlKey(deployId?: string | null): string {
  return `${scaleHubKvPrefix(deployId)}scale-hubs:html`;
}

/** Design-only default (no deploy id). Prefer {@link scaleHubKvHtmlKey} when a deploy id is known. */
export const SCALE_HUB_KV_PREFIX = scaleHubKvPrefix();
export const SCALE_HUB_KV_HTML = scaleHubKvHtmlKey();

const ISOLATE_TTL_MS = 5 * 60 * 1000;
type Memo = { at: number; key: string; map: Record<string, string> };
let memo: Memo | null = null;

/** Test helper. */
export function clearScaleHubMemo(): void {
  memo = null;
}

export type ScaleHubBuildResult = {
  keys: string[];
  puts: number;
  skipped: number;
  paths: number;
};

export function buildScaleHubHtmlMap(
  origin: string,
  listings: Listing[],
): Record<string, string> {
  const published = listings.filter((l) => l.status === 'published');
  const map: Record<string, string> = {};

  for (const category of LISTING_CATEGORIES) {
    if (!isCategoryPermissionsIndexable(category, published)) continue;
    const path = categoryPermissionsPath(category, 1);
    map[path] = renderCategoryPermissionsPage(origin, category, published, {
      page: 1,
      pageSize: DIRECTORY_PAGE_SIZE,
    });
  }

  for (const tag of PERMISSION_TAGS) {
    if (!isPermissionTagIndexable(tag, published)) continue;
    const path = permissionTagPath(tag, 1);
    map[path] = renderPermissionTagPage(origin, tag, published, {
      page: 1,
      pageSize: DIRECTORY_PAGE_SIZE,
    });
  }

  return map;
}

export async function buildAndStoreScaleHubs(
  kv: CacheKv,
  origin: string,
  listings: Listing[],
  gate?: KvWriteGate,
  deployId?: string | null,
): Promise<ScaleHubBuildResult> {
  const map = buildScaleHubHtmlMap(origin, listings);
  const body = JSON.stringify(map);
  const builtAt = new Date().toISOString();
  const key = scaleHubKvHtmlKey(deployId);
  let puts = 0;
  let skipped = 0;
  if (gate) {
    const changed = await gate.putIfChanged(key, body, {
      builtAt,
      n: String(Object.keys(map).length),
      kind: 'scale-hubs',
    });
    if (changed) puts = 1;
    else skipped = 1;
  } else {
    const existing = await kv.get(key);
    if (existing === body) {
      skipped = 1;
    } else {
      await kv.put(key, body, {
        metadata: { builtAt, n: String(Object.keys(map).length), kind: 'scale-hubs' },
      });
      puts = 1;
    }
  }
  memo = { at: Date.now(), key, map };
  return { keys: [key], puts, skipped, paths: Object.keys(map).length };
}

async function readMap(kv: CacheKv, key: string): Promise<Record<string, string> | null> {
  const now = Date.now();
  if (memo && memo.key === key && now - memo.at < ISOLATE_TTL_MS) return memo.map;
  const raw = await kv.get(key);
  if (!raw) {
    memo = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (!parsed || typeof parsed !== 'object') return null;
    memo = { at: now, key, map: parsed };
    return parsed;
  } catch {
    return null;
  }
}

/** Return pre-rendered hub HTML for an exact path, or null on miss. */
export async function loadScaleHubHtml(
  kv: CacheKv | undefined,
  path: string,
  deployId?: string | null,
): Promise<string | null> {
  if (!kv) return null;
  const map = await readMap(kv, scaleHubKvHtmlKey(deployId));
  if (!map) return null;
  return map[path] ?? null;
}
