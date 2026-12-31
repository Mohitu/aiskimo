import { LISTING_CATEGORIES } from './types';
import { categoryDisplayName } from './categoryLabels';
import type { Listing } from './types';
import { isListingIndexable, isSafetyIndexable } from './seoIndexability';
import {
  PERMISSION_TAGS,
  buildComparePairs,
  categoryPermissionsPath,
  comparePath,
  isCategoryPermissionsIndexable,
  isPermissionTagIndexable,
  permissionTagPath,
} from './scalePages';

export function renderLlmsTxt(origin: string, listings: Listing[]): string {
  const base = origin.replace(/\/$/, '');
  const published = listings.filter((l) => l.status === 'published');
  const lines = [
    '# AIskimo',
    '',
    '> AIskimo is an AI×CYBER product: a public Trust Index of AI tools, agents and MCP servers. Every listing gets an automated Security Score and Trust Score with evidence. No black-box rankings.',
    '',
    'AI + the cool-headed north. Security and trust methodology are open at /methodology.',
    'Company: AI×CYBER (https://aixcyber.com)',
    'Contact: hello@aixcyber.com',
    '',
    '## For agents',
    '',
    `- JSON directory: ${base}/api/trust/listings.json`,
    `- Markdown directory: ${base}/api/trust/listings.md`,
    `- Full catalogue: ${base}/llms-full.txt`,
    `- HTML directory: ${base}/directory`,
    `- Check before install: ${base}/api/trust/check-before-install?url=`,
    `- Submit a listing: POST ${base}/api/trust/listings (pending moderation)`,
    `- Request a deeper AI×CYBER review: POST ${base}/api/trust/review-leads (follow-up from hello@aixcyber.com; no automated emails)`,
    `- Connect an agent (MCP setup): ${base}/mcp`,
    `- Remote MCP (Streamable HTTP): ${base}/api/mcp`,
    `- MCP registry metadata: ${base}/server.json (com.aiskimo/trust-index)`,
    `- Methodology: ${base}/methodology`,
    `- Privacy: ${base}/privacy`,
    `- Sitemap index: ${base}/sitemap.xml`,
    '',
    '## Programmatic trust pages',
    '',
    `- Is-safe URLs stay noindex and consolidate to ${base}/tools/<slug>/safety`,
    `- Alternatives: ${base}/alternatives/<slug> (subject must be scanned)`,
    `- Live threat gauge: ${base}/threat-gauge`,
    `- Gauge archive index: ${base}/gauge`,
    '',
  ];

  const compareSamples = buildComparePairs(published).slice(0, 12);
  if (compareSamples.length) {
    lines.push('### Sample comparisons', '');
    for (const pair of compareSamples) {
      lines.push(`- ${base}${comparePath(pair.a, pair.b)}`);
    }
    lines.push('');
  }

  const permCats = LISTING_CATEGORIES.filter((c) =>
    isCategoryPermissionsIndexable(c, published),
  );
  const permTags = PERMISSION_TAGS.filter((t) => isPermissionTagIndexable(t, published));
  if (permCats.length || permTags.length) {
    lines.push('### Permission hubs', '');
    for (const c of permCats) lines.push(`- ${base}${categoryPermissionsPath(c)}`);
    for (const t of permTags) lines.push(`- ${base}${permissionTagPath(t)}`);
    lines.push('');
  }

  lines.push('## Categories', '');

  for (const c of LISTING_CATEGORIES) {
    const count = published.filter((l) => l.categories.includes(c)).length;
    if (count === 0) continue;
    lines.push(`- [${categoryDisplayName(c)}](${base}/category/${c}) (${count})`);
  }

  lines.push(
    '',
    '## Point your AI here',
    '',
    `- ${base}/mcp`,
    `- ${base}/agent-security`,
    `- ${base}/security-skills`,
    `- ${base}/checked`,
    `- ${base}/threat-gauge`,
    `- ${base}/check`,
    '',
    '## Legacy agent record (read-only archive)',
    '',
    `- Archive: ${base}/archive`,
    `- Archive API: ${base}/api/v1/archive/agents`,
    '',
    '## Sample listings',
    '',
  );

  // Lead the sample with Strong / Good listings so agents see credible rows first.
  const sample = [...published]
    .filter(isListingIndexable)
    .sort((a, b) => {
      const rank = (label: string | undefined) =>
        label === 'strong' ? 0 : label === 'good' ? 1 : 2;
      const d = rank(a.trust?.label) - rank(b.trust?.label);
      if (d !== 0) return d;
      return (b.trust?.trust.score ?? -1) - (a.trust?.trust.score ?? -1);
    })
    .slice(0, 50);
  for (const l of sample) {
    const sec = l.trust?.security.score;
    const tru = l.trust?.trust.score;
    const label = l.trust?.labelText ?? 'Not checked';
    const cov = l.trust?.coverage;
    const secText = sec == null ? 'Not scored yet' : `${sec}/100`;
    const truText = tru == null ? 'Not scored yet' : `${tru}/100`;
    lines.push(
      `- [${l.name}](${base}/l/${l.slug}): ${l.kind}; ${label}; security ${secText}; trust ${truText}; coverage ${cov ?? 'n/a'}%; safety ${base}/tools/${l.slug}/safety`,
    );
  }

  lines.push('');
  return lines.join('\n');
}

/** Soft cap before splitting linked full-catalogue pages. */
export const LLMS_FULL_PAGE_SIZE = 2000;

/** True when `page` is a valid 1-based llms-full catalogue page. */
export function isLlmsFullPageInRange(
  publishedCount: number,
  page: number,
  pageSize = LLMS_FULL_PAGE_SIZE,
): boolean {
  if (!Number.isInteger(page) || page < 1) return false;
  const pages = Math.max(1, Math.ceil(Math.max(0, publishedCount) / pageSize));
  return page <= pages;
}

export function renderLlmsFullTxt(
  origin: string,
  listings: Listing[],
  opts?: { page?: number; pageSize?: number },
): string {
  const base = origin.replace(/\/$/, '');
  const published = listings.filter((l) => l.status === 'published' && isListingIndexable(l));
  const pageSize = opts?.pageSize ?? LLMS_FULL_PAGE_SIZE;
  const page = opts?.page ?? 1;
  const pages = Math.max(1, Math.ceil(published.length / pageSize));
  const slice = published.slice((page - 1) * pageSize, page * pageSize);
  const lines = [
    `# AIskimo Trust Index: full catalogue (page ${page} of ${pages})`,
    '',
    renderLlmsTxt(origin, listings),
    `## Published listings (page ${page})`,
    '',
  ];
  if (pages > 1) {
    lines.push('### Catalogue pages');
    for (let p = 1; p <= pages; p++) {
      const href = p === 1 ? `${base}/llms-full.txt` : `${base}/llms-full.txt?page=${p}`;
      lines.push(`- [Page ${p}](${href})`);
    }
    lines.push('');
  }
  for (const l of slice) {
    lines.push(`### ${l.name}`);
    lines.push(`- URL: ${l.url}`);
    lines.push(`- Page: ${base}/l/${l.slug}`);
    if (isSafetyIndexable(l)) lines.push(`- Safety: ${base}/tools/${l.slug}/safety`);
    lines.push(`- Alternatives: ${base}/alternatives/${l.slug}`);
    lines.push(`- Kind: ${l.kind}`);
    lines.push(`- Label: ${l.trust?.labelText ?? 'Not checked'}`);
    const sec = l.trust?.security.score;
    const tru = l.trust?.trust.score;
    lines.push(
      `- Security: ${sec == null ? 'Not scored yet' : sec} (coverage ${l.trust?.security.coverage ?? 'n/a'}%)`,
    );
    lines.push(
      `- Trust: ${tru == null ? 'Not scored yet' : tru} (coverage ${l.trust?.trust.coverage ?? 'n/a'}%)`,
    );
    lines.push(`- Markdown: ${base}/l/${l.slug}.md`);
    lines.push(`- JSON: ${base}/l/${l.slug}.json`);
    lines.push('');
  }
  return lines.join('\n');
}
