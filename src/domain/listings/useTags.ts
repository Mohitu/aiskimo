/**
 * Deterministic use-case tags derived from listing categories + text.
 * Powers /use/<tag> pages, chip filters, and search.
 */

import type { Listing } from './types';
import { hasIndexableScan } from './seoIndexability';
import { DIRECTORY_PAGE_SIZE } from './pagination';

export const USE_TAGS = [
  'gaming',
  'programming',
  'writing',
  'design',
  'video',
  'marketing',
  'research',
  'security',
  'data',
  'productivity',
  'customer-support',
  'education',
] as const;

export type UseTag = (typeof USE_TAGS)[number];

export const USE_TAG_LABELS: Record<UseTag, string> = {
  gaming: 'Gaming',
  programming: 'Programming',
  writing: 'Writing',
  design: 'Design',
  video: 'Video',
  marketing: 'Marketing',
  research: 'Research',
  security: 'Security',
  data: 'Data',
  productivity: 'Productivity',
  'customer-support': 'Customer support',
  education: 'Education',
};

/** Category → use-tag edges (stable, order-independent). */
const CATEGORY_TO_TAGS: Record<string, readonly UseTag[]> = {
  mcp: ['programming', 'productivity'],
  agent: ['productivity', 'research'],
  llm: ['writing', 'programming', 'research'],
  coding: ['programming'],
  security: ['security'],
  productivity: ['productivity'],
  search: ['research', 'productivity'],
  data: ['data', 'research'],
  devops: ['programming', 'productivity'],
  design: ['design'],
  voice: ['customer-support', 'productivity'],
  image: ['design', 'marketing'],
  'open-source': ['programming'],
  saas: ['productivity'],
  other: [],
};

/**
 * Keyword → tag. Matched against lowercased name + description + categories joined.
 * Longer / more specific phrases first for stable priority when building the haystack scan.
 *
 * Gaming is special-cased: tight whole-word list only (avoids substring false positives
 * like "code" / "Nanocoder" leaking into Gaming).
 */
const GAMING_WHOLE_WORDS = [
  'game',
  'gaming',
  'unity',
  'unreal',
  'godot',
  'steam',
  'esports',
  'esport',
  'npc',
  'player',
] as const;

const KEYWORD_RULES: ReadonlyArray<{ tag: UseTag; words: readonly string[] }> = [
  { tag: 'programming', words: ['programming', 'developer', 'devtools', 'ide ', 'code ', 'coding', 'github', 'sdk', 'api ', 'typescript', 'python', 'software engineer'] },
  { tag: 'writing', words: ['writing', 'writer', 'copywrit', 'blog', 'essay', 'grammar', 'document', 'markdown', 'content creat'] },
  { tag: 'design', words: ['design', 'figma', 'ui/ux', 'ui ux', 'illustrat', 'graphic', 'prototype', 'wireframe'] },
  { tag: 'video', words: ['video', 'youtube', 'film', 'editor', 'streaming', 'avatar video', 'motion graphic'] },
  { tag: 'marketing', words: ['marketing', 'seo', 'advertis', 'campaign', 'growth', 'social media', 'branding', 'crm'] },
  { tag: 'research', words: ['research', 'academic', 'paper', 'citation', 'literature', 'scholar', 'survey'] },
  { tag: 'security', words: ['security', 'cyber', 'vuln', 'malware', 'threat', 'auth', 'encryption', 'pentest', 'secure'] },
  { tag: 'data', words: ['data', 'analytics', 'etl', 'warehouse', 'sql', 'dataset', 'bi tool', 'pipeline'] },
  { tag: 'productivity', words: ['productivity', 'workflow', 'automation', 'notion', 'todo', 'calendar', 'notes', 'assistant'] },
  { tag: 'customer-support', words: ['customer support', 'customer service', 'helpdesk', 'help desk', 'chatbot', 'support ticket', 'zendesk', 'intercom'] },
  { tag: 'education', words: ['education', 'learning', 'tutor', 'course', 'classroom', 'student', 'teach', 'edtech', 'school'] },
];

/** One compiled whole-word matcher for gaming keywords (sitemap / tag scans). */
const GAMING_WHOLE_WORD_RE = new RegExp(
  `(^|[^a-z0-9])(${GAMING_WHOLE_WORDS.join('|')})([^a-z0-9]|$)`,
  'i',
);

/** Whole-word match (ASCII word boundaries) for gaming keywords. */
export function haystackHasGamingWholeWord(hay: string): boolean {
  return GAMING_WHOLE_WORD_RE.test(hay);
}

export function isUseTag(value: string): value is UseTag {
  return (USE_TAGS as readonly string[]).includes(value);
}

export function useTagPath(tag: UseTag, page = 1): string {
  const base = `/use/${tag}`;
  return page <= 1 ? base : `${base}/page/${page}`;
}

/** Short, complete page title stem (no trailing ranking clause). */
export function useTagTitle(tag: UseTag): string {
  return `AI tools for ${USE_TAG_LABELS[tag].toLowerCase()}`;
}

function haystackFor(listing: Listing): string {
  return `${listing.name} ${listing.description} ${listing.categories.join(' ')} ${listing.kind}`.toLowerCase();
}

/**
 * Derive use-case tags for a listing. Deterministic: same listing → same ordered tags.
 */
export function listingUseTags(listing: Listing): UseTag[] {
  const found = new Set<UseTag>();
  for (const cat of listing.categories) {
    for (const tag of CATEGORY_TO_TAGS[cat] ?? []) found.add(tag);
  }
  const hay = haystackFor(listing);
  if (haystackHasGamingWholeWord(hay)) found.add('gaming');
  for (const rule of KEYWORD_RULES) {
    if (rule.words.some((w) => hay.includes(w))) found.add(rule.tag);
  }
  return USE_TAGS.filter((t) => found.has(t));
}

/** Filter published listings that carry the given use tag, preserving caller order. */
export function filterByUseTag(listings: Listing[], tag: UseTag): Listing[] {
  return listings.filter((l) => l.status === 'published' && listingUseTags(l).includes(tag));
}

/**
 * Index a /use page (including paginated pages) only when that page shows at
 * least this many scanned listings with sufficient evidence.
 */
export const USE_TAG_PAGE_INDEX_MIN_SCANNED = 3;

/** @deprecated Prefer {@link USE_TAG_PAGE_INDEX_MIN_SCANNED} (per-page rule). */
export const USE_TAG_INDEX_MIN = USE_TAG_PAGE_INDEX_MIN_SCANNED;

/**
 * True when the listings shown on this /use page include enough indexable scans.
 * Insufficient-evidence / not_checked rows do not count.
 */
export function isUseTagPageIndexable(
  pageListings: Listing[],
  min = USE_TAG_PAGE_INDEX_MIN_SCANNED,
): boolean {
  let n = 0;
  for (const l of pageListings) {
    if (hasIndexableScan(l)) {
      n += 1;
      if (n >= min) return true;
    }
  }
  return false;
}

/**
 * Index /use/<tag> only when page 1 would be indexable (enough scanned listings).
 * Prefer {@link isUseTagPageIndexable} for paginated pages.
 */
export function isUseTagIndexable(
  listings: Listing[],
  tag: UseTag,
  min = USE_TAG_PAGE_INDEX_MIN_SCANNED,
): boolean {
  // Page-1 slice is what crawlers see at /use/<tag>; require enough scanned rows there.
  const matched = filterByUseTag(listings, tag);
  const page1 = matched.slice(0, DIRECTORY_PAGE_SIZE);
  return isUseTagPageIndexable(page1, min);
}

/** All use tags whose page 1 should appear in the sitemap for this catalogue. */
export function indexableUseTags(
  listings: Listing[],
  min = USE_TAG_PAGE_INDEX_MIN_SCANNED,
): UseTag[] {
  return USE_TAGS.filter((tag) => isUseTagIndexable(listings, tag, min));
}

/**
 * Resolve a free-text search query to a use tag when the query is clearly a tag
 * label/slug (exact or contained), otherwise null.
 */
export function resolveUseTagQuery(query: string): UseTag | null {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return null;
  if (isUseTag(q)) return q;
  const compact = q.replace(/\s+/g, '-');
  if (isUseTag(compact)) return compact;
  for (const tag of USE_TAGS) {
    const label = USE_TAG_LABELS[tag].toLowerCase();
    if (q === label || q.includes(label)) return tag;
  }
  return null;
}

/** True when the listing matches q via name, description, category, or derived tags. */
export function listingMatchesSearch(listing: Listing, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (listing.name.toLowerCase().includes(q)) return true;
  if (listing.description.toLowerCase().includes(q)) return true;
  if (listing.categories.some((c) => c.toLowerCase().includes(q) || c.replace(/-/g, ' ').includes(q))) {
    return true;
  }
  const tag = resolveUseTagQuery(q);
  if (tag && listingUseTags(listing).includes(tag)) return true;
  return listingUseTags(listing).some((t) => {
    const label = USE_TAG_LABELS[t].toLowerCase();
    return t.includes(q) || label.includes(q) || q.includes(t) || q.includes(label);
  });
}
