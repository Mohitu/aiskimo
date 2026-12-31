/**
 * Sitemap generation from published, indexable listings.
 */

import {
  builtWithPath,
  categoryPath,
  directoryPath,
  paginateSlice,
  totalPages,
  DIRECTORY_PAGE_SIZE,
  useTagPagePath,
} from './pagination';
import { indexableAlternativesSlugs, isListingIndexable, isSafetyIndexable } from './seoIndexability';
import {
  USE_TAGS,
  isUseTagPageIndexable,
  listingUseTags,
  type UseTag,
  useTagPath,
} from './useTags';
import { sortByTrustScore } from './mosaic';
import { ARCHIVE_PAGE_SIZE } from '@/domain/archive/queries';
import type { Listing } from './types';
import { scaleSitemapByType, scaleSitemapEntries } from './scalePages';
import { gaugeArchiveIndexPath, gaugeDayPath } from './threatGauge';

export interface SitemapUrl {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
}

/** Archive row counts used so sitemap only emits pages that exist. */
export type SitemapArchiveCounts = {
  agents: number;
  feed: number;
};

export type ListingSitemapOptions = {
  archiveCounts?: SitemapArchiveCounts;
  archivePageSize?: number;
  /** Archived threat-gauge days (YYYY-MM-DD) to emit as /gauge/YYYY-MM-DD. */
  gaugeDays?: string[];
};

/** Soft caps before splitting a child sitemap into numbered files. */
export const SITEMAP_URL_SOFT_LIMIT = 45_000;
export const SITEMAP_BYTES_SOFT_LIMIT = 45 * 1024 * 1024;

/**
 * Prefer scan/change times only.
 * Unscanned listings must not emit lastmod from createdAt/updatedAt.
 */
function listingLastmod(listing: Listing): string | undefined {
  if (!listing.trust || listing.trust.label === 'not_checked') return undefined;
  const raw = listing.trust.lastChangedAt || listing.trust.checkedAt;
  if (!raw) return undefined;
  const day = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
}

function newestLastmod(listings: Listing[]): string | undefined {
  let best: string | undefined;
  for (const l of listings) {
    const d = listingLastmod(l);
    if (!d) continue;
    if (!best || d > best) best = d;
  }
  return best;
}

export function listingSitemapEntries(
  origin: string,
  listings: Listing[],
  categories: string[],
  opts?: ListingSitemapOptions,
): SitemapUrl[] {
  const base = origin.replace(/\/$/, '');
  const published = listings.filter((l) => l.status === 'published');
  const urls: SitemapUrl[] = [
    { loc: `${base}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${base}/directory`, changefreq: 'daily', priority: '0.9' },
    { loc: `${base}/methodology`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${base}/methodology/security-score`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${base}/methodology/trust-score`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${base}/methodology/changelog`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${base}/privacy`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${base}/terms`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${base}/about`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${base}/mcp`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${base}/archive`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${base}/archive/agents`, changefreq: 'weekly', priority: '0.4' },
    { loc: `${base}/archive/feed`, changefreq: 'weekly', priority: '0.4' },
    { loc: `${base}/checked`, changefreq: 'daily', priority: '0.7' },
    { loc: `${base}/agent-security`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${base}/security-skills`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${base}/check`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${base}/threat-gauge`, changefreq: 'hourly', priority: '0.6' },
  ];

  // Caller must pass only indexable completed archive days.
  // /gauge stays out of the sitemap while noindex (no indexable days yet).
  const indexableGaugeDays = (opts?.gaugeDays ?? []).filter((d) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d),
  );
  if (indexableGaugeDays.length > 0) {
    urls.push({
      loc: `${base}${gaugeArchiveIndexPath()}`,
      changefreq: 'daily',
      priority: '0.45',
    });
  }
  for (const day of indexableGaugeDays) {
    urls.push({
      loc: `${base}${gaugeDayPath(day)}`,
      lastmod: day,
      changefreq: 'daily',
      priority: '0.45',
    });
  }

  const dirPages = totalPages(published.length, DIRECTORY_PAGE_SIZE);
  for (let page = 2; page <= dirPages; page++) {
    urls.push({
      loc: `${base}${directoryPath(page)}`,
      changefreq: 'daily',
      priority: '0.8',
      lastmod: newestLastmod(published),
    });
  }

  for (const c of categories) {
    const inCat = published.filter((l) => l.categories.includes(c));
    if (inCat.length === 0) continue;
    const lastmod = newestLastmod(inCat);
    const pages = totalPages(inCat.length, DIRECTORY_PAGE_SIZE);
    for (let page = 1; page <= pages; page++) {
      urls.push({
        loc: `${base}${categoryPath(c, page)}`,
        changefreq: 'daily',
        priority: page === 1 ? '0.7' : '0.6',
        lastmod,
      });
    }
  }

  // /use pages: emit only pages that show ≥3 scanned listings with sufficient evidence.
  // One listingUseTags pass per listing, then sort each tag bucket once.
  const byUseTag = new Map<UseTag, Listing[]>();
  for (const listing of published) {
    for (const tag of listingUseTags(listing)) {
      const bucket = byUseTag.get(tag);
      if (bucket) bucket.push(listing);
      else byUseTag.set(tag, [listing]);
    }
  }
  for (const tag of USE_TAGS) {
    const matched = byUseTag.get(tag);
    if (!matched?.length) continue;
    const inTag = sortByTrustScore(matched);
    const lastmod = newestLastmod(inTag);
    const pages = totalPages(inTag.length, DIRECTORY_PAGE_SIZE);
    for (let page = 1; page <= pages; page++) {
      const slice = paginateSlice(inTag, page, DIRECTORY_PAGE_SIZE);
      if (!isUseTagPageIndexable(slice)) continue;
      urls.push({
        loc: `${base}${page <= 1 ? useTagPath(tag) : useTagPagePath(tag, page)}`,
        changefreq: 'daily',
        priority: page === 1 ? '0.75' : '0.65',
        lastmod,
      });
    }
  }

  const altSlugs = indexableAlternativesSlugs(published);

  for (const listing of published) {
    const lastmod = listingLastmod(listing);
    // Unscanned / insufficient-evidence listings stay out of the sitemap.
    if (isListingIndexable(listing)) {
      urls.push({
        loc: `${base}/l/${encodeURIComponent(listing.slug)}`,
        lastmod,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
    if (isSafetyIndexable(listing)) {
      urls.push({
        loc: `${base}/tools/${encodeURIComponent(listing.slug)}/safety`,
        lastmod,
        changefreq: 'weekly',
        priority: '0.7',
      });
    }
    if (altSlugs.has(listing.slug)) {
      urls.push({
        loc: `${base}/alternatives/${encodeURIComponent(listing.slug)}`,
        lastmod,
        changefreq: 'weekly',
        priority: '0.6',
      });
    }
  }

  // Built-with index pages (including pagination).
  const builtWithCounts = new Map<string, number>();
  for (const listing of published) {
    for (const tool of listing.builtWith) {
      builtWithCounts.set(tool, (builtWithCounts.get(tool) ?? 0) + 1);
    }
  }
  for (const [tool, count] of builtWithCounts) {
    const pages = totalPages(count, DIRECTORY_PAGE_SIZE);
    for (let page = 1; page <= pages; page++) {
      urls.push({
        loc: `${base}${builtWithPath(tool, page)}`,
        changefreq: 'weekly',
        priority: page === 1 ? '0.5' : '0.4',
      });
    }
  }

  // Archive pagination: only pages that exist for the current row counts.
  const archivePageSize = opts?.archivePageSize ?? ARCHIVE_PAGE_SIZE;
  const archiveCounts = opts?.archiveCounts;
  if (archiveCounts) {
    for (const kind of ['agents', 'feed'] as const) {
      const total = kind === 'agents' ? archiveCounts.agents : archiveCounts.feed;
      const pages = totalPages(total, archivePageSize);
      for (let page = 2; page <= pages; page++) {
        urls.push({
          loc: `${base}/archive/${kind}/page/${page}`,
          changefreq: 'weekly',
          priority: '0.3',
        });
      }
    }
  }

  // Programmatic scale pages (indexable only; no soft-cap truncation).
  urls.push(...scaleSitemapEntries(base, published, categories));

  const seen = new Set<string>();
  return urls.filter((u) => {
    if (seen.has(u.loc)) return false;
    seen.add(u.loc);
    return true;
  });
}

export type SitemapByType = {
  listings: SitemapUrl[];
  categories: SitemapUrl[];
  resources: SitemapUrl[];
  compare: SitemapUrl[];
  permissions: SitemapUrl[];
  'is-safe': SitemapUrl[];
  gauge: SitemapUrl[];
};

/**
 * Child sitemaps split by page type. Scale URLs use shared indexability gates
 * (no soft-cap truncation).
 */
export function sitemapByType(
  origin: string,
  listings: Listing[],
  categories: string[],
  opts?: ListingSitemapOptions,
): SitemapByType {
  const all = listingSitemapEntries(origin, listings, categories, opts);
  const base = origin.replace(/\/$/, '');
  const scale = scaleSitemapByType(base, listings, categories);
  const gaugeDays = (opts?.gaugeDays ?? [])
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .map((day) => ({
      loc: `${base}${gaugeDayPath(day)}`,
      lastmod: day,
      changefreq: 'daily',
      priority: '0.45',
    }));

  const isScaleLoc = (loc: string) =>
    loc.includes('/is-') ||
    loc.includes('/compare/') ||
    /\/category\/[^/]+\/permissions/.test(loc) ||
    loc.includes(`${base}/permissions/`) ||
    /\/gauge\/\d{4}-\d{2}-\d{2}$/.test(loc);

  return {
    listings: all.filter(
      (u) =>
        !isScaleLoc(u.loc) &&
        (u.loc.includes(`${base}/l/`) ||
          u.loc.includes('/tools/') ||
          u.loc.includes('/alternatives/') ||
          u.loc.includes('/built-with/')),
    ),
    categories: all.filter(
      (u) =>
        !isScaleLoc(u.loc) &&
        (u.loc.includes(`${base}/category/`) ||
          u.loc.includes(`${base}/directory`) ||
          u.loc.includes(`${base}/use/`)),
    ),
    resources: all.filter(
      (u) =>
        !isScaleLoc(u.loc) &&
        !u.loc.includes(`${base}/l/`) &&
        !u.loc.includes('/tools/') &&
        !u.loc.includes('/alternatives/') &&
        !u.loc.includes('/built-with/') &&
        !u.loc.includes(`${base}/category/`) &&
        !u.loc.includes(`${base}/directory`) &&
        !u.loc.includes(`${base}/use/`),
    ),
    compare: scale.compare,
    permissions: scale.permissions,
    'is-safe': scale.isSafe,
    gauge: gaugeDays,
  };
}

export function splitSitemapEntries(
  entries: SitemapUrl[],
  opts?: { maxUrls?: number; maxBytes?: number },
): SitemapUrl[][] {
  const maxUrls = opts?.maxUrls ?? SITEMAP_URL_SOFT_LIMIT;
  const maxBytes = opts?.maxBytes ?? SITEMAP_BYTES_SOFT_LIMIT;
  if (entries.length === 0) return [[]];
  const chunks: SitemapUrl[][] = [];
  let current: SitemapUrl[] = [];
  let bytes = 0;
  for (const entry of entries) {
    const piece = renderSitemapXml([entry]);
    const nextBytes = current.length === 0 ? piece.length : bytes + piece.length;
    if (
      current.length > 0 &&
      (current.length >= maxUrls || nextBytes > maxBytes)
    ) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(entry);
    bytes = current.length === 1 ? renderSitemapXml(current).length : bytes + piece.length;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

export function renderSitemapXml(entries: SitemapUrl[]): string {
  const body = entries
    .map((u) => {
      const bits = [`    <loc>${escapeXml(u.loc)}</loc>`];
      if (u.lastmod) bits.push(`    <lastmod>${escapeXml(u.lastmod)}</lastmod>`);
      if (u.changefreq) bits.push(`    <changefreq>${u.changefreq}</changefreq>`);
      if (u.priority) bits.push(`    <priority>${u.priority}</priority>`);
      return `  <url>\n${bits.join('\n')}\n  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

export function renderSitemapIndex(
  origin: string,
  listings: Listing[],
  childPaths?: string[],
): string {
  const base = origin.replace(/\/$/, '');
  const paths =
    childPaths ??
    ['/sitemaps/resources.xml', '/sitemaps/categories.xml', '/sitemaps/listings.xml'];
  const body = paths
    .map(
      (p) => `  <sitemap>
    <loc>${escapeXml(`${base}${p}`)}</loc>
  </sitemap>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</sitemapindex>
<!-- ${listings.filter((l) => l.status === 'published').length} published listings -->
`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

