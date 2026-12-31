/**
 * Sitemap bodies live in Workers KV (AISKIMO_CACHE), built on cron — never on the request path.
 */

import type { Listing } from './types';
import type { CacheKv, CacheKvMetadata } from './cacheKv';
import type { KvWriteGate } from './kvWriteGate';
import { SEO_META_KEY } from './kvWriteGate';
import {
  renderSitemapIndex,
  renderSitemapXml,
  sitemapByType,
  splitSitemapEntries,
  type ListingSitemapOptions,
  type SitemapUrl,
} from './sitemap';

/** Child sitemap URL budget for cron builds (keeps each KV write / CPU step small). */
export const SITEMAP_KV_CHUNK_URLS = 1_000;

export const SITEMAP_CACHE_CONTROL =
  'public, s-maxage=3600, stale-while-revalidate=86400, max-age=60';

export const SITEMAP_KV_PREFIX = 'sitemap:v1:';
export const SITEMAP_KV_INDEX = `${SITEMAP_KV_PREFIX}xml:/sitemap.xml`;
/** @deprecated Prefer SEO_META_KEY; kept for older KV rows / tests. */
export const SITEMAP_KV_META = `${SITEMAP_KV_PREFIX}meta`;
export const SITEMAP_KV_INDEX_LAST = `${SITEMAP_KV_PREFIX}last:/sitemap.xml`;

export type SitemapChildKind =
  | 'listings'
  | 'categories'
  | 'resources'
  | 'compare'
  | 'permissions'
  | 'is-safe'
  | 'gauge';

export const SITEMAP_CHILD_KINDS: SitemapChildKind[] = [
  'resources',
  'categories',
  'listings',
  'compare',
  'permissions',
  'is-safe',
  'gauge',
];

export function sitemapChildKvKey(kind: SitemapChildKind, part: number, numbered: boolean): string {
  const path = numbered || part > 1 ? `/sitemaps/${kind}-${part}.xml` : `/sitemaps/${kind}.xml`;
  return `${SITEMAP_KV_PREFIX}xml:${path}`;
}

export function sitemapChildPath(kind: SitemapChildKind, part: number, numbered: boolean): string {
  return numbered || part > 1 ? `/sitemaps/${kind}-${part}.xml` : `/sitemaps/${kind}.xml`;
}

export type SitemapBuildResult = {
  keys: string[];
  childPaths: string[];
  builtAt: string;
  etag: string;
  puts: number;
  skipped: number;
};

function cheapEtag(body: string, builtAt: string): string {
  let h = 2166136261;
  const n = Math.min(body.length, 8192);
  for (let i = 0; i < n; i++) {
    h ^= body.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= body.length;
  return `"s${(h >>> 0).toString(16)}-${builtAt.slice(0, 19).replace(/[-:T.Z]/g, '')}"`;
}

function xmlMeta(etag: string, lastModified: string): CacheKvMetadata {
  return { etag, lastModified, contentType: 'application/xml; charset=utf-8' };
}

function chunkChildPaths(
  kind: SitemapChildKind,
  chunks: SitemapUrl[][],
): { paths: string[]; numbered: boolean } {
  const numbered = chunks.length > 1;
  const paths = chunks.map((_, i) => sitemapChildPath(kind, i + 1, numbered));
  return { paths, numbered };
}

/**
 * Cron-only: build sitemap index + chunked children via hash-gated puts.
 * Does not write last-good duplicates (those doubled Free-plan write burn).
 * Request handlers must never call this.
 */
export async function buildAndStoreSitemaps(
  kv: CacheKv,
  origin: string,
  listings: Listing[],
  categories: string[],
  gate?: KvWriteGate,
  opts?: ListingSitemapOptions,
): Promise<SitemapBuildResult> {
  const builtAt = new Date().toISOString();
  const parts = sitemapByType(origin, listings, categories, opts);
  const keys: string[] = [];
  const childPaths: string[] = [];
  let puts = 0;
  let skipped = 0;

  const write = async (key: string, value: string, metadata: CacheKvMetadata) => {
    keys.push(key);
    if (gate) {
      const changed = await gate.putIfChanged(key, value, metadata);
      if (changed) puts += 1;
      else skipped += 1;
      return;
    }
    await kv.put(key, value, { metadata });
    puts += 1;
  };

  for (const kind of SITEMAP_CHILD_KINDS) {
    const entries = parts[kind] ?? [];
    // Skip empty typed children except core three (always emit for stable robots).
    if (
      entries.length === 0 &&
      (kind === 'compare' ||
        kind === 'permissions' ||
        kind === 'is-safe' ||
        kind === 'gauge')
    ) {
      continue;
    }
    const chunks = splitSitemapEntries(entries, { maxUrls: SITEMAP_KV_CHUNK_URLS });
    const { paths } = chunkChildPaths(kind, chunks);
    childPaths.push(...paths);
    for (let i = 0; i < chunks.length; i++) {
      const xml = renderSitemapXml(chunks[i]!);
      const path = paths[i]!;
      const key = `${SITEMAP_KV_PREFIX}xml:${path}`;
      const etag = cheapEtag(xml, builtAt);
      await write(key, xml, xmlMeta(etag, builtAt));
    }
  }

  const indexXml = renderSitemapIndex(origin, listings, childPaths);
  const etag = cheapEtag(indexXml, builtAt);
  await write(SITEMAP_KV_INDEX, indexXml, xmlMeta(etag, builtAt));

  return { keys, childPaths, builtAt, etag, puts, skipped };
}

/** Minimal valid index when KV is empty — points at default children (no catalogue scan). */
export function minimalSitemapIndexXml(origin: string, childPaths?: string[]): string {
  return renderSitemapIndex(origin, [], childPaths);
}

export function emptyUrlsetXml(): string {
  return renderSitemapXml([]);
}

function xmlResponse(
  body: string,
  meta: CacheKvMetadata | null,
  status = 200,
): Response {
  const etag = meta?.etag ?? cheapEtag(body, meta?.lastModified ?? '0');
  const lastModified = meta?.lastModified ?? new Date().toUTCString();
  const headers = new Headers({
    'content-type': 'application/xml; charset=utf-8',
    'cache-control': SITEMAP_CACHE_CONTROL,
    etag: etag,
    'last-modified':
      /^\d{4}-\d{2}-\d{2}T/.test(lastModified)
        ? new Date(lastModified).toUTCString()
        : lastModified,
  });
  return new Response(body, { status, headers });
}

function notModified(meta: CacheKvMetadata | null): Response {
  const headers = new Headers({
    'cache-control': SITEMAP_CACHE_CONTROL,
  });
  if (meta?.etag) headers.set('etag', meta.etag);
  if (meta?.lastModified) {
    headers.set(
      'last-modified',
      /^\d{4}-\d{2}-\d{2}T/.test(meta.lastModified)
        ? new Date(meta.lastModified).toUTCString()
        : meta.lastModified,
    );
  }
  return new Response(null, { status: 304, headers });
}

function matchesEtag(req: Request | undefined, etag: string | undefined): boolean {
  if (!req || !etag) return false;
  const inm = req.headers.get('if-none-match');
  if (!inm) return false;
  return inm
    .split(',')
    .map((s) => s.trim())
    .includes(etag);
}

/**
 * Request-path only: serve sitemap index from KV.
 * Never builds. Falls back to last-good (legacy), then a minimal valid index.
 */
export async function serveSitemapIndexFromKv(
  kv: CacheKv | undefined,
  origin: string,
  req?: Request,
): Promise<Response> {
  if (kv) {
    const primary = await kv.getWithMetadata(SITEMAP_KV_INDEX);
    if (primary.value) {
      if (matchesEtag(req, primary.metadata?.etag)) return notModified(primary.metadata);
      return xmlResponse(primary.value, primary.metadata);
    }
    const last = await kv.getWithMetadata(SITEMAP_KV_INDEX_LAST);
    if (last.value) {
      if (matchesEtag(req, last.metadata?.etag)) return notModified(last.metadata);
      return xmlResponse(last.value, last.metadata);
    }
    const metaRaw = (await kv.get(SEO_META_KEY)) ?? (await kv.get(SITEMAP_KV_META));
    if (metaRaw) {
      try {
        const parsed = JSON.parse(metaRaw) as { childPaths?: string[] };
        if (parsed.childPaths?.length) {
          return xmlResponse(minimalSitemapIndexXml(origin, parsed.childPaths), {
            etag: '"minimal"',
            lastModified: new Date(0).toISOString(),
          });
        }
      } catch {
        /* ignore */
      }
    }
  }
  return xmlResponse(minimalSitemapIndexXml(origin), {
    etag: '"minimal"',
    lastModified: new Date(0).toISOString(),
  });
}

/**
 * Request-path only: serve one child sitemap from KV.
 * Never builds the full catalogue. Missing key → legacy last-good → empty valid urlset.
 */
export async function serveSitemapChildFromKv(
  kv: CacheKv | undefined,
  kind: SitemapChildKind,
  part: number,
  req?: Request,
): Promise<Response> {
  const candidates = [
    sitemapChildPath(kind, part, part > 1),
    sitemapChildPath(kind, part, true),
    sitemapChildPath(kind, part, false),
  ];
  const paths = [...new Set(candidates)];

  if (kv) {
    for (const path of paths) {
      const key = `${SITEMAP_KV_PREFIX}xml:${path}`;
      const row = await kv.getWithMetadata(key);
      if (row.value) {
        if (matchesEtag(req, row.metadata?.etag)) return notModified(row.metadata);
        return xmlResponse(row.value, row.metadata);
      }
      const last = await kv.getWithMetadata(`${SITEMAP_KV_PREFIX}last:${path}`);
      if (last.value) {
        if (matchesEtag(req, last.metadata?.etag)) return notModified(last.metadata);
        return xmlResponse(last.value, last.metadata);
      }
    }
  }

  return xmlResponse(emptyUrlsetXml(), {
    etag: '"empty"',
    lastModified: new Date(0).toISOString(),
  });
}
