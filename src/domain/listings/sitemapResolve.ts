/**
 * Pure resolvability checks for sitemap URLs (no HTTP).
 * Every emitted loc must map to a route that can render with data.
 */

import { ARCHIVE_PAGE_SIZE } from '@/domain/archive/queries';
import {
  DIRECTORY_PAGE_SIZE,
  isPageInRange,
  paginateSlice,
  totalPages,
} from './pagination';
import { sortByTrustScore } from './mosaic';
import {
  filterByUseTag,
  isUseTag,
  isUseTagPageIndexable,
  type UseTag,
} from './useTags';
import { indexableAlternativesSlugs, isSafetyIndexable } from './seoIndexability';
import { LISTING_CATEGORIES, type Listing } from './types';
import type { SitemapArchiveCounts, SitemapUrl } from './sitemap';

export type SitemapResolveContext = {
  listings: Listing[];
  categories?: readonly string[];
  archiveCounts?: SitemapArchiveCounts;
  archivePageSize?: number;
};

export type SitemapResolveResult =
  | { ok: true; kind: string }
  | { ok: false; reason: string };

/** Strip origin; return pathname (+ empty search). */
export function sitemapPathname(loc: string): string {
  try {
    const u = new URL(loc);
    return u.pathname.replace(/\/$/, '') || '/';
  } catch {
    return loc.split('?')[0]?.replace(/\/$/, '') || '/';
  }
}

/**
 * True when this sitemap loc resolves to a renderable route with data for the
 * given catalogue / archive counts.
 */
export function resolveSitemapUrl(
  loc: string,
  ctx: SitemapResolveContext,
): SitemapResolveResult {
  const path = sitemapPathname(loc);
  const published = ctx.listings.filter((l) => l.status === 'published');
  const bySlug = new Map(published.map((l) => [l.slug, l]));
  const archivePageSize = ctx.archivePageSize ?? ARCHIVE_PAGE_SIZE;
  const categories = ctx.categories ?? LISTING_CATEGORIES;

  const staticOk = new Set([
    '/',
    '/directory',
    '/methodology',
    '/methodology/security-score',
    '/methodology/trust-score',
    '/methodology/changelog',
    '/privacy',
    '/terms',
    '/about',
    '/mcp',
    '/archive',
    '/archive/agents',
    '/archive/feed',
    '/checked',
    '/agent-security',
    '/security-skills',
    '/check',
    '/threat-gauge',
  ]);
  if (staticOk.has(path)) return { ok: true, kind: 'static' };

  let m = path.match(/^\/directory\/page\/(\d+)$/);
  if (m) {
    const page = Number(m[1]);
    if (!isPageInRange(page, published.length, DIRECTORY_PAGE_SIZE) || page < 2) {
      return { ok: false, reason: 'directory page out of range' };
    }
    return { ok: true, kind: 'directory' };
  }

  m = path.match(/^\/category\/([^/]+)(?:\/page\/(\d+))?$/);
  if (m) {
    const cat = decodeURIComponent(m[1]!);
    if (!(categories as readonly string[]).includes(cat)) {
      return { ok: false, reason: 'unknown category' };
    }
    const page = m[2] ? Number(m[2]) : 1;
    const inCat = published.filter((l) => l.categories.includes(cat));
    if (inCat.length === 0 || !isPageInRange(page, inCat.length, DIRECTORY_PAGE_SIZE)) {
      return { ok: false, reason: 'category page empty or out of range' };
    }
    return { ok: true, kind: 'category' };
  }

  m = path.match(/^\/use\/([^/]+)(?:\/page\/(\d+))?$/);
  if (m) {
    const tag = decodeURIComponent(m[1]!).toLowerCase();
    if (!isUseTag(tag)) return { ok: false, reason: 'unknown use tag' };
    const page = m[2] ? Number(m[2]) : 1;
    const inTag = sortByTrustScore(filterByUseTag(published, tag as UseTag));
    if (!isPageInRange(page, inTag.length, DIRECTORY_PAGE_SIZE)) {
      return { ok: false, reason: 'use page out of range' };
    }
    const slice = paginateSlice(inTag, page, DIRECTORY_PAGE_SIZE);
    if (!isUseTagPageIndexable(slice)) {
      return { ok: false, reason: 'use page not indexable (thin scanned set)' };
    }
    return { ok: true, kind: 'use' };
  }

  m = path.match(/^\/built-with\/([^/]+)(?:\/page\/(\d+))?$/);
  if (m) {
    const tool = decodeURIComponent(m[1]!).toLowerCase();
    const page = m[2] ? Number(m[2]) : 1;
    const inTool = published.filter((l) =>
      l.builtWith.some((t) => t.trim().toLowerCase() === tool),
    );
    if (inTool.length === 0 || !isPageInRange(page, inTool.length, DIRECTORY_PAGE_SIZE)) {
      return { ok: false, reason: 'built-with page empty or out of range' };
    }
    return { ok: true, kind: 'built-with' };
  }

  m = path.match(/^\/l\/([^/]+)$/);
  if (m) {
    const slug = decodeURIComponent(m[1]!);
    if (!bySlug.has(slug)) return { ok: false, reason: 'listing missing' };
    return { ok: true, kind: 'listing' };
  }

  m = path.match(/^\/tools\/([^/]+)\/safety$/);
  if (m) {
    const slug = decodeURIComponent(m[1]!);
    const listing = bySlug.get(slug);
    if (!listing || !isSafetyIndexable(listing)) {
      return { ok: false, reason: 'safety page not indexable' };
    }
    return { ok: true, kind: 'safety' };
  }

  m = path.match(/^\/alternatives\/([^/]+)$/);
  if (m) {
    const slug = decodeURIComponent(m[1]!);
    const altSlugs = indexableAlternativesSlugs(published);
    if (!altSlugs.has(slug)) return { ok: false, reason: 'alternatives not indexable' };
    return { ok: true, kind: 'alternatives' };
  }

  m = path.match(/^\/archive\/(agents|feed)\/page\/(\d+)$/);
  if (m) {
    const kind = m[1] as 'agents' | 'feed';
    const page = Number(m[2]);
    const counts = ctx.archiveCounts;
    if (!counts) return { ok: false, reason: 'archive counts required' };
    const total = kind === 'agents' ? counts.agents : counts.feed;
    const pages = totalPages(total, archivePageSize);
    if (page < 2 || page > pages) {
      return { ok: false, reason: 'archive page does not exist' };
    }
    return { ok: true, kind: 'archive' };
  }

  return { ok: false, reason: `unrecognized path ${path}` };
}

/** Assert every sitemap entry resolves; returns failures. */
export function unresolvedSitemapUrls(
  entries: SitemapUrl[],
  ctx: SitemapResolveContext,
): Array<{ loc: string; reason: string }> {
  const failures: Array<{ loc: string; reason: string }> = [];
  for (const e of entries) {
    const r = resolveSitemapUrl(e.loc, ctx);
    if (!r.ok) failures.push({ loc: e.loc, reason: r.reason });
  }
  return failures;
}
