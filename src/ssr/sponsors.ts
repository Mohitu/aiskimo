/**
 * Paid spot markup (design/v6 paid-spots-single-file.html).
 * Default: every slot is empty ("Your tool here" → /advertise).
 * Filled cards require an active eligible booking (deep review + no open criticals).
 */

import type { Listing } from '@/domain/listings/types';
import {
  isSponsorEligible,
  placementActive,
  type SponsorPlacement,
  type SponsorTypeKey,
} from '@/domain/sponsors/types';
import { resolvePlacements } from '@/domain/sponsors/config';
import { sponsoredChipHtml } from '@/ssr/liveAiStats';
import { escapeHtml } from '@/ssr/layout';
import { statusPillHtml } from '@/ssr/designComponents';
import {
  SAMPLE_AI_STATS_HTML,
  SAMPLE_CATEGORY_HTML,
  SAMPLE_FRONT_ROW_HTML,
  SAMPLE_SPONSORED_ROW_HTML,
} from '@/ssr/sampleSponsors';

const VISIT_ICON = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5H3.5V12.5H12.5V10M9 3H13V7M13 3 7.5 8.5"></path></svg>`;
const FRONT_CHIP = `<span class="spc"><svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.5v3h2.2L11 12.7V3.3L4.7 6.5zM5 9.7l.8 3.3M13.5 6.7v2.6"></path></svg>Sponsored · Front Row</span>`;

const PLUS = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 3v10M3 8h10"></path></svg>`;
const ARROW = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8H13M9 4 13 8 9 12"></path></svg>`;

const TYPE_LABEL: Record<SponsorTypeKey, string> = {
  plat: 'Models and platforms',
  code: 'Coding tools',
  agent: 'Agents',
  mcp: 'MCP servers',
  sec: 'Security tools',
  media: 'Voice and image',
  data: 'Search and data',
  prod: 'Productivity',
};

const TYPE_KEYS = Object.keys(TYPE_LABEL) as SponsorTypeKey[];

function initial(name: string): string {
  const ch = (name || '?').trim().charAt(0).toUpperCase();
  return escapeHtml(ch || '?');
}

function trustRing(listing: Listing): string {
  const score = listing.trust?.trust.score;
  const v = typeof score === 'number' ? Math.max(0, Math.min(100, score)) : 0;
  const ty = listingTypeKey(listing);
  return `<div class="slab ${ty}" style="--v:${v}"><span>Trust</span><b>${typeof score === 'number' ? score : '—'}</b></div>${statusPillHtml(listing)}`;
}

function statusClass(listing: Listing): string {
  const label = listing.trust?.label;
  if (label === 'high_concern') return 'high';
  if (label === 'insufficient_evidence' || label === 'not_checked') return 'limited';
  if (label === 'strong') return 'strong';
  if (label === 'good') return 'good';
  return 'caution';
}

function listingTypeKey(listing: Listing): SponsorTypeKey {
  const cats = listing.categories || [];
  if (cats.includes('mcp') || listing.kind === 'mcp_server') return 'mcp';
  if (cats.includes('agent') || listing.kind === 'agent') return 'agent';
  if (cats.includes('coding')) return 'code';
  if (cats.includes('security')) return 'sec';
  if (cats.includes('voice') || cats.includes('design')) return 'media';
  if (cats.includes('search') || cats.includes('data')) return 'data';
  if (cats.includes('llm') || cats.includes('devops')) return 'plat';
  return 'prod';
}

/** Eligibility: current deep review + no open critical findings. */
export function listingSponsorEligibility(listing: Listing | null | undefined): {
  hasDeepReview: boolean;
  openCriticalFindings: number;
} {
  if (!listing) return { hasDeepReview: false, openCriticalFindings: 1 };
  const checks = listing.trust?.checks || [];
  const openCriticalFindings = checks.filter((c) => c.status === 'fail').length;
  // No deep reviews shipped yet — every listing is ineligible until that exists.
  const hasDeepReview = Boolean((listing as { deepReviewAt?: string }).deepReviewAt);
  return { hasDeepReview, openCriticalFindings };
}

function findListing(listings: Listing[], slug?: string): Listing | null {
  if (!slug) return null;
  return listings.find((l) => l.slug === slug && l.status === 'published') ?? null;
}

function activeFilled(
  placements: SponsorPlacement[],
  slot: SponsorPlacement['slot'],
  listings: Listing[],
  opts?: { typeKey?: SponsorTypeKey; now?: Date; allowIneligibleSample?: boolean },
): Listing | null {
  const now = opts?.now ?? new Date();
  for (const p of placements) {
    if (p.slot !== slot) continue;
    if (opts?.typeKey && p.typeKey && p.typeKey !== opts.typeKey) continue;
    if (!placementActive(p, now)) continue;
    const listing = findListing(listings, p.listingSlug);
    if (!listing) continue;
    const elig = listingSponsorEligibility(listing);
    if (!isSponsorEligible(elig)) {
      // Sample preview may force-fill for screenshots even though no deep reviews exist yet.
      if (!(opts?.allowIneligibleSample && p.sample)) continue;
    }
    return listing;
  }
  return null;
}

function emptyFrontRow(): string {
  return `<a class="sp8 wd8 em8 fr8" href="/advertise"><span class="lo8">${PLUS}</span><span class="tx8"><strong>Your tool here</strong><span>Front Row, weekly auction from US$10</span></span><span class="go8">Advertise ${ARROW}</span></a>`;
}

function filledFrontRow(listing: Listing): string {
  const ty = listingTypeKey(listing);
  const href = listing.url || `/tools/${encodeURIComponent(listing.slug)}/safety`;
  const score = listing.trust?.trust.score;
  const v = typeof score === 'number' ? score : 0;
  return `<article class="sp8 wd8 ${ty} fr8"><span class="lo8" aria-hidden="true">${initial(listing.name)}</span><div class="tx8">${FRONT_CHIP}<h3>${escapeHtml(listing.name)}</h3><p>${escapeHtml(listing.description || '')}</p></div><div class="sc8"><div class="slab ${ty}" style="--v:${v}"><span>Trust</span><b>${typeof score === 'number' ? score : '—'}</b></div>${statusPillHtml(listing)}</div><a class="btn bl" href="${escapeHtml(href)}" target="_blank" rel="sponsored noopener" aria-label="Visit ${escapeHtml(listing.name)}, sponsored">Visit ${VISIT_ICON}</a></article>`;
}

function emptyRowCard(): string {
  return `<a class="sp8 sm8 em8" href="/advertise"><span class="lo8">${PLUS}</span><strong>Your tool here</strong><span>US$5 a week</span></a>`;
}

function filledRowCard(listing: Listing): string {
  const ty = listingTypeKey(listing);
  const href = listing.url || `/tools/${encodeURIComponent(listing.slug)}/safety`;
  const score = listing.trust?.trust.score;
  const v = typeof score === 'number' ? score : 0;
  return `<article class="sp8 sm8 ${ty}">${sponsoredChipHtml()}<div class="rw8"><span class="lo8" aria-hidden="true">${initial(listing.name)}</span><div class="slab ${ty}" style="--v:${v}"><span>Trust</span><b>${typeof score === 'number' ? score : '—'}</b></div></div><h3><a href="${escapeHtml(href)}" target="_blank" rel="sponsored noopener">${escapeHtml(listing.name)}</a></h3>${statusPillHtml(listing)}</article>`;
}

function emptyCategory(typeKey: SponsorTypeKey): string {
  return `<a class="sp8 wd8 em8 c-${typeKey}" href="/advertise"><span class="lo8">${PLUS}</span><span class="tx8"><strong>Your tool here</strong><span>Sponsor ${escapeHtml(TYPE_LABEL[typeKey])}, US$3 a week</span></span><span class="go8">Advertise ${ARROW}</span></a>`;
}

function emptySearch(typeKey: SponsorTypeKey): string {
  return `<a class="sp8 wd8 em8 c-${typeKey}" href="/advertise"><span class="lo8">${PLUS}</span><span class="tx8"><strong>Your tool here</strong><span>Sponsor search in ${escapeHtml(TYPE_LABEL[typeKey])}, US$3 a week</span></span><span class="go8">Advertise ${ARROW}</span></a>`;
}

function filledCategory(listing: Listing, typeKey: SponsorTypeKey): string {
  const ty = listingTypeKey(listing);
  const href = listing.url || `/tools/${encodeURIComponent(listing.slug)}/safety`;
  return `<article class="sp8 wd8 ${ty} c-${typeKey}"><span class="lo8" aria-hidden="true">${initial(listing.name)}</span><div class="tx8"><span class="spc"><svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.5v3h2.2L11 12.7V3.3L4.7 6.5zM5 9.7l.8 3.3M13.5 6.7v2.6"></path></svg>Sponsored · ${escapeHtml(TYPE_LABEL[typeKey])}</span><h3>${escapeHtml(listing.name)}</h3><p>${escapeHtml(listing.description || '')}</p></div><div class="sc8">${trustRing(listing)}</div><a class="btn bl" href="${escapeHtml(href)}" target="_blank" rel="sponsored noopener" aria-label="Visit ${escapeHtml(listing.name)}, sponsored">Visit ${VISIT_ICON}</a></article>`;
}

export function renderFrontRowAndSponsored(opts: {
  listings: Listing[];
  includeSamples?: boolean;
}): string {
  if (opts.includeSamples) {
    return `<section class="wrap ps8" aria-labelledby="ps-t">
<div class="sph"><h2 id="ps-t">Sponsored</h2><p>Paid spots never change a score or a rank. <a href="/advertise">How it works</a></p></div>
${SAMPLE_FRONT_ROW_HTML}
${SAMPLE_SPONSORED_ROW_HTML}
</section>`;
  }

  const placements = resolvePlacements({ includeSamples: false });
  const front = activeFilled(placements, 'front_row', opts.listings);
  const frontHtml = front ? filledFrontRow(front) : emptyFrontRow();

  const rowFilled: Listing[] = [];
  for (const p of placements.filter((x) => x.slot === 'sponsored_row')) {
    if (!placementActive(p)) continue;
    const listing = findListing(opts.listings, p.listingSlug);
    if (!listing) continue;
    const elig = listingSponsorEligibility(listing);
    if (!isSponsorEligible(elig)) continue;
    if (rowFilled.length >= 6) break;
    rowFilled.push(listing);
  }
  const empties = Math.max(0, 6 - rowFilled.length);
  const rowItems = [
    ...rowFilled.map((l) => `<div role="listitem">${filledRowCard(l)}</div>`),
    ...Array.from({ length: empties }, () => `<div role="listitem">${emptyRowCard()}</div>`),
  ].join('');

  return `<section class="wrap ps8" aria-labelledby="ps-t">
<div class="sph"><h2 id="ps-t">Sponsored</h2><p>Paid spots never change a score or a rank. <a href="/advertise">How it works</a></p></div>
${frontHtml}
<div class="row8" role="list" aria-label="Sponsored tools">${rowItems}</div>
</section>`;
}

/** Category sponsor block above "More from the directory" (CSS shows the active type). */
export function renderCategorySponsorSlots(opts: {
  listings: Listing[];
  includeSamples?: boolean;
  /** When set (use-case page), only that type's card is emitted as a single slot. */
  onlyType?: SponsorTypeKey;
}): string {
  if (opts.includeSamples && !opts.onlyType) return SAMPLE_CATEGORY_HTML;
  const placements = resolvePlacements({ includeSamples: false });
  const allow = false;
  const keys = opts.onlyType ? [opts.onlyType] : TYPE_KEYS;
  const cards = keys
    .map((typeKey) => {
      const filled = activeFilled(placements, 'category', opts.listings, {
        typeKey,
        allowIneligibleSample: allow,
      });
      return filled ? filledCategory(filled, typeKey) : emptyCategory(typeKey);
    })
    .join('');
  if (opts.onlyType) {
    return `<div class="cs8 on-${opts.onlyType}" data-cs aria-live="polite">${cards}</div>`;
  }
  return `<div class="cs8 on-all" data-cs aria-live="polite">${cards}</div>`;
}

export function renderSearchSponsor(opts: {
  listings: Listing[];
  typeKey: SponsorTypeKey | null;
  includeSamples?: boolean;
}): string {
  if (!opts.typeKey) {
    return `<a class="sp8 wd8 em8" href="/advertise"><span class="lo8">${PLUS}</span><span class="tx8"><strong>Your tool here</strong><span>Search sponsor, US$3 a week per category</span></span><span class="go8">Advertise ${ARROW}</span></a>`;
  }
  // No real sponsors yet: sample preview still shows the empty search card.
  const placements = resolvePlacements({ includeSamples: false });
  const filled = activeFilled(placements, 'search', opts.listings, {
    typeKey: opts.typeKey,
  });
  if (filled) return filledCategory(filled, opts.typeKey);
  return emptySearch(opts.typeKey);
}

export function renderAiStatsSponsorLine(opts: {
  listings: Listing[];
  includeSamples?: boolean;
}): string | undefined {
  if (opts.includeSamples) return SAMPLE_AI_STATS_HTML;
  const placements = resolvePlacements({ includeSamples: false });
  const filled = activeFilled(placements, 'ai_stats', opts.listings);
  if (!filled) return undefined;
  const href = filled.url || `/tools/${encodeURIComponent(filled.slug)}/safety`;
  const score = filled.trust?.trust.score;
  const v = typeof score === 'number' ? Math.max(0, Math.min(100, score)) : 0;
  return `<p class="ln8 sec">${sponsoredChipHtml()}<span>AI stats presented by</span><a href="${escapeHtml(href)}" target="_blank" rel="sponsored noopener"><span class="lo8" aria-hidden="true">${initial(filled.name)}</span>${escapeHtml(filled.name)}</a><span class="tr8" style="--v:${v}"><i aria-hidden="true"></i>${typeof score === 'number' ? score : '—'}</span><span class="st ${statusClass(filled)}">${escapeHtml(filled.trust?.labelText || '')}</span></p>`;
}

export function useCaseTypeKeyFromPath(tag: string): SponsorTypeKey | null {
  const t = tag.toLowerCase();
  if (t === 'programming' || t === 'coding') return 'code';
  if (t === 'agents' || t === 'agent') return 'agent';
  if (t === 'mcp' || t === 'mcp-servers') return 'mcp';
  if (t === 'security') return 'sec';
  if (t === 'voice' || t === 'image' || t === 'media') return 'media';
  if (t === 'search' || t === 'data') return 'data';
  if (t === 'llms' || t === 'models' || t === 'platforms' || t === 'devops') return 'plat';
  if (t === 'productivity') return 'prod';
  return null;
}

export function dominantTypeKey(listings: Listing[]): SponsorTypeKey | null {
  const counts = new Map<SponsorTypeKey, number>();
  for (const l of listings) {
    const k = listingTypeKey(l);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  let best: SponsorTypeKey | null = null;
  let n = 0;
  for (const [k, c] of counts) {
    if (c > n) {
      best = k;
      n = c;
    }
  }
  return best;
}
