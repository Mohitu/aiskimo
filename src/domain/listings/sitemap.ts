/**
 * Sitemap generation from published, indexable listings.
 */

import type { Listing } from './types';

export interface SitemapUrl {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
}

function isCheckedListing(listing: Listing): boolean {
  const label = listing.trust?.label;
  return Boolean(label && label !== 'not_checked');
}

export function listingSitemapEntries(
  origin: string,
  listings: Listing[],
  categories: string[],
): SitemapUrl[] {
  const base = origin.replace(/\/$/, '');
  const published = listings.filter((l) => l.status === 'published');
  const urls: SitemapUrl[] = [
    { loc: `${base}/`, changefreq: 'daily', priority: '1.0', lastmod: new Date().toISOString().slice(0, 10) },
    { loc: `${base}/methodology`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${base}/methodology/security-score`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${base}/methodology/trust-score`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${base}/methodology/changelog`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${base}/privacy`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${base}/terms`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${base}/about`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${base}/mcp`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${base}/archive`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${base}/checked`, changefreq: 'daily', priority: '0.7' },
    { loc: `${base}/agent-security`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${base}/security-skills`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${base}/check`, changefreq: 'monthly', priority: '0.5' },
  ];

  for (const c of categories) {
    const count = published.filter((l) => l.categories.includes(c)).length;
    if (count === 0) continue;
    urls.push({
      loc: `${base}/category/${encodeURIComponent(c)}`,
      changefreq: 'daily',
      priority: '0.7',
    });
  }

  for (const listing of published) {
    const lastmod = (
      listing.trust?.lastChangedAt ||
      listing.trust?.checkedAt ||
      listing.updatedAt ||
      listing.createdAt
    ).slice(0, 10);
    urls.push({
      loc: `${base}/l/${encodeURIComponent(listing.slug)}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.8',
    });
    // Safety / alternatives only for listings that have completed a check.
    if (isCheckedListing(listing)) {
      urls.push({
        loc: `${base}/tools/${encodeURIComponent(listing.slug)}/safety`,
        lastmod,
        changefreq: 'weekly',
        priority: '0.7',
      });
      urls.push({
        loc: `${base}/alternatives/${encodeURIComponent(listing.slug)}`,
        lastmod,
        changefreq: 'weekly',
        priority: '0.6',
      });
    }
    for (const tool of listing.builtWith) {
      urls.push({
        loc: `${base}/built-with/${encodeURIComponent(tool)}`,
        changefreq: 'weekly',
        priority: '0.5',
      });
    }
  }

  const seen = new Set<string>();
  return urls.filter((u) => {
    if (seen.has(u.loc)) return false;
    seen.add(u.loc);
    return true;
  });
}

export function sitemapByType(
  origin: string,
  listings: Listing[],
  categories: string[],
): { listings: SitemapUrl[]; categories: SitemapUrl[]; resources: SitemapUrl[] } {
  const all = listingSitemapEntries(origin, listings, categories);
  const base = origin.replace(/\/$/, '');
  return {
    listings: all.filter((u) => u.loc.includes(`${base}/l/`) || u.loc.includes('/tools/') || u.loc.includes('/alternatives/') || u.loc.includes('/built-with/')),
    categories: all.filter((u) => u.loc.includes(`${base}/category/`)),
    resources: all.filter(
      (u) =>
        !u.loc.includes(`${base}/l/`) &&
        !u.loc.includes('/tools/') &&
        !u.loc.includes('/alternatives/') &&
        !u.loc.includes('/built-with/') &&
        !u.loc.includes(`${base}/category/`),
    ),
  };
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

export function renderSitemapIndex(origin: string, listings: Listing[]): string {
  const base = origin.replace(/\/$/, '');
  const lastmod = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${escapeXml(`${base}/sitemaps/resources.xml`)}</loc>
    <lastmod>${lastmod}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${escapeXml(`${base}/sitemaps/categories.xml`)}</loc>
    <lastmod>${lastmod}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${escapeXml(`${base}/sitemaps/listings.xml`)}</loc>
    <lastmod>${lastmod}</lastmod>
  </sitemap>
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
