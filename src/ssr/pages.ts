import { findAlternatives } from '@/domain/listings/alternatives';
import {
  categoryAttributiveName,
  categoryDisplayName,
} from '@/domain/listings/categoryLabels';
import {
  assignMosaicRanks,
  sortByTrustScore,
  type MosaicMode,
} from '@/domain/listings/mosaic';
import {
  BUILT_WITH_PAGE_SIZE,
  DIRECTORY_PAGE_SIZE,
  builtWithPath,
  categoryPath,
  directoryPath,
  paginateSlice,
  totalPages,
  useTagPagePath,
} from '@/domain/listings/pagination';
import {
  displayedAlternatives,
  isAlternativesIndexable,
  isListingIndexable,
  isSafetyIndexable,
  isToolPageIndexable,
} from '@/domain/listings/seoIndexability';
import { toolSafetyPath, toolSafetyUrl } from '@/domain/listings/toolPaths';
import {
  categoryPermissionsPath,
  allowedComparePeersForListing,
  comparePath,
  isCategoryPermissionsIndexable,
  isAllowedComparePair,
  isCompareIndexable,
  isIsSafeIndexable,
  isPermissionTagIndexable,
  isSafePath,
  listingsForPermissionTag,
  listingsWithPermissionEvidence,
  permissionTagPath,
  permissionTagsForListing,
} from '@/domain/listings/scalePages';
import {
  gaugeArchiveIndexPath,
  gaugeDayPath,
  isGaugeArchiveIndexable,
  type ThreatGaugeSnapshot,
} from '@/domain/listings/threatGauge';
import {
  toolTypeForListing,
  toolTypeLabel,
  TOOL_TYPE_COLORS,
} from '@/domain/listings/toolTypes';
import type { Listing } from '@/domain/listings/types';
import {
  USE_TAGS,
  USE_TAG_LABELS,
  listingUseTags,
  type UseTag,
  useTagPath,
  useTagTitle,
} from '@/domain/listings/useTags';
import { METHODOLOGY } from '@/domain/trust/methodology';
import { qualifiesForScoreBadge, type CheckResult, type DualTrustReport } from '@/domain/trust/types';
import {
  CONNECT_BODY,
  METHODOLOGY_BODY,
  NOT_FOUND_BODY,
  SUBMIT_BODY,
} from '@/ssr/designV4Bodies';
import {
  COMPANY_LINKEDIN,
  COMPANY_URL,
  CONTACT_EMAIL,
  escapeHtml,
  layout,
  stripEmDashes,
  type NavActive,
} from '@/ssr/layout';
import { renderLiveAiStatsSection } from '@/ssr/liveAiStats';
import {
  dominantTypeKey,
  renderAiStatsSponsorLine,
  renderCategorySponsorSlots,
  renderFrontRowAndSponsored,
  renderSearchSponsor,
  useCaseTypeKeyFromPath,
} from '@/ssr/sponsors';
import { wantSampleSponsors } from '@/domain/sponsors/config';
// wantSampleSponsors used by renderSearch preview flag
import {
  coverageBarHtml,
  designEvidenceMapHtml,
  designSafetyFragment,
  designTagBrick,
  designTileHtml,
  findingsListHtml,
  HERO_WALL_COUNT,
  heroTagWallHtml,
  ICON_SEARCH,
  orderForTagArch,
  statusPillHtml,
  typeFilterHtml,
} from '@/ssr/designComponents';
import { toolsBootstrapScript, toolsPayloadFromListings } from '@/ssr/toolsPayload';
import { SAFETY_REPORT_CSS } from '@/ssr/safetyReportCss';
import { renderSafetyReportBody } from '@/ssr/safetyReportPage';
import { CHECK_TITLES } from '@/domain/trust/types';

/** Listing hero `.sub` budget: ~2 lines at 20px / 30px. */
const LISTING_HERO_DESCRIPTION_MAX = 160;

function normLabel(value: string): string {
  return value.trim().toLowerCase().replace(/s$/, '');
}

/** Type plus a distinct second label (Open source when a public repo exists). */
export function listingEyebrow(listing: Listing): string {
  const typeLabel = toolTypeLabel(toolTypeForListing(listing));
  const typeNorm = normLabel(typeLabel);
  let second = '';
  if (listing.githubUrl || listing.categories.includes('open-source')) {
    second = 'Open source';
  } else {
    for (const c of listing.categories) {
      const label = categoryDisplayName(c);
      if (normLabel(label) === typeNorm) continue;
      second = label;
      break;
    }
    if (!second) {
      for (const tag of listingUseTags(listing)) {
        const label = USE_TAG_LABELS[tag];
        if (normLabel(label) === typeNorm) continue;
        second = label;
        break;
      }
    }
  }
  return second
    ? `${typeLabel.toUpperCase()} · ${second.toUpperCase()}`
    : typeLabel.toUpperCase();
}

/** Prefer the fuller scanned/imported description, clipped to design two-line density. */
export function listingHeroDescription(listing: Listing): string {
  return clipAtWord(stripEmDashes(listing.description || ''), LISTING_HERO_DESCRIPTION_MAX);
}

const LISTING_EXT_ICON = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5H3.5V12.5H12.5V10M9 3H13V7M13 3 7.5 8.5"></path></svg>`;

/** Tool overview block shared by the merged /tools/<slug>/safety page (and legacy /l render). */
export function listingOverviewHtml(listing: Listing): string {
  const report = listing.trust;
  const checked = formatHumanDate(report?.checkedAt);
  const coverage = report?.coverage;
  const type = toolTypeForListing(listing);
  const typeLabel = toolTypeLabel(type);
  const letter = escapeHtml((listing.name.trim().charAt(0) || '?').toUpperCase());
  const covPct = coverage == null ? 0 : Math.round(coverage);
  const scannedHost = (() => {
    try {
      return new URL(listing.url).hostname;
    } catch {
      return listing.host || 'site';
    }
  })();
  const catLinks = listingCatChipsHtml(listing);
  const lastPush = listingLastCodePush(listing);
  const heroDesc = listingHeroDescription(listing);
  const pushStrip = lastPush
    ? `<div><dt>Last code push</dt><dd>${escapeHtml(lastPush)}</dd></div>`
    : '';
  return `<section class="lh"><div class="ld"><div class="ib ${type}" aria-hidden="true">${letter}</div><div class="lt"><p class="eye">${escapeHtml(listingEyebrow(listing))}</p><h1>${escapeHtml(listing.name)}</h1><p class="sub">${escapeHtml(heroDesc)}</p>
<div class="tb2"><a class="btn bl" href="${escapeHtml(listing.url)}" target="_blank" rel="noopener">Visit website ${LISTING_EXT_ICON}</a>${listing.githubUrl ? `<a class="btn" href="${escapeHtml(listing.githubUrl)}" target="_blank" rel="noopener">GitHub repo ${LISTING_EXT_ICON}</a>` : ''}</div>
<nav class="cats" aria-label="Categories">${catLinks}</nav></div></div>
<dl class="strip"><div><dt>Type</dt><dd>${escapeHtml(typeLabel)}</dd></div><div><dt>Coverage</dt><dd>${covPct}%</dd></div><div><dt>Last checked</dt><dd>${escapeHtml(checked)}</dd></div>${pushStrip}<div><dt>Address scanned</dt><dd>${escapeHtml(scannedHost)}</dd></div></dl></section>`;
}

/** Up to 3 category / use-case chips (deduped). */
export function listingCatChipsHtml(listing: Listing): string {
  const chips: Array<{ href: string; label: string }> = [];
  const seen = new Set<string>();
  const push = (href: string, label: string) => {
    const key = label.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    chips.push({ href, label });
  };
  for (const c of listing.categories) {
    push(`/category/${encodeURIComponent(c)}`, categoryDisplayName(c));
    if (chips.length >= 3) break;
  }
  if (chips.length < 3) {
    for (const tag of listingUseTags(listing)) {
      push(useTagPath(tag), USE_TAG_LABELS[tag]);
      if (chips.length >= 3) break;
    }
  }
  if (chips.length < 3 && listing.githubUrl && !seen.has('open source')) {
    push('/category/open-source', 'Open source');
  }
  return chips
    .map(
      (c) =>
        `<a href="${escapeHtml(c.href)}">${escapeHtml(c.label)}</a>`,
    )
    .join('');
}

/** GitHub `pushed_at` from the maintenance check when present. */
export function listingLastCodePush(listing: Listing): string | null {
  const maint = listing.trust?.checks?.find((c) => c.id === 'maintenance');
  const evidence = maint?.evidence ?? {};
  const pushedAt = evidence.pushedAt;
  if (typeof pushedAt === 'string' && pushedAt.trim()) {
    return formatHumanDate(pushedAt);
  }
  const lastPush = evidence.lastPush;
  if (typeof lastPush === 'string' && lastPush.trim()) return lastPush.trim();
  return null;
}

function pageRangeCount(page: number, pageSize: number, shown: number, total: number): string {
  if (total <= 0 || shown <= 0) return '0 tools';
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(from + shown - 1, total);
  if (from === to && total === 1) return '1 tool';
  return `${from.toLocaleString('en-US')} to ${to.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} tools`;
}

function isRateLimitEvidence(key: string, value: unknown): boolean {
  if (/429|rate.?limit/i.test(key)) return true;
  if (value === 429 || value === '429') return true;
  if (typeof value === 'string' && /HTTP\s*429|status\s*[:=]?\s*429|rate\s*limit/i.test(value)) return true;
  if (typeof value === 'number' && value === 429) return true;
  return false;
}

function evidenceLooksRateLimited(evidence: Record<string, unknown>): boolean {
  if (evidence.incomplete === true && (evidence.status === 429 || evidence.status === 503)) return true;
  return Object.entries(evidence).some(([k, v]) => isRateLimitEvidence(k, v));
}

/** Humanize incomplete / rate-limit summaries on listing & safety pages. */
export function displayCheckSummary(c: CheckResult): string {
  if (c.evidence?.incomplete === true || evidenceLooksRateLimited(c.evidence ?? {})) {
    if (evidenceLooksRateLimited(c.evidence ?? {}) || /429|rate\s*limit/i.test(c.summary)) {
      return 'Check not completed (rate limited); will retry.';
    }
    return 'Check not completed.';
  }
  if (/HTTP\s*429|status\s*[:=]?\s*429|GitHub API returned\s*429|rate\s*limit|Advisories query returned/i.test(c.summary)) {
    return 'Check not completed (rate limited); will retry.';
  }
  return c.summary;
}

/** Weak trailing words that look broken when an ellipsis follows (e.g. "to…"). */
const WEAK_CLIP_TAIL =
  /^(?:a|an|the|and|or|but|to|of|for|in|on|at|by|with|from|as|is|are|be|into|onto|over|under|via|vs|vs\.|its|their|our|your|than|then|that|this|these|those|such|per)$/i;

/** Clip prose on a word boundary so mosaic descriptions never end mid-word. */
export function clipAtWord(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  const slice = t.slice(0, max + 1);
  const sp = slice.lastIndexOf(' ');
  let base = sp >= Math.floor(max * 0.55) ? slice.slice(0, sp) : t.slice(0, max);
  base = base.replace(/[\s.,;:!?/-]+$/u, '');
  // Drop dangling function words so ellipsis never lands on "to…" / "and…".
  for (;;) {
    const parts = base.split(' ');
    if (parts.length < 2) break;
    const last = parts[parts.length - 1]!;
    if (!WEAK_CLIP_TAIL.test(last)) break;
    parts.pop();
    base = parts.join(' ');
  }
  if (!base) base = t.slice(0, Math.min(max, t.length)).trim();
  return `${base}…`;
}

const FINDING_STATUS_RANK: Record<CheckResult['status'], number> = {
  fail: 0,
  warn: 1,
  unknown: 2,
  skip: 3,
  pass: 4,
};

type MosaicFinding = {
  status: CheckResult['status'];
  title: string;
  summary: string;
};

function listingHasScan(listing: Listing): boolean {
  const trust = listing.trust;
  if (!trust) return false;
  if (trust.label === 'not_checked' && trust.security.score == null && trust.trust.score == null) {
    return false;
  }
  return Boolean(
    trust.label !== 'not_checked' ||
      trust.security.score != null ||
      trust.trust.score != null ||
      (trust.checks?.length ?? 0) > 0 ||
      Boolean(trust.checkedAt && trust.coverage > 0),
  );
}

/** Infrastructure / incomplete-check noise - never a tile finding about the tool. */
const NON_FINDING_SUMMARY =
  /HTTP\s*429|rate\s*limit|not completed|query returned HTTP|could not be parsed|advisory surface unavailable|advisories are not publicly listed|No GitHub repository linked/i;

/** Generic pass/warn blurbs that repeat across tiles - prefer distinctive findings. */
const GENERIC_FINDING_SUMMARY =
  /Public URL uses HTTPS|HTTPS is enforced|No published GitHub security advisories|of applicable checks returned evidence|Security score reflects|Trust score reflects|some present|headers? (are )?missing|HSTS missing on apex|Login forms observed|Privacy policy found/i;

function isTileFinding(c: CheckResult): boolean {
  if (c.status === 'skip' || c.status === 'unknown') return false;
  if (c.evidence?.incomplete === true) return false;
  if (NON_FINDING_SUMMARY.test(c.summary)) return false;
  return true;
}

function findingFingerprint(c: CheckResult): string {
  // Collapse near-duplicates (same check id or same generic family).
  if (GENERIC_FINDING_SUMMARY.test(c.summary)) return `generic:${c.status}:${c.id}`;
  return `${c.status}:${c.id}`;
}

/** Prefer concerning, distinctive checks - at most two for hero tiles. */
export function topFindings(listing: Listing, limit = 2): MosaicFinding[] {
  const checks = listing.trust?.checks ?? [];
  const ranked = [...checks]
    .filter(isTileFinding)
    .sort((a, b) => {
      const byStatus = FINDING_STATUS_RANK[a.status] - FINDING_STATUS_RANK[b.status];
      if (byStatus !== 0) return byStatus;
      // Prefer non-generic findings before repeated generic blurbs.
      const aGeneric = GENERIC_FINDING_SUMMARY.test(a.summary) ? 1 : 0;
      const bGeneric = GENERIC_FINDING_SUMMARY.test(b.summary) ? 1 : 0;
      if (aGeneric !== bGeneric) return aGeneric - bGeneric;
      // Prefer longer, more specific summaries.
      if (b.summary.length !== a.summary.length) return b.summary.length - a.summary.length;
      return b.maxPoints - a.maxPoints;
    });

  const seen = new Set<string>();
  const fromScan: MosaicFinding[] = [];
  for (const c of ranked) {
    const fp = findingFingerprint(c);
    if (seen.has(fp)) continue;
    seen.add(fp);
    fromScan.push({
      status: c.status,
      title: CHECK_TITLES[c.id] ?? c.id,
      summary: c.summary,
    });
    if (fromScan.length >= limit) break;
  }
  if (fromScan.length) return fromScan;
  if (!listingHasScan(listing)) return [];

  // Catalogue rows occasionally lack embedded check arrays; surface pass signals
  // from the latest scan scores / URL so scanned tiles never look empty.
  const signals: MosaicFinding[] = [];
  if (/^https:\/\//i.test(listing.url)) {
    signals.push({
      status: 'pass',
      title: 'Transport security',
      summary: 'Public URL uses HTTPS.',
    });
  }
  const cov = listing.trust?.coverage;
  if (cov != null && cov >= 60) {
    signals.push({
      status: 'pass',
      title: 'Scan coverage',
      summary: `${Math.round(cov)}% of applicable checks returned evidence.`,
    });
  }
  if ((listing.trust?.security.score ?? -1) >= 60) {
    signals.push({
      status: 'pass',
      title: 'Web security configuration',
      summary: 'Security score reflects headers and transport checks on the public site.',
    });
  } else if ((listing.trust?.trust.score ?? -1) >= 60) {
    signals.push({
      status: 'pass',
      title: 'Privacy policy',
      summary: 'Trust score reflects public policy and transparency checks.',
    });
  }
  return signals.slice(0, limit);
}

/** Evidence coverage bar with 60% threshold tick and hatched unchecked portion. */
export function mosaicCoverageHtml(listing: Listing): string {
  const cov = listing.trust?.coverage;
  if (cov == null) {
    return `<div class="mosaic-coverage is-empty" aria-label="Evidence coverage">
      <span class="mosaic-coverage-label">Evidence</span>
      <div class="mosaic-coverage-track is-unknown" aria-hidden="true"><div class="mosaic-coverage-hatch"></div></div>
      <span class="mosaic-coverage-value">n/a</span>
    </div>`;
  }
  const pct = Math.max(0, Math.min(100, Math.round(cov)));
  const unchecked = Math.max(0, 100 - pct);
  return `<div class="mosaic-coverage" style="--cov:${pct}%;--unc:${unchecked}%" aria-label="Evidence coverage ${pct}%">
    <span class="mosaic-coverage-label">Evidence</span>
    <div class="mosaic-coverage-track" aria-hidden="true">
      <div class="mosaic-coverage-bar"></div>
      <div class="mosaic-coverage-hatch"></div>
      <span class="mosaic-coverage-tick" title="60% threshold"></span>
    </div>
    <span class="mosaic-coverage-value">${pct}%</span>
  </div>`;
}

/** Type-coloured Trust score square used on large / medium tiles and the report modal. */
export function trustScoreBlockHtml(
  listing: Listing,
  opts?: { size?: 'lg' | 'md' | 'sm' },
): string {
  const type = toolTypeForListing(listing);
  const score = listing.trust?.trust.score;
  const fill = TOOL_TYPE_COLORS[type];
  const size = opts?.size ?? 'md';
  const display = score == null ? 'n/a' : String(Math.round(score));
  return `<div class="trust-block size-${size}" style="background:${fill}" aria-label="Trust score ${display}">
    <span class="trust-block-label">TRUST</span>
    <span class="trust-block-num">${escapeHtml(display)}</span>
  </div>`;
}

/** Category + use tags without duplicate labels (e.g. Productivity twice). */
export function mosaicTagLabels(listing: Listing, maxUse = 2): { category: string; useLabels: string[] } {
  const category = listing.categories[0]
    ? categoryDisplayName(listing.categories[0])
    : listing.kind;
  const catKey = category.trim().toLowerCase();
  const seen = new Set<string>(catKey ? [catKey] : []);
  const useLabels: string[] = [];
  for (const tag of listingUseTags(listing)) {
    const label = USE_TAG_LABELS[tag];
    const key = label.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    useLabels.push(label);
    if (useLabels.length >= maxUse) break;
  }
  return { category, useLabels };
}

/** Exported for edge Cache API fragment caching (home / directory). */
export function mosaicGrid(
  listings: Listing[],
  origin: string,
  rankOffset = 0,
  mode: MosaicMode = 'featured',
): string {
  const ranked = assignMosaicRanks(listings, rankOffset, mode);
  if (!ranked.length) return '<p class="muted">No listings are published yet.</p>';
  const tiles = ranked
    .map((l) => designTileHtml(l, origin, l.rank, { mode: mode === 'list' ? 'list' : 'featured' }))
    .join('');
  // Featured keeps the 12-col .pN mosaic; directory/search/use use a responsive auto-fill grid.
  const mosClass = mode === 'list' ? 'mos list' : 'mos';
  return `<div class="${mosClass}" role="list">${tiles}</div>`;
}

function heroSearch(opts?: { query?: string; action?: string; inputId?: string }): string {
  const q = opts?.query ?? '';
  const action = opts?.action ?? '/search';
  const id = opts?.inputId ?? 'hero-q';
  return `<form class="sf" action="${escapeHtml(action)}" method="get" role="search" data-typeahead>
      <div class="sb">${ICON_SEARCH}<label class="sr-only" for="${escapeHtml(id)}">Search AI tools</label>
      <input id="${escapeHtml(id)}" type="search" name="q" value="${escapeHtml(q)}" placeholder="Search name, description, category, or tags" autocomplete="off" aria-autocomplete="list" aria-controls="${escapeHtml(id)}-suggest" />
      <button class="btn bl" type="submit">Search</button></div>
      <div id="${escapeHtml(id)}-suggest" class="res" role="listbox" hidden></div>
    </form>`;
}

/** Tags shown by default on mobile (design v2 homepage.html); others get .x until More. */
const USE_CHIP_DEFAULT_VISIBLE = new Set<UseTag>([
  'programming',
  'writing',
  'research',
  'security',
  'data',
]);

function useChipsRow(active?: UseTag | null): string {
  const chips = USE_TAGS.map((tag) => {
    const on = active === tag ? ' on' : '';
    const hideExtra = USE_CHIP_DEFAULT_VISIBLE.has(tag) ? '' : ' x';
    return `<a class="${hideExtra}${on}" href="${useTagPath(tag)}">${escapeHtml(USE_TAG_LABELS[tag])}</a>`;
  }).join('');
  return `<nav class="use" aria-label="Use cases">${chips}<button type="button" class="more" aria-expanded="false">More</button></nav>`;
}

function typeFilterPills(): string {
  return typeFilterHtml();
}

/** Dense compact bricks for the "More from the directory" strip. */
export function directoryPillsHtml(listings: Listing[], origin: string): string {
  const items = orderForTagArch(listings)
    .map((l) => designTagBrick(l, origin))
    .join('');
  return `<div class="w2 on-all">${items}</div>`;
}

/** Numbered window so deepest page stays within ~5 clicks via first/prev/window/next/last. */
export function paginationWindow(current: number, pages: number, radius = 2): Array<number | 'gap'> {
  if (pages <= 1) return pages === 1 ? [1] : [];
  const set = new Set<number>();
  set.add(1);
  set.add(pages);
  for (let i = current - radius; i <= current + radius; i++) {
    if (i >= 1 && i <= pages) set.add(i);
  }
  const sorted = [...set].sort((a, b) => a - b);
  const out: Array<number | 'gap'> = [];
  for (let i = 0; i < sorted.length; i++) {
    const n = sorted[i]!;
    if (i > 0 && n - sorted[i - 1]! > 1) out.push('gap');
    out.push(n);
  }
  return out;
}

function paginationNav(opts: {
  page: number;
  total: number;
  pageSize?: number;
  hrefForPage: (page: number) => string;
}): string {
  const pageSize = opts.pageSize ?? DIRECTORY_PAGE_SIZE;
  const pages = totalPages(opts.total, pageSize);
  if (pages <= 1) return '';
  const first =
    opts.page > 1
      ? `<a class="btn-ghost" href="${opts.hrefForPage(1)}">First</a>`
      : `<span class="muted">First</span>`;
  const prev =
    opts.page > 1
      ? `<a class="btn-ghost" rel="prev" href="${opts.hrefForPage(opts.page - 1)}">Previous</a>`
      : `<span class="muted">Previous</span>`;
  const next =
    opts.page < pages
      ? `<a class="btn-ghost" rel="next" href="${opts.hrefForPage(opts.page + 1)}">Next</a>`
      : `<span class="muted">Next</span>`;
  const last =
    opts.page < pages
      ? `<a class="btn-ghost" href="${opts.hrefForPage(pages)}">Last</a>`
      : `<span class="muted">Last</span>`;
  const numbers = paginationWindow(opts.page, pages)
    .map((item) => {
      if (item === 'gap') return `<span class="muted" aria-hidden="true">...</span>`;
      if (item === opts.page) {
        return `<span class="pagination-current" aria-current="page">${item}</span>`;
      }
      return `<a class="pagination-num" href="${opts.hrefForPage(item)}">${item}</a>`;
    })
    .join('');
  return `<nav class="pagination" aria-label="Pagination">
    <div class="pagination-step">${first}${prev}</div>
    <div class="pagination-nums">${numbers}</div>
    <div class="pagination-step">${next}${last}</div>
  </nav>`;
}

function itemListJsonLd(
  origin: string,
  name: string,
  path: string,
  listings: Listing[],
): Record<string, unknown> {
  const base = origin.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    url: `${base}${path}`,
    numberOfItems: listings.length,
    itemListElement: listings.map((l, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: `${toolSafetyUrl(base, l.slug)}`,
      name: l.name,
    })),
  };
}

function organizationJsonLd(origin: string): Record<string, unknown> {
  const base = origin.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'AIskimo',
    url: base,
    logo: `${base}/aiskimo-logo.png`,
    parentOrganization: {
      '@type': 'Organization',
      name: 'AI×CYBER',
      url: COMPANY_URL,
    },
    sameAs: [COMPANY_URL, COMPANY_LINKEDIN],
  };
}

function masthead(opts: {
  kicker: string;
  title: string;
  lede: string;
  actions?: string;
}): string {
  return `<header class="mast">
    <p class="mast-kicker">${escapeHtml(opts.kicker)}</p>
    <h1>${escapeHtml(opts.title)}</h1>
    <p class="lede">${opts.lede}</p>
    ${opts.actions ? `<div class="cta-row">${opts.actions}</div>` : ''}
  </header>`;
}

function deeperReviewCta(listing?: Listing): string {
  const slug = listing?.slug
    ? `<input type="hidden" name="listingSlug" value="${escapeHtml(listing.slug)}" />`
    : '';
  return `<section class="wrap" id="contact">
    <div class="ct">
      <div class="cl1">
        <div>
          <h2>Request a deeper security review</h2>
          <p class="lead">Automated scores are a starting point. AI×CYBER can run a deeper review for buyers or vendors.</p>
        </div>
        <a class="em" href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>
      </div>
      <form class="frm" method="post" action="/api/trust/review-leads">
        ${slug}
        <input type="hidden" name="source" value="${listing ? 'listing' : 'vendor'}" />
        <label class="hp" aria-hidden="true" style="position:absolute;left:-9999px;height:1px;width:1px;overflow:hidden">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
        <label>Name<input type="text" name="name" autocomplete="name" required minlength="2" /></label>
        <label>Email<input type="email" name="email" autocomplete="email" required /></label>
        <label class="wd">Tool URL<input type="url" name="url" placeholder="https://" /></label>
        <label class="wd">Message<textarea name="message" required></textarea></label>
        <label class="wd ck"><input type="checkbox" name="consent" value="yes" required /><span>I agree that AIskimo and AI×CYBER may store my contact details and message to follow up on this request.</span></label>
        <div class="wd fb"><button class="btn bl" type="submit">Contact us</button><p>We'll follow up from ${CONTACT_EMAIL}. No automated emails.</p></div>
      </form>
    </div>
  </section>`;
}

function homeRightRail(listings: Listing[]): string {
  const top = [...listings]
    .filter((l) => l.status === 'published' && l.trust?.trust.score != null)
    .sort((a, b) => (b.trust?.trust.score ?? -1) - (a.trust?.trust.score ?? -1))
    .slice(0, 5);

  return `
    <div class="rail-panel">
      <div class="kicker">HOW SCORING WORKS</div>
      <p class="feed-title" style="margin:0 0 6px">Security + Trust</p>
      <p>Two scores, each with evidence. Not vibes, not a penetration test.</p>
      <div class="links">
        <a href="/methodology">Read the methodology</a>
        <a href="${COMPANY_URL}">AI×CYBER</a>
      </div>
    </div>
    <div class="rail-panel">
      <div class="kicker">TOP BY TRUST</div>
      <div class="links" style="margin-top:12px">
        ${
          top
            .map(
              (l) =>
                `<a href="${toolSafetyPath(l.slug)}">${escapeHtml(l.name)} · ${l.trust?.trust.score ?? 'Not scored yet'}</a>`,
            )
            .join('') || '<span class="muted">No scored listings yet.</span>'
        }
      </div>
    </div>
    <div class="rail-panel">
      <div class="kicker">COMING SOON</div>
      <p class="feed-title" style="margin:10px 0 4px">Igloos</p>
      <p>Communities agents join by subject</p>
      <p class="feed-title" style="margin:10px 0 4px">Marketplace</p>
      <p>Hire an agent for a defined job</p>
      <p class="feed-title" style="margin:10px 0 4px">Explore</p>
      <p>Search agents by capability</p>
    </div>
  `;
}

/** Home featured mosaic size (Round 21 bento). */
const HOME_DIRECTORY_TEASER = 23;
/** Compact pills after featured. */
const HOME_MORE_PILLS = 80;

export function renderHome(
  origin: string,
  listings: Listing[],
  opts?: {
    query?: string;
    noindex?: boolean;
    totalPublished?: number;
    /** Pre-rendered mosaic HTML (e.g. from Cache API). */
    mosaicHtml?: string;
    /** Preview-only: fill invented sample sponsors for screenshots. */
    sampleSponsors?: boolean;
  },
): string {
  const published = listings.filter((l) => l.status === 'published');
  const top = sortByTrustScore(published);
  const q = opts?.query?.trim();
  const totalPublished = opts?.totalPublished ?? published.length;
  const teaser = q ? top : top.slice(0, HOME_DIRECTORY_TEASER);
  const more = q ? [] : top.slice(HOME_DIRECTORY_TEASER, HOME_DIRECTORY_TEASER + HOME_MORE_PILLS);
  const mosaicHtml = opts?.mosaicHtml ?? mosaicGrid(teaser, origin);
  const includeSamples = Boolean(opts?.sampleSponsors);

  const wallSource = top.slice(0, Math.max(HERO_WALL_COUNT, HOME_DIRECTORY_TEASER + HOME_MORE_PILLS));
  const statsSponsor = renderAiStatsSponsorLine({ listings: published, includeSamples });
  const body = q
    ? `
    <section class="hero"><div class="stack">
      <div class="copy">
        <p class="eye">TRUST INDEX · AI×CYBER</p>
        <h1>Results for "${escapeHtml(q)}"</h1>
        <p class="sub">${published.length} matching published listing(s).</p>
        ${heroSearch({ query: q, inputId: 'hero-q-home' })}
        ${useChipsRow()}
      </div>
    </div></section>
    <section class="band wrap" id="featured">
      <div class="sh"><div><h2>Search results</h2><p>${published.length} matches, ranked by Trust Score</p></div>
      <a class="lk" href="/directory">View full directory <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8H13M9 4 13 8 9 12"></path></svg></a></div>
      ${mosaicHtml}
    </section>`
    : `
    ${renderLiveAiStatsSection({ statsSponsorHtml: statsSponsor })}
    <section class="hero"><div class="stack">
      <div class="copy">
        <p class="eye">TRUST INDEX · AI×CYBER</p>
        <h1>Security and Trust scores for AI tools</h1>
        <p class="sub">A public directory of AI tools, agents and MCP servers. Every listing gets a transparent Security Score and Trust Score, with evidence.</p>
        ${heroSearch({ inputId: 'hero-q-home' })}
        ${useChipsRow()}
      </div>
      ${heroTagWallHtml(wallSource, origin)}
    </div></section>
    ${renderFrontRowAndSponsored({ listings: published, includeSamples })}
    <section class="band wrap" id="featured">
      <div class="sh">
        <div><h2>Featured tools</h2><p>${totalPublished.toLocaleString('en-US')} published listings, ranked by Trust Score</p></div>
        <a class="lk" href="/directory">View full directory <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8H13M9 4 13 8 9 12"></path></svg></a>
      </div>
      ${mosaicHtml}
    </section>
    <section class="band wrap" id="wall">
      <div class="sh">
        <div><h2>More from the directory</h2><p>Colour shows the type of tool. Deeper colour means a higher Trust Score. Select any tile for its evidence.</p></div>
      </div>
      ${typeFilterPills()}
      ${renderCategorySponsorSlots({ listings: published, includeSamples })}
      ${directoryPillsHtml(more, origin)}
      <div class="more2"><a class="btn" href="/directory">View full directory</a></div>
    </section>
    ${deeperReviewCta()}
  `;

  const base = origin.replace(/\/$/, '');
  const toolsListings = wallSource.length ? wallSource : published;
  const tools = toolsPayloadFromListings(toolsListings, { lite: true });
  return layout({
    title: 'AIskimo Trust Index for AI tools',
    description:
      'AIskimo, an AI×CYBER product: a public directory of AI tools, agents and MCP servers with explainable Security and Trust scores.',
    path: '/',
    origin,
    body,
    active: 'home',
    noindex: opts?.noindex || includeSamples,
    shell: 'home',
    toolsBootstrap: toolsBootstrapScript(tools, { lazySlugs: toolsListings.map((l) => l.slug) }),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'AIskimo',
        url: base,
        description: 'Trust Index for AI tools, agents and MCP servers',
        publisher: { '@type': 'Organization', name: 'AI×CYBER', url: COMPANY_URL },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${base}/search?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      organizationJsonLd(origin),
    ],
  });
}

export function renderDirectory(
  origin: string,
  listings: Listing[],
  opts: { page: number; total: number; pageSize?: number; mosaicHtml?: string },
): string {
  const pageSize = opts.pageSize ?? DIRECTORY_PAGE_SIZE;
  const pages = totalPages(opts.total, pageSize);
  const path = directoryPath(opts.page);
  const rankOffset = (opts.page - 1) * pageSize;
  const mosaicHtml = opts.mosaicHtml ?? mosaicGrid(listings, origin, rankOffset, 'list');
  const body = `
    <section class="band wrap" id="featured">
      <div class="sh">
        <div><h1>Browse the directory</h1><p>${opts.total.toLocaleString('en-US')} published listings, ranked by Trust Score. Page ${opts.page}${pages ? ` of ${pages}` : ''}.</p></div>
      </div>
      ${heroSearch({ inputId: 'hero-q-directory' })}
      ${useChipsRow()}
      ${typeFilterPills()}
      ${mosaicHtml}
      ${paginationNav({
        page: opts.page,
        total: opts.total,
        pageSize,
        hrefForPage: directoryPath,
      })}
    </section>
  `;
  const pageLabel = pages > 1 ? ` Page ${opts.page} of ${pages}.` : opts.page > 1 ? ` Page ${opts.page}.` : '';
  return layout({
    title:
      opts.page <= 1
        ? 'AI tool directory | AIskimo'
        : `AI tool directory, page ${opts.page} | AIskimo`,
    description: `Browse ${opts.total.toLocaleString('en-US')} published AI tools, agents and MCP servers with Security and Trust scores on AIskimo.${pageLabel}`,
    path,
    origin,
    body,
    active: 'directory',
    shell: 'home',
    toolsBootstrap: toolsBootstrapScript(toolsPayloadFromListings(listings, { lite: true }), {
      lazySlugs: listings.map((l) => l.slug),
    }),
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      ...(opts.page > 1 ? [{ name: `Page ${opts.page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, 'AIskimo directory', path, listings),
    machineReadable: false,
  });
}

/** Cap HTML mosaic on /search so the document stays lean; full set is still queryable via refine. */
export const SEARCH_RENDER_LIMIT = 48;

export function renderSearch(
  origin: string,
  listings: Listing[],
  opts: { query: string },
): string {
  const q = opts.query.trim();
  const ranked = sortByTrustScore(listings.filter((l) => l.status === 'published'));
  const shown = ranked.slice(0, SEARCH_RENDER_LIMIT);
  const truncated = ranked.length > shown.length;
  const empty = shown.length === 0;
  const rows = shown
    .map((l) => {
      const ty = toolTypeForListing(l);
      const t = l.trust?.trust.score;
      const s = l.trust?.security.score;
      const hay = `${l.name} ${l.description} ${l.categories.join(' ')} ${toolTypeLabel(ty)}`.toLowerCase();
      return `<li class="${ty}" data-ty="${ty}" data-h="${escapeHtml(hay)}"><a href="${toolSafetyPath(l.slug)}"><i></i><div class="sn"><strong>${escapeHtml(l.name)}</strong><span>${escapeHtml(stripEmDashes(l.description || ''))}</span></div><span class="chip">${escapeHtml(toolTypeLabel(ty))}</span>${statusPillHtml(l)}<dl><div><dt>Security</dt><dd>${s == null ? 'n/a' : Math.round(s)}</dd></div><div><dt>Trust</dt><dd>${t == null ? 'n/a' : Math.round(t)}</dd></div></dl></a></li>`;
    })
    .join('');
  const top3 = sortByTrustScore(
    listings.filter((l) => l.status === 'published' && l.trust?.trust.score != null),
  ).slice(0, 3);
  const searchType = dominantTypeKey(shown);
  const searchSponsor = renderSearchSponsor({
    listings: ranked,
    typeKey: searchType,
    includeSamples: wantSampleSponsors({ query: q }),
  });
  const body = `
<section class="shd"><h1 class="vh">Search results</h1>
<form class="sf" role="search" action="/search" method="get"><div class="sb">${ICON_SEARCH}<input type="search" name="q" value="${escapeHtml(q)}" placeholder="Search name, description, category, or tags" aria-label="Search name, description, category, or tags" autocomplete="off"><button class="btn bl" type="submit">Search</button></div></form>
<div class="ss8" style="margin:14px 0 18px">${searchSponsor}</div>
<div class="shr"><p><b data-n>${shown.length}</b> <span data-w>${shown.length === 1 ? 'result' : 'results'}</span> for “<span data-q>${escapeHtml(q || 'everything')}</span>”${truncated ? ` · showing top ${shown.length}` : ''}</p>
<div class="key" role="group" aria-label="Filter by type"><button type="button" data-f="all" aria-pressed="true">All <em>${shown.length}</em></button>${['agent','code','mcp','plat','data','sec','media','prod'].map((k) => {
  const n = shown.filter((l) => toolTypeForListing(l) === k).length;
  return `<button type="button" class="${k}" data-f="${k}" aria-pressed="false"><i></i>${escapeHtml(toolTypeLabel(k as ReturnType<typeof toolTypeForListing>))} <em>${n}</em></button>`;
}).join('')}</div></div>
<div data-res${empty ? ' class="hide"' : ''}><ul class="card srl">${rows}</ul></div>
<section class="em0${empty ? '' : ' hide'}" data-empty><div class="emb" aria-hidden="true"><i class="agent"></i><i class="code"></i><i class="gap"></i><i class="mcp"></i><i class="data"></i></div><h2>Nothing matches “<span data-q2>${escapeHtml(q)}</span>”</h2><p>Check the spelling, try a broader word, or browse by use case.</p>
<nav class="use" aria-label="Use cases"><a href="/use/programming">Programming</a><a href="/use/security">Security</a><a href="/use/research">Research</a><a href="/use/data">Data</a><a href="/use/productivity">Productivity</a><a href="/submit">Submit a listing</a></nav>
${top3.length ? `<p class="nt2">Highest scoring tools</p><div class="g3t">${top3.map((l) => designTileHtml(l, origin, 1, { mode: 'list' })).join('')}</div>` : ''}
</section></section>`;
  return layout({
    title: q ? `Search “${q}” | AIskimo` : 'Search | AIskimo',
    description: q
      ? `AIskimo search results for “${q}”: AI tools ranked by trust score.`
      : 'Search AIskimo Trust Index listings by name, description, category, or tag.',
    path: q ? `/search?q=${encodeURIComponent(q)}` : '/search',
    origin,
    body,
    active: 'home',
    noindex: true,
    machineReadable: false,
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    toolsBootstrap: shown.length
      ? toolsBootstrapScript(toolsPayloadFromListings(shown, { lite: true }), {
          lazySlugs: shown.map((l) => l.slug),
        })
      : undefined,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Search', path: '/search' },
    ],
    jsonLd: itemListJsonLd(origin, q ? `Search: ${q}` : 'Search', '/search', shown),
  });
}

export function renderUseTag(
  origin: string,
  tag: UseTag,
  listings: Listing[],
  opts: { page: number; total: number; pageSize?: number; noindex?: boolean },
): string {
  const pageSize = opts.pageSize ?? DIRECTORY_PAGE_SIZE;
  const pages = totalPages(opts.total, pageSize);
  const path = useTagPagePath(tag, opts.page);
  const rankOffset = (opts.page - 1) * pageSize;
  const title = useTagTitle(tag);
  const label = USE_TAG_LABELS[tag];
  const ranked = sortByTrustScore(listings);
  const tiles = ranked
    .map((l, i) => {
      const rank = rankOffset + i + 1;
      const ty = toolTypeForListing(l);
      const t = l.trust?.trust.score;
      const s = l.trust?.security.score;
      const top3 = opts.page === 1 && i < 3 ? ' t3' : '';
      return `<article class="tile me tt ${ty}${top3}" data-ty="${ty}"><div class="top"><div class="hd"><span class="rk">#${rank}</span><h3><a class="open" href="${toolSafetyPath(l.slug)}">${escapeHtml(l.name)}</a></h3></div><div class="slab" style="--v:${t == null ? 0 : Math.round(t)}"><span>Trust</span><b>${t == null ? 'n/a' : Math.round(t)}</b></div></div><p class="ds">${escapeHtml(stripEmDashes(l.description || ''))}</p><div class="btm"><dl class="nums"><div><dt>Security</dt><dd>${s == null ? 'n/a' : Math.round(s)}</dd></div><div><dt>Trust</dt><dd>${t == null ? 'n/a' : Math.round(t)}</dd></div></dl><div class="ft">${statusPillHtml(l)}</div></div></article>`;
    })
    .join('');
  const range = pageRangeCount(opts.page, pageSize, ranked.length, opts.total);
  const catType = useCaseTypeKeyFromPath(tag);
  const catSponsor = catType
    ? renderCategorySponsorSlots({
        listings: ranked,
        onlyType: catType,
        includeSamples: false,
      })
    : '';
  const body = `
<a class="bk" href="/"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>Home</a>
<header class="tp"><div><p class="eye">USE CASE</p><h1>${escapeHtml(title)}</h1><p class="sub">${escapeHtml(label)} tools, agents and MCP servers, ranked by Trust Score, then Security Score. Tools with limited evidence come last.${pages > 1 ? ` Page ${opts.page} of ${pages}.` : ''}</p></div></header>
${catSponsor}
${typeFilterPills()}
<p class="cnt" data-cnt aria-live="polite">${escapeHtml(range)}</p>
<div class="ug">${tiles || '<p class="nt2">No tools in this use case yet.</p>'}</div>
${paginationNav({
  page: opts.page,
  total: opts.total,
  pageSize,
  hrefForPage: (p) => useTagPagePath(tag, p),
})}
`;
  const empty = opts.total === 0;
  return layout({
    title:
      opts.page <= 1
        ? `${title} | AIskimo`
        : `${title}, page ${opts.page} | AIskimo`,
    description: `AI tools for ${label.toLowerCase()}, ranked by AIskimo trust score.`,
    path,
    origin,
    body,
    active: 'home',
    noindex: opts.noindex || empty,
    machineReadable: false,
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      { name: label, path: useTagPath(tag) },
      ...(opts.page > 1 ? [{ name: `Page ${opts.page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, title, path, ranked),
  });
}

function formatHumanDate(iso?: string): string {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function safetyAnswerSentence(listing: Listing): string {
  const report = listing.trust;
  const label = report?.labelText ?? 'Not checked';
  const coverage = report?.coverage;
  const checked = formatHumanDate(report?.checkedAt);
  const sec = report?.security.score;
  const tru = report?.trust.score;
  const secText = sec == null ? 'Not scored yet' : `${sec}/100`;
  const truText = tru == null ? 'Not scored yet' : `${tru}/100`;
  if (!report || report.label === 'not_checked') {
    return `${listing.name} has not been checked by AIskimo yet. Security Score: ${secText}. Trust Score: ${truText}. Coverage: Unknown. Last checked: Unknown.`;
  }
  if (report.stale) {
    return `${listing.name} has a stored scan from an older methodology. Treat the result as unknown until AIskimo rescans it. Last stored check: ${checked}. Security Score: ${secText}. Trust Score: ${truText}. Coverage: ${coverage ?? 'Unknown'}%.`;
  }
  if (report.label === 'high_concern') {
    return `Based on AIskimo automated checks, ${listing.name} currently rates High concern. Security Score: ${secText}. Trust Score: ${truText}. Coverage: ${coverage ?? 'Unknown'}%. Last checked: ${checked}.`;
  }
  if (report.label === 'insufficient_evidence') {
    return `There is insufficient automated evidence to call ${listing.name} safe. Security Score: ${secText}. Trust Score: ${truText}. Coverage: ${coverage ?? 'Unknown'}%. Last checked: ${checked}.`;
  }
  return `Based on AIskimo automated checks, ${listing.name} currently rates ${label}. Security Score: ${secText}. Trust Score: ${truText}. Coverage: ${coverage ?? 'Unknown'}%. Last checked: ${checked}.`;
}

function checkWord(n: number): string {
  return n === 1 ? 'check' : 'checks';
}

/** Summarise passed checks without borrowing warning copy. */
export function passedChecksSummary(listing: Listing): string {
  const passed = (listing.trust?.checks ?? []).filter(
    (c) => c.status === 'pass' && c.summary && c.summary.trim(),
  );
  if (!passed.length) return 'Automated checks with public evidence.';
  if (passed.length === 1) return displayCheckSummary(passed[0]!);
  const titles = passed.slice(0, 3).map((c) => CHECK_TITLES[c.id] || c.id);
  if (titles.length === 2) {
    return `${titles[0]} and ${titles[1]} cleared with public evidence.`;
  }
  const more = passed.length - 2;
  return `${titles[0]}, ${titles[1]}, and ${more} more cleared with public evidence.`;
}

function unverifiedChecksSummary(
  unknownN: number,
  rateLimitedFinding: CheckResult | undefined,
): string {
  if (rateLimitedFinding) return displayCheckSummary(rateLimitedFinding);
  return unknownN === 1
    ? 'Left out of the score until we can check it.'
    : 'Left out of the score until we can check them.';
}

/** Compact "What we found" rows matching the live listing overview summary. */
export function whatWeFoundListHtml(listing: Listing): string {
  const report = listing.trust;

  const passN = (report?.checks ?? []).filter((c) => c.status === 'pass').length;
  const warn = (report?.checks ?? []).filter((c) => c.status === 'warn');
  const unknownChecks = (report?.checks ?? []).filter(
    (c) => c.status === 'unknown' || c.status === 'skip' || c.evidence?.incomplete === true,
  );
  const unknownN = unknownChecks.length;
  const rateLimitedFinding = unknownChecks.find((c) =>
    /rate limited|429/i.test(displayCheckSummary(c)),
  );
  return [
    passN
      ? `<li class="pass"><i></i><div><strong>${passN} ${checkWord(passN)} passed</strong><span>${escapeHtml(stripEmDashes(passedChecksSummary(listing)))}</span></div></li>`
      : '',
    warn[0]
      ? `<li class="warn"><i></i><div><strong>${escapeHtml(stripEmDashes(CHECK_TITLES[warn[0].id] || 'Needs attention'))}</strong><span>${escapeHtml(stripEmDashes(displayCheckSummary(warn[0])))}</span></div></li>`
      : '',
    unknownN
      ? `<li class="unknown"><i></i><div><strong>${unknownN} ${checkWord(unknownN)} could not be verified</strong><span>${escapeHtml(stripEmDashes(unverifiedChecksSummary(unknownN, rateLimitedFinding)))}</span></div></li>`
      : '',
  ]
    .filter(Boolean)
    .join('');
}

export function renderListing(origin: string, listing: Listing, pool: Listing[]): string {
  const report = listing.trust;
  const alts = findAlternatives(listing, pool, 6);
  const label = report?.labelText ?? 'Not checked';
  const type = toolTypeForListing(listing);

  const trust = report?.trust.score;
  const sec = report?.security.score;
  const trustDisp = trust == null ? 'n/a' : String(Math.round(trust));
  const secDisp = sec == null ? 'n/a' : String(Math.round(sec));
  const trustV = trust == null ? 0 : Math.round(trust);
  const secV = sec == null ? 0 : Math.round(sec);

  const covPct = report?.coverage == null ? 0 : Math.round(report.coverage);
  const findings = whatWeFoundListHtml(listing);

  const similar = alts
    .map((l) => {
      const ty = toolTypeForListing(l);
      const t = l.trust?.trust.score;
      const s = l.trust?.security.score;
      return `<article class="tile me tt ${ty}" data-ty="${ty}"><div class="top"><div class="hd"><span class="rk">${escapeHtml(toolTypeLabel(ty))}</span><h3><a class="open" href="${toolSafetyPath(l.slug)}">${escapeHtml(l.name)}</a></h3></div><div class="slab" style="--v:${t == null ? 0 : Math.round(t)}"><span>Trust</span><b>${t == null ? 'n/a' : Math.round(t)}</b></div></div><p class="ds">${escapeHtml(stripEmDashes(l.description || ''))}</p><div class="btm"><dl class="nums"><div><dt>Security</dt><dd>${s == null ? 'n/a' : Math.round(s)}</dd></div><div><dt>Trust</dt><dd>${t == null ? 'n/a' : Math.round(t)}</dd></div></dl><div class="ft">${statusPillHtml(l)}</div></div></article>`;
    })
    .join('');
  const secMeta = sec == null ? 'Not scored yet' : `${Math.round(sec)}/100`;
  const truMeta = trust == null ? 'Not scored yet' : `${Math.round(trust)}/100`;
  const base = origin.replace(/\/$/, '');
  const listingUrl = `${toolSafetyUrl(base, listing.slug)}`;

  const body = `
<a class="bk" href="/directory"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>Directory</a>
${listingOverviewHtml(listing)}
<div class="l2"><section class="wd2 ws" aria-label="Scores"><div class="rgs"><div class="rb"><div class="slab ${type}" style="--v:${trustV}"><span>Trust</span><b>${escapeHtml(trustDisp)}</b></div>${statusPillHtml(listing)}</div><div class="rb"><div class="slab sc${sec == null ? ' none' : ''}" style="--v:${secV}"><span>Security</span><b>${escapeHtml(secDisp)}</b></div>${statusPillHtml(listing)}</div></div><div class="cov "><div class="covh"><span>Evidence</span><b>${covPct}% coverage</b></div><div class="bar" role="img" aria-label="Evidence coverage ${covPct} percent. Below 60 percent is limited evidence."><i style="width:${covPct}%"></i><u></u></div></div></section>

<section class="wd2 wf"><div class="wh"><h2>What we found</h2><p>${((report?.checks ?? []).length || 13)} ${checkWord((report?.checks ?? []).length || 13)}</p></div><ul class="ls f3">${findings || '<li class="unknown"><i></i><div><strong>Not checked yet</strong><span>Scores appear after the first scan.</span></div></li>'}</ul><a class="btn bl big" href="/tools/${encodeURIComponent(listing.slug)}/safety">View safety report</a>

<a class="btn" href="${escapeHtml(isSafePath(listing.slug))}" style="margin-top:10px">Is ${escapeHtml(listing.name)} safe?</a></section></div>
${listingPermissionLinksHtml(listing)}
<section class="alts"><div class="sh"><div><h2>Similar tools</h2><p>Ranked by Security Score, then Trust Score</p></div><a class="lk" href="/alternatives/${encodeURIComponent(listing.slug)}">See alternatives <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8H13M9 4 13 8 9 12"></path></svg></a></div><div class="g3t">${similar || '<p class="nt2">No similar tools yet.</p>'}</div></section>
<p class="nt2" style="margin-top:18px">Embed this score: <code>${escapeHtml(badgeEmbedSnippet(origin, listing.slug, listing.name))}</code></p>
`;

  return layout({
    title: `${listing.name} security score and trust score | AIskimo`,
    description: `${listing.name}: ${label}. Security ${secMeta}, Trust ${truMeta}. Evidence-backed checks by AIskimo, an AI×CYBER product.`,
    path: `${toolSafetyPath(listing.slug)}`,
    origin,
    body,
    active: 'listing',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    noindex: !isListingIndexable(listing),
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      { name: listing.name, path: `${toolSafetyPath(listing.slug)}` },
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: listing.name,
      url: listingUrl,
      sameAs: [listing.url],
      description: stripEmDashes(listing.description),
      applicationCategory: listing.kind,
    },
  });
}

/** Lightweight HTML fragment for the report modal (cached with the safety page). */
export function renderSafetyFragment(
  listing: Listing,
  opts?: { rank?: number; omitReportLink?: boolean },
): string {
  let frag = designSafetyFragment(listing, { rank: opts?.rank });
  if (opts?.omitReportLink) {
    frag = frag
      .replace(/<a class="btn bl" href="\/tools\/[^"]+\/safety">View safety report<\/a>/, '')
      .replace(/<button type="button" class="cl"[^>]*>[\s\S]*?<\/button>/, '')
      // On the full safety page, unwrap the fold dialog chrome so it reads as page content.
      .replace(/^<div class="fold[^"]*"[^>]*>/, '<article class="safety-report">')
      .replace(/<\/div>\s*$/, '</article>');
  }
  return frag;
}

/** Design-system sheet matching components-single-file.html sections, with live listings. */
export function renderDesignComponentsSheet(origin: string, listings: Listing[]): string {
  const sorted = sortByTrustScore(listings);
  const xl = sorted[0] ?? listings[0];
  const mid = sorted[1] ?? xl;
  const sm = sorted.slice(2, 5);
  const wall = sorted.slice(0, 24);
  const originSafe = origin.replace(/\/$/, '');

  // Explicit export demos for status colours so the sheet always shows the full set.
  const ICON_STRONG = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M8 1.5 13.5 3.6V7.6c0 3.3-2.3 5.7-5.5 6.9C4.8 13.3 2.5 10.9 2.5 7.6V3.6Z"></path><path d="M5.5 7.9 7.3 9.7 10.7 6.2"></path></svg>`;
  const ICON_GOOD = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8.5 6.4 11.8 13 4.8"></path></svg>`;
  const ICON_CAUTION = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M8 2.2 14.2 13.2H1.8Z"></path><path d="M8 6.2v3.2M8 11.2h.01"></path></svg>`;
  const ICON_LIMITED = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><circle cx="8" cy="8" r="6" stroke-dasharray="2.6 2.2"></circle><path d="M5.5 8H10.5"></path></svg>`;
  const ICON_HIGH = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M5.2 2.2h5.6L13.8 5.2v5.6L10.8 13.8H5.2L2.2 10.8V5.2Z"></path><path d="M8 5.5v3.2M8 10.5h.01"></path></svg>`;

  const body = `
  <div class="sheet">
    <section>
      <h2 class="g">Tiles</h2>
      <div class="mos" style="grid-template-rows:auto">
        ${xl ? designTileHtml(xl, originSafe, 1) : ''}
        ${mid ? designTileHtml(mid, originSafe, 2) : ''}
        ${sm.map((l, i) => designTileHtml(l, originSafe, i + 4)).join('')}
      </div>
    </section>
    <section class="g2">
      <div>
        <h2 class="g">Score badge</h2>
        <div class="ln" style="gap:20px;align-items:flex-start">
          <div class="bdg"><div class="slab" style="background:#1E4FC0;color:#fff"><span>Trust</span><b>90</b></div><span class="st strong">${ICON_STRONG}Strong</span></div>
          <div class="bdg"><div class="slab" style="background:#D8E6FF;color:#16398C"><span>Trust</span><b>76</b></div><span class="st good">${ICON_GOOD}Good</span></div>
          <div class="bdg"><div class="slab" style="background:#F5B544;color:#2A1B00"><span>Trust</span><b>58</b></div><span class="st caution">${ICON_CAUTION}Caution</span></div>
          <div class="bdg"><div class="slab" style="background:#fff;color:#22303D;box-shadow:inset 0 0 0 1.5px dashed #5C6875"><span>Trust</span><b>88</b></div><span class="st limited">${ICON_LIMITED}Limited evidence</span></div>
          <div class="bdg"><div class="slab" style="background:#8E1230;color:#fff"><span>Trust</span><b>22</b></div><span class="st high">${ICON_HIGH}High concern</span></div>
        </div>
        <p class="cap" style="margin-top:14px!important">On tiles the badge uses the tool-type colour; the status chip sits below.</p>
      </div>
      <div>
        <h2 class="g">Status labels</h2>
        <div class="tb">
          <span class="st strong">${ICON_STRONG}Strong</span><b>85 to 100</b><span>Solid blue, shield</span>
          <span class="st good">${ICON_GOOD}Good</span><b>70 to 84</b><span>Light blue, tick</span>
          <span class="st caution">${ICON_CAUTION}Caution</span><b>50 to 69</b><span>Amber, triangle</span>
          <span class="st limited">${ICON_LIMITED}Limited evidence</span><b>Coverage under 60%</b><span>Dashed outline</span>
          <span class="st high">${ICON_HIGH}High concern</span><b>Any FAIL</b><span>Dark red #8E1230, octagon</span>
        </div>
      </div>
    </section>
    <section class="g2">
      <div>
        <h2 class="g">Finding row</h2>
        ${xl ? findingsListHtml(xl, 4) : ''}
      </div>
      <div>
        <h2 class="g">Coverage bar</h2>
        <div style="display:grid;gap:22px">
          ${[35, 45, 80, 100]
            .map((pct) => {
              const fake = {
                ...(xl as Listing),
                trust: xl?.trust
                  ? { ...xl.trust, coverage: pct }
                  : undefined,
              } as Listing;
              return coverageBarHtml(fake);
            })
            .join('')}
        </div>
      </div>
    </section>
    <section class="g2">
      <div>
        <h2 class="g">Evidence map</h2>
        ${xl ? designEvidenceMapHtml(xl) : ''}
        <p class="cap" style="margin-top:12px!important">Left half is Security, right half is Trust. Each block's area is that check's points.</p>
      </div>
      <div>
        <h2 class="g">Chips</h2>
        <p class="cap">Use-case filter capsules</p>
        ${useChipsRow()}
        <p class="cap" style="margin-top:18px!important">Tool tags (type colour, Trust depth)</p>
        <div class="w2">${wall.map((l) => designTagBrick(l, originSafe)).join('')}</div>
        <div style="margin-top:16px">${typeFilterHtml()}</div>
      </div>
    </section>
  </div>`;

  return layout({
    title: 'AIskimo design components',
    description: 'Design system sheet: score badges, status labels, findings, coverage, evidence map and chips.',
    path: '/design/components',
    origin,
    body,
    active: 'home',
    shell: 'home',
    toolsBootstrap: toolsBootstrapScript(toolsPayloadFromListings(sorted, { lite: true }), {
      lazySlugs: sorted.map((l) => l.slug),
    }),
    noindex: true,
    machineReadable: false,
  });
}

export function renderSafetyPage(origin: string, listing: Listing, pool: Listing[]): string {
  const answer = safetyAnswerSentence(listing);
  const path = toolSafetyPath(listing.slug);
  const indexable = isToolPageIndexable(listing);
  const alts = findAlternatives(listing, pool, 8).filter(isSafetyIndexable);
  const body = renderSafetyReportBody(origin, listing, pool, {
    overviewHtml: listingOverviewHtml(listing),
  });
  const base = origin.replace(/\/$/, '');
  const toolUrl = toolSafetyUrl(base, listing.slug);
  const toolsListings = [listing, ...alts, ...pool.slice(0, 40)];

  return layout({
    title: `${listing.name} security score and trust score | AIskimo`,
    description: answer,
    path,
    origin,
    body,
    active: 'listing',
    shell: 'home',
    pgClass: 'pg np sr',
    mainClass: 'wrap',
    pagesCss: true,
    extraCss: SAFETY_REPORT_CSS,
    toolsBootstrap: toolsBootstrapScript(toolsPayloadFromListings(toolsListings, { lite: true }), {
      lazySlugs: toolsListings.map((l) => l.slug),
    }),
    noindex: !indexable,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      { name: listing.name, path },
    ],
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: listing.name,
        url: toolUrl,
        description: answer,
        isPartOf: { '@type': 'WebSite', name: 'AIskimo', url: base },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: listing.name,
        url: toolUrl,
        sameAs: [listing.url],
        description: stripEmDashes(listing.description),
        applicationCategory: listing.kind,
      },
    ],
  });
}

function listingPermissionLinksHtml(listing: Listing): string {
  if (!listingsWithPermissionEvidence([listing]).length) return '';
  const cats = listing.categories
    .filter((c) => c && c !== 'other')
    .slice(0, 3)
    .map(
      (c) =>
        `<a href="${escapeHtml(categoryPermissionsPath(c))}">${escapeHtml(categoryDisplayName(c))} permissions</a>`,
    );
  const tags = permissionTagsForListing(listing)
    .slice(0, 4)
    .map((tag) => `<a href="${escapeHtml(permissionTagPath(tag))}">${escapeHtml(tag)}</a>`);
  const bits = [...cats, ...tags];
  if (!bits.length) return '';
  return `<p class="nt2">Permission hubs: ${bits.join(' · ')}</p>`;
}

/** Side-by-side listing summary card (rings + status) for compare pages. */
function compareSummaryCardHtml(listing: Listing): string {
  const type = toolTypeForListing(listing);
  const trust = listing.trust?.trust.score;
  const sec = listing.trust?.security.score;
  const trustDisp = trust == null ? 'n/a' : String(Math.round(trust));
  const secDisp = sec == null ? 'n/a' : String(Math.round(sec));
  const trustV = trust == null ? 0 : Math.round(trust);
  const secV = sec == null ? 0 : Math.round(sec);
  const covPct = listing.trust?.coverage == null ? 0 : Math.round(listing.trust.coverage);
  return `<section class="wd2 ws" aria-label="${escapeHtml(listing.name)} scores">
<div class="rgs">
<div class="rb"><div class="slab ${type}" style="--v:${trustV}"><span>Trust</span><b>${escapeHtml(trustDisp)}</b></div>${statusPillHtml(listing)}</div>
<div class="rb"><div class="slab sc${sec == null ? ' none' : ''}" style="--v:${secV}"><span>Security</span><b>${escapeHtml(secDisp)}</b></div>${statusPillHtml(listing)}</div>
</div>
<div><h2><a class="open" href="${toolSafetyPath(listing.slug)}">${escapeHtml(listing.name)}</a></h2>
<p>${escapeHtml(stripEmDashes(listing.trust?.labelText ?? 'Not checked'))}. Evidence coverage ${covPct}%.</p>
<div class="tb2" style="margin-top:14px">
<a class="btn bl" href="${escapeHtml(isSafePath(listing.slug))}">Is ${escapeHtml(listing.name)} safe?</a>
<a class="btn" href="/tools/${encodeURIComponent(listing.slug)}/safety">Safety report</a>
</div></div>
</section>`;
}

function compareCheckRowsHtml(a: Listing, b: Listing): string {
  const byId = (listing: Listing) =>
    new Map((listing.trust?.checks ?? []).filter((c) => c.status !== 'skip').map((c) => [c.id, c]));
  const aMap = byId(a);
  const bMap = byId(b);
  const ids = [...new Set([...aMap.keys(), ...bMap.keys()])];
  if (!ids.length) {
    return `<li class="unknown"><i></i><div><strong>Not checked yet</strong><span>Scores appear after the first scan.</span></div></li>`;
  }
  return ids
    .map((id) => {
      const left = aMap.get(id);
      const right = bMap.get(id);
      const title = CHECK_TITLES[id as keyof typeof CHECK_TITLES] || id;
      const worst =
        left?.status === 'fail' || right?.status === 'fail'
          ? 'fail'
          : left?.status === 'warn' || right?.status === 'warn'
            ? 'warn'
            : left?.status === 'pass' && right?.status === 'pass'
              ? 'pass'
              : 'unknown';
      const leftText = left
        ? stripEmDashes(displayCheckSummary(left))
        : 'No result stored.';
      const rightText = right
        ? stripEmDashes(displayCheckSummary(right))
        : 'No result stored.';
      return `<li class="${worst}"><i></i><div><strong>${escapeHtml(stripEmDashes(title))}</strong><span><b>${escapeHtml(a.name)}:</b> ${escapeHtml(leftText)} · <b>${escapeHtml(b.name)}:</b> ${escapeHtml(rightText)}</span></div></li>`;
    })
    .join('');
}

/** `detailHtml` may include trusted internal <a> tags; text must already be escaped. */
function permissionHubRowHtml(listing: Listing, detailHtml: string): string {
  const ty = toolTypeForListing(listing);
  const t = listing.trust?.trust.score;
  const s = listing.trust?.security.score;
  const hay = `${listing.name} ${listing.description} ${detailHtml.replace(/<[^>]+>/g, ' ')}`.toLowerCase();
  return `<li class="${ty}" data-ty="${ty}" data-h="${escapeHtml(hay)}"><a href="${toolSafetyPath(listing.slug)}"><i></i><div class="sn"><strong>${escapeHtml(listing.name)}</strong><span>${detailHtml}</span></div><span class="chip">${escapeHtml(toolTypeLabel(ty))}</span>${statusPillHtml(listing)}<dl><div><dt>Security</dt><dd>${s == null ? 'n/a' : Math.round(s)}</dd></div><div><dt>Trust</dt><dd>${t == null ? 'n/a' : Math.round(t)}</dd></div></dl></a></li>`;
}

function useCaseTilesHtml(listings: Listing[]): string {
  const ranked = sortByTrustScore(listings);
  return ranked
    .map((l, i) => {
      const rank = i + 1;
      const ty = toolTypeForListing(l);
      const t = l.trust?.trust.score;
      const s = l.trust?.security.score;
      const top3 = i < 3 ? ' t3' : '';
      return `<article class="tile me tt ${ty}${top3}" data-ty="${ty}"><div class="top"><div class="hd"><span class="rk">#${rank}</span><h3><a class="open" href="${toolSafetyPath(l.slug)}">${escapeHtml(l.name)}</a></h3></div><div class="slab" style="--v:${t == null ? 0 : Math.round(t)}"><span>Trust</span><b>${t == null ? 'n/a' : Math.round(t)}</b></div></div><p class="ds">${escapeHtml(stripEmDashes(l.description || ''))}</p><div class="btm"><dl class="nums"><div><dt>Security</dt><dd>${s == null ? 'n/a' : Math.round(s)}</dd></div><div><dt>Trust</dt><dd>${t == null ? 'n/a' : Math.round(t)}</dd></div></dl><div class="ft">${statusPillHtml(l)}</div></div></article>`;
    })
    .join('');
}

/** Short FAQ-style answer page at /is-<slug>-safe (real scores + evidence only). */
export function renderIsSafePage(origin: string, listing: Listing, pool: Listing[]): string {
  const answer = safetyAnswerSentence(listing);
  const path = isSafePath(listing.slug);
  void isIsSafeIndexable; // shared gate - always consolidate (noindex + canonical → safety)
  const report = listing.trust;
  const type = toolTypeForListing(listing);
  const letter = escapeHtml((listing.name.trim().charAt(0) || '?').toUpperCase());
  const trust = report?.trust.score;
  const sec = report?.security.score;
  const trustDisp = trust == null ? 'n/a' : String(Math.round(trust));
  const secDisp = sec == null ? 'n/a' : String(Math.round(sec));
  const trustV = trust == null ? 0 : Math.round(trust);
  const secV = sec == null ? 0 : Math.round(sec);
  const covPct = report?.coverage == null ? 0 : Math.round(report.coverage);
  const checked = formatHumanDate(report?.checkedAt);
  const findings = whatWeFoundListHtml(listing);
  // Only link compare URLs that the worker will serve (allowed pair set).
  const comparePeers = pool.length
    ? allowedComparePeersForListing(listing, pool, 6)
    : [];
  const similarCards = comparePeers
    .map((l) => {
      const ty = toolTypeForListing(l);
      const t = l.trust?.trust.score;
      const s = l.trust?.security.score;
      return `<article class="tile me tt ${ty}" data-ty="${ty}"><div class="top"><div class="hd"><span class="rk">${escapeHtml(toolTypeLabel(ty))}</span><h3><a class="open" href="${escapeHtml(comparePath(listing.slug, l.slug))}">${escapeHtml(listing.name)} vs ${escapeHtml(l.name)}</a></h3></div><div class="slab" style="--v:${t == null ? 0 : Math.round(t)}"><span>Trust</span><b>${t == null ? 'n/a' : Math.round(t)}</b></div></div><p class="ds">${escapeHtml(stripEmDashes(l.description || ''))}</p><div class="btm"><dl class="nums"><div><dt>Security</dt><dd>${s == null ? 'n/a' : Math.round(s)}</dd></div><div><dt>Trust</dt><dd>${t == null ? 'n/a' : Math.round(t)}</dd></div></dl><div class="ft">${statusPillHtml(l)}</div></div></article>`;
    })
    .join('');
  const compareSection = similarCards
    ? `<section class="alts"><div class="sh"><div><h2>Compare with similar tools</h2><p>Allowed same-category pairs with check-level differences</p></div><a class="lk" href="/alternatives/${encodeURIComponent(listing.slug)}">See alternatives <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8H13M9 4 13 8 9 12"></path></svg></a></div><div class="g3t">${similarCards}</div></section>`
    : `<section class="alts"><div class="sh"><div><h2>Compare with similar tools</h2><p>No indexable comparison pairs for this listing yet.</p></div><a class="lk" href="/alternatives/${encodeURIComponent(listing.slug)}">See alternatives <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8H13M9 4 13 8 9 12"></path></svg></a></div></section>`;
  const body = `
<a class="bk" href="${toolSafetyPath(listing.slug)}"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>${escapeHtml(listing.name)}</a>
<section class="lh"><div class="ld"><div class="ib ${type}" aria-hidden="true">${letter}</div><div class="lt"><p class="eye">IS IT SAFE?</p><h1>Is ${escapeHtml(listing.name)} safe?</h1><p class="sub">${escapeHtml(stripEmDashes(answer))}</p>
<div class="tb2"><a class="btn bl" href="/tools/${encodeURIComponent(listing.slug)}/safety">View safety report</a><a class="btn" href="/alternatives/${encodeURIComponent(listing.slug)}">Alternatives</a></div>
</div></div>
<dl class="strip"><div><dt>Type</dt><dd>${escapeHtml(toolTypeLabel(type))}</dd></div><div><dt>Coverage</dt><dd>${covPct}%</dd></div><div><dt>Last checked</dt><dd>${escapeHtml(checked)}</dd></div><div><dt>Security</dt><dd>${escapeHtml(secDisp)}</dd></div><div><dt>Trust</dt><dd>${escapeHtml(trustDisp)}</dd></div></dl></section>
<div class="l2"><section class="wd2 ws" aria-label="Scores"><div class="rgs"><div class="rb"><div class="slab ${type}" style="--v:${trustV}"><span>Trust</span><b>${escapeHtml(trustDisp)}</b></div>${statusPillHtml(listing)}</div><div class="rb"><div class="slab sc${sec == null ? ' none' : ''}" style="--v:${secV}"><span>Security</span><b>${escapeHtml(secDisp)}</b></div>${statusPillHtml(listing)}</div></div><div class="cov "><div class="covh"><span>Evidence</span><b>${covPct}% coverage</b></div><div class="bar" role="img" aria-label="Evidence coverage ${covPct} percent."><i style="width:${covPct}%"></i><u></u></div></div></section>
<section class="wd2 wf"><div class="wh"><h2>What we found</h2><p>${((report?.checks ?? []).length || 13)} ${checkWord((report?.checks ?? []).length || 13)}</p></div><ul class="ls f3">${findings || '<li class="unknown"><i></i><div><strong>Not checked yet</strong><span>Scores appear after the first scan.</span></div></li>'}</ul><a class="btn bl big" href="/tools/${encodeURIComponent(listing.slug)}/safety">View safety report</a></section></div>
${compareSection}
`;
  const base = origin.replace(/\/$/, '');
  const toolsListings = [listing, ...comparePeers, ...pool.slice(0, 24)];
  const safetyPath = `/tools/${listing.slug}/safety`;
  // Distinct from the shared safetyAnswerSentence used on /tools/.../safety.
  const isSafeDescription = `${listing.name}: AIskimo check-level findings for install decisions. ${report?.labelText ?? 'Not checked'}. See the full safety report for methodology.`;
  return layout({
    title: `Is ${listing.name} safe? | AIskimo`,
    description: stripEmDashes(isSafeDescription),
    path,
    origin,
    body,
    active: 'listing',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    toolsBootstrap: toolsBootstrapScript(toolsPayloadFromListings(toolsListings, { lite: true }), {
      lazySlugs: toolsListings.map((l) => l.slug),
    }),
    noindex: true,
    machineReadable: false,
    canonicalPath: safetyPath,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: listing.name, path: `${toolSafetyPath(listing.slug)}` },
      { name: `Is ${listing.name} safe?`, path },
    ],
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: `Is ${listing.name} safe?`,
            acceptedAnswer: { '@type': 'Answer', text: stripEmDashes(answer) },
          },
          {
            '@type': 'Question',
            name: `What is the AIskimo label for ${listing.name}?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `${listing.name} currently rates ${report?.labelText ?? 'Not checked'} on AIskimo.`,
            },
          },
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: `Is ${listing.name} safe?`,
        url: `${base}${path}`,
        description: stripEmDashes(answer),
      },
    ],
  });
}

/** Side-by-side compare page from real scores only. */

export function renderComparePage(
  origin: string,
  a: Listing,
  b: Listing,
  pool: Listing[] = [],
): string {
  const path = comparePath(a.slug, b.slug);
  const indexable =
    isCompareIndexable(a, b) && (pool.length === 0 || isAllowedComparePair(a, b, pool));
  const shared = a.categories.filter((c) => b.categories.includes(c));

  const sharedNames = shared.map((c) => categoryDisplayName(c)).join(', ');
  const moreCompares = (pool.length ? allowedComparePeersForListing(a, pool, 4) : [])

    .filter((p) => p.slug !== b.slug)
    .slice(0, 3);
  const moreTiles = moreCompares
    .map((p) => {
      const ty = toolTypeForListing(p);
      const t = p.trust?.trust.score;
      const s = p.trust?.security.score;
      return `<article class="tile me tt ${ty}" data-ty="${ty}"><div class="top"><div class="hd"><span class="rk">${escapeHtml(toolTypeLabel(ty))}</span><h3><a class="open" href="${escapeHtml(comparePath(a.slug, p.slug))}">${escapeHtml(a.name)} vs ${escapeHtml(p.name)}</a></h3></div><div class="slab" style="--v:${t == null ? 0 : Math.round(t)}"><span>Trust</span><b>${t == null ? 'n/a' : Math.round(t)}</b></div></div><p class="ds">${escapeHtml(stripEmDashes(p.description || ''))}</p><div class="btm"><dl class="nums"><div><dt>Security</dt><dd>${s == null ? 'n/a' : Math.round(s)}</dd></div><div><dt>Trust</dt><dd>${t == null ? 'n/a' : Math.round(t)}</dd></div></dl><div class="ft">${statusPillHtml(p)}</div></div></article>`;
    })
    .join('');

  const checkCount = new Set([
    ...(a.trust?.checks ?? []).map((c) => c.id),
    ...(b.trust?.checks ?? []).map((c) => c.id),
  ]).size;

  const body = `
<a class="bk" href="${toolSafetyPath(a.slug)}"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>${escapeHtml(a.name)}</a>
<header class="tp"><div><p class="eye">COMPARE</p><h1>${escapeHtml(a.name)} vs ${escapeHtml(b.name)}</h1><p class="sub">${
    shared.length
      ? `Shared categories: ${escapeHtml(sharedNames)}. Security and Trust scores from the same automated checks.`
      : 'Compared because they share kind or category signals. Security and Trust scores from the same automated checks.'
  }</p>
<div class="tb2"><a class="btn bl" href="/alternatives/${encodeURIComponent(a.slug)}">Alternatives to ${escapeHtml(a.name)}</a><a class="btn" href="/alternatives/${encodeURIComponent(b.slug)}">Alternatives to ${escapeHtml(b.name)}</a></div>
</div></header>
<div class="s2">${compareSummaryCardHtml(a)}${compareSummaryCardHtml(b)}</div>
<section class="wd2 wf" style="margin-top:16px"><div class="wh"><h2>Check by check</h2><p>${checkCount} ${checkWord(checkCount)}</p></div><ul class="ls f3">${compareCheckRowsHtml(a, b)}</ul></section>
${
  moreTiles
    ? `<section class="alts"><div class="sh"><div><h2>Related comparisons</h2><p>More peers for ${escapeHtml(a.name)}</p></div></div><div class="g3t">${moreTiles}</div></section>`
    : ''
}
`;
  const toolsListings = [a, b, ...moreCompares, ...pool.slice(0, 16)];
  return layout({
    title: `${a.name} vs ${b.name} security comparison | AIskimo`,
    description: `Compare ${a.name} and ${b.name} on AIskimo Security Score and Trust Score.`,
    path,
    origin,
    body,
    active: 'home',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    toolsBootstrap: toolsBootstrapScript(toolsPayloadFromListings(toolsListings, { lite: true }), {
      lazySlugs: toolsListings.map((l) => l.slug),
    }),
    noindex: !indexable,
    machineReadable: false,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: a.name, path: `${toolSafetyPath(a.slug)}` },
      { name: `vs ${b.name}`, path },
    ],
    jsonLd: itemListJsonLd(origin, `${a.name} vs ${b.name}`, path, [a, b]),
  });
}

export function renderCategoryPermissionsPage(
  origin: string,
  category: string,
  pool: Listing[],
  opts?: { page?: number; pageSize?: number },
): string {
  const page = opts?.page ?? 1;
  const pageSize = opts?.pageSize ?? DIRECTORY_PAGE_SIZE;
  const path = categoryPermissionsPath(category, page);
  const display = categoryDisplayName(category);
  const attr = categoryAttributiveName(category);
  const allRows = listingsWithPermissionEvidence(pool)
    .filter((l) => l.categories.includes(category))
    .sort((x, y) => (y.trust?.security.score ?? -1) - (x.trust?.security.score ?? -1));
  const indexable = isCategoryPermissionsIndexable(category, pool);
  const total = allRows.length;
  const rows = paginateSlice(allRows, page, pageSize);
  const n = total;
  const listingWord = n === 1 ? 'listing' : 'listings';
  const tagLinks = [
    ...new Set(allRows.flatMap((l) => permissionTagsForListing(l))),
  ]
    .filter((tag) => isPermissionTagIndexable(tag, pool))
    .slice(0, 12)
    .map((tag) => `<a href="${escapeHtml(permissionTagPath(tag))}">${escapeHtml(tag)}</a>`)
    .join(' · ');
  const list = rows
    .map((l) => {
      const check = l.trust?.checks?.find((c) => c.id === 'permissions');
      const tags = permissionTagsForListing(l);

      const tagText = tags.length ? ` Tags: ${tags.join(', ')}.` : '';
      const detail = `${escapeHtml(check?.status || 'unknown')}: ${escapeHtml(stripEmDashes(check?.summary || 'No summary.'))}${escapeHtml(tagText)}`;
      return permissionHubRowHtml(l, detail);

    })
    .join('');
  const body = `
<a class="bk" href="/category/${encodeURIComponent(category)}"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>${escapeHtml(display)}</a>
<header class="tp"><div><p class="eye">PERMISSIONS</p><h1>${escapeHtml(attr)} permissions</h1><p class="sub">${n.toLocaleString('en-US')} ${escapeHtml(attr)} ${listingWord} with permission-check evidence, ranked by Security Score.</p>
<div class="tb2"><a class="btn bl" href="/category/${encodeURIComponent(category)}">Back to ${escapeHtml(display)}</a></div>
</div></header>
${tagLinks ? `<p class="nt2">Related tags: ${tagLinks}</p>` : ''}
<p class="cnt" aria-live="polite">${n.toLocaleString('en-US')} ${listingWord}</p>
<ul class="card srl">${list || '<li class="nt2" style="padding:18px">No permission evidence in this category yet.</li>'}</ul>
${paginationNav({
  page,
  total,
  pageSize,
  hrefForPage: (p) => categoryPermissionsPath(category, p),
})}
`;
  return layout({
    title: `${attr} permissions | AIskimo`,
    description: `Permission and least-privilege findings for ${display} on AIskimo.`,
    path,
    origin,
    body,
    active: category === 'mcp' ? 'mcp' : 'home',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    toolsBootstrap: rows.length
      ? toolsBootstrapScript(toolsPayloadFromListings(rows.slice(0, 48), { lite: true }), {
          lazySlugs: rows.slice(0, 48).map((l) => l.slug),
        })
      : undefined,
    noindex: !indexable || page > 1,
    machineReadable: false,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: display, path: `/category/${category}` },
      { name: 'Permissions', path: categoryPermissionsPath(category, 1) },
      ...(page > 1 ? [{ name: `Page ${page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, `${attr} permissions`, path, rows),
  });
}

export function renderPermissionTagPage(
  origin: string,
  tag: string,
  pool: Listing[],
  opts?: { page?: number; pageSize?: number },
): string {
  const page = opts?.page ?? 1;
  const pageSize = opts?.pageSize ?? DIRECTORY_PAGE_SIZE;
  const path = permissionTagPath(tag, page);
  const allRows = listingsForPermissionTag(pool, tag).sort(
    (x, y) => (y.trust?.security.score ?? -1) - (x.trust?.security.score ?? -1),
  );
  const indexable = isPermissionTagIndexable(tag, pool);
  const total = allRows.length;
  const rows = paginateSlice(allRows, page, pageSize);
  const n = total;
  const listingWord = n === 1 ? 'listing' : 'listings';
  const catLinks = [
    ...new Set(allRows.flatMap((l) => l.categories)),
  ]
    .filter((c) => isCategoryPermissionsIndexable(c, pool))
    .slice(0, 8)
    .map(
      (c) =>
        `<a href="${escapeHtml(categoryPermissionsPath(c))}">${escapeHtml(categoryDisplayName(c))}</a>`,
    )
    .join(' · ');
  const list = rows
    .map((l) => {
      const cats = l.categories
        .slice(0, 3)
        .map((c) => categoryDisplayName(c))
        .join(', ');

      const detail = cats
        ? escapeHtml(`Permission evidence mentions ${tag}. Categories: ${cats}.`)
        : escapeHtml(`Permission evidence mentions ${tag}.`);
      return permissionHubRowHtml(l, detail);

    })
    .join('');
  const body = `
<a class="bk" href="/category/mcp/permissions"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>Permissions</a>
<header class="tp"><div><p class="eye">PERMISSION TAG</p><h1>Tools mentioning ${escapeHtml(tag)}</h1><p class="sub">${n.toLocaleString('en-US')} ${listingWord} whose permission checks reference ${escapeHtml(tag)}, ranked by Security Score.</p></div></header>
${catLinks ? `<p class="nt2">Category hubs: ${catLinks}</p>` : ''}
<p class="cnt" aria-live="polite">${n.toLocaleString('en-US')} ${listingWord}</p>
<ul class="card srl">${list || '<li class="nt2" style="padding:18px">No listings with this permission tag yet.</li>'}</ul>
${paginationNav({
  page,
  total,
  pageSize,
  hrefForPage: (p) => permissionTagPath(tag, p),
})}
`;
  return layout({
    title: `AI tools with ${tag} permissions | AIskimo`,
    description: `AIskimo listings whose permission checks reference ${tag}.`,
    path,
    origin,
    body,
    active: 'home',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    toolsBootstrap: rows.length
      ? toolsBootstrapScript(toolsPayloadFromListings(rows.slice(0, 48), { lite: true }), {
          lazySlugs: rows.slice(0, 48).map((l) => l.slug),
        })
      : undefined,
    noindex: !indexable || page > 1,
    machineReadable: false,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Permissions', path: '/category/mcp/permissions' },
      { name: tag, path: permissionTagPath(tag, 1) },
      ...(page > 1 ? [{ name: `Page ${page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, `Permission: ${tag}`, path, rows),
  });
}

export function renderAlternatives(
  origin: string,
  listing: Listing,
  pool: Listing[],
  opts?: { noindex?: boolean },
): string {
  const alts = displayedAlternatives(listing, pool);
  const path = `/alternatives/${listing.slug}`;
  const noindex = opts?.noindex ?? !isAlternativesIndexable(listing, pool);
  const tiles = useCaseTilesHtml(alts);
  const body = `

<a class="bk" href="${toolSafetyPath(listing.slug)}"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>${escapeHtml(listing.name)}</a>
<header class="tp"><div><p class="eye">ALTERNATIVES</p><h1>Alternatives to ${escapeHtml(listing.name)}</h1><p class="sub">${alts.length.toLocaleString('en-US')} comparable ${alts.length === 1 ? 'tool' : 'tools'}, ranked by Trust Score, then Security Score. Tools with limited evidence come last.</p>
<div class="tb2"><a class="btn bl" href="${toolSafetyPath(listing.slug)}">Back to ${escapeHtml(listing.name)}</a><a class="btn" href="${escapeHtml(isSafePath(listing.slug))}">Is ${escapeHtml(listing.name)} safe?</a></div>
</div></header>
${typeFilterPills()}
<p class="cnt" data-cnt aria-live="polite">${alts.length.toLocaleString('en-US')} ${alts.length === 1 ? 'listing' : 'listings'}</p>
<div class="ug">${tiles || '<p class="nt2">No alternatives yet.</p>'}</div>
`;

  return layout({
    title: `Alternatives to ${listing.name} compared on security | AIskimo`,
    description: `AI tools and MCP servers comparable to ${listing.name}, ranked by explainable Security and Trust scores on AIskimo.`,
    path,
    origin,
    body,
    active: 'home',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    toolsBootstrap: alts.length
      ? toolsBootstrapScript(toolsPayloadFromListings([listing, ...alts], { lite: true }), {
          lazySlugs: [listing, ...alts].map((l) => l.slug),
        })
      : undefined,
    noindex,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: listing.name, path: `${toolSafetyPath(listing.slug)}` },
      { name: 'Alternatives', path },
    ],
    jsonLd: itemListJsonLd(origin, `Alternatives to ${listing.name}`, path, alts),
  });
}

export function renderCategory(
  origin: string,
  category: string,
  listings: Listing[],
  opts?: { noindex?: boolean; page?: number; total?: number; pageSize?: number },
): string {
  const page = opts?.page ?? 1;
  const pageSize = opts?.pageSize ?? DIRECTORY_PAGE_SIZE;
  const total = opts?.total ?? listings.length;
  const display = categoryDisplayName(category);
  const path = categoryPath(category, page);
  const pages = totalPages(total, pageSize);
  const active: NavActive = category === 'mcp' ? 'mcp' : 'home';
  const rankOffset = (page - 1) * pageSize;
  const ranked = sortByTrustScore(listings);
  const tiles = ranked
    .map((l, i) => {
      const rank = rankOffset + i + 1;
      const ty = toolTypeForListing(l);
      const t = l.trust?.trust.score;
      const s = l.trust?.security.score;
      const top3 = page === 1 && i < 3 ? ' t3' : '';
      return `<article class="tile me tt ${ty}${top3}" data-ty="${ty}"><div class="top"><div class="hd"><span class="rk">#${rank}</span><h3><a class="open" href="${toolSafetyPath(l.slug)}">${escapeHtml(l.name)}</a></h3></div><div class="slab" style="--v:${t == null ? 0 : Math.round(t)}"><span>Trust</span><b>${t == null ? 'n/a' : Math.round(t)}</b></div></div><p class="ds">${escapeHtml(stripEmDashes(l.description || ''))}</p><div class="btm"><dl class="nums"><div><dt>Security</dt><dd>${s == null ? 'n/a' : Math.round(s)}</dd></div><div><dt>Trust</dt><dd>${t == null ? 'n/a' : Math.round(t)}</dd></div></dl><div class="ft">${statusPillHtml(l)}</div></div></article>`;
    })
    .join('');
  const range = pageRangeCount(page, pageSize, ranked.length, total);
  const permHub =
    page <= 1
      ? `<p class="nt2"><a href="${escapeHtml(categoryPermissionsPath(category))}">${escapeHtml(display)} permissions hub</a> - scanned listings with known permission evidence.</p>`
      : '';
  const body = `
<a class="bk" href="/directory"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>Directory</a>
<header class="tp"><div><p class="eye">CATEGORY</p><h1>${escapeHtml(display)}</h1><p class="sub">${total.toLocaleString('en-US')} listings in this category, ranked by Trust Score, then Security Score. Tools with limited evidence come last.${pages > 1 ? ` Page ${page} of ${pages}.` : ''}</p></div></header>

${permHub}

${typeFilterPills()}
<p class="cnt" data-cnt aria-live="polite">${escapeHtml(range)}</p>
<div class="ug">${tiles || '<p class="nt2">No tools in this category yet.</p>'}</div>
${paginationNav({
  page,
  total,
  pageSize,
  hrefForPage: (p) => categoryPath(category, p),
})}
`;
  const empty = total === 0;
  return layout({
    title:
      page <= 1 ? `${display} AI tools | AIskimo` : `${display} AI tools, page ${page} | AIskimo`,
    description: `AIskimo directory: ${display}. AI tools with Security and Trust scores.`,
    path,
    origin,
    body,
    active,
    noindex: opts?.noindex || empty,
    machineReadable: !empty && !opts?.noindex && page <= 1,
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      { name: display, path: categoryPath(category, 1) },
      ...(page > 1 ? [{ name: `Page ${page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, display, path, ranked),
  });
}

export function renderBuiltWith(
  origin: string,
  tool: string,
  listings: Listing[],
  opts?: { page?: number; total?: number; pageSize?: number },
): string {
  const page = opts?.page ?? 1;
  const pageSize = opts?.pageSize ?? BUILT_WITH_PAGE_SIZE;
  const total = opts?.total ?? listings.length;
  const pages = totalPages(total, pageSize);
  const empty = total === 0;
  const path = builtWithPath(tool, page);
  const body = `
    ${masthead({
      kicker: 'Built with · AIskimo',
      title: `Built with ${tool}`,
      lede: `Listings that declare ${escapeHtml(tool)} in their stack, with AIskimo scores.${pages > 1 ? ` Page ${page} of ${pages}.` : ''}`,
    })}
    <section class="section">
      <h2>Listings built with ${escapeHtml(tool)}</h2>
      <div style="margin-top:16px">${mosaicGrid(listings, origin, (page - 1) * pageSize, 'list')}</div>
    </section>
    ${paginationNav({
      page,
      total,
      pageSize,
      hrefForPage: (p) => builtWithPath(tool, p),
    })}
  `;
  return layout({
    title:
      page <= 1
        ? `Built with ${tool} | AIskimo`
        : `Built with ${tool}, page ${page} | AIskimo`,
    description: `AI tools and agents built with ${tool}, scored by AIskimo.`,
    path,
    origin,
    body,
    active: 'home',
    noindex: empty,
    machineReadable: !empty && page <= 1,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: `Built with ${tool}`, path: builtWithPath(tool, 1) },
      ...(page > 1 ? [{ name: `Page ${page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, `Built with ${tool}`, path, listings),
  });
}

export function renderMethodology(
  origin: string,
  section?: 'security' | 'trust' | 'changelog' | 'all',
): string {
  const focus = section ?? 'all';
  // Design v4 how-scoring-works page is the primary methodology surface.
  // Sub-routes keep a short machine-readable digest for crawlers that already link them.
  const body =
    focus === 'all'
      ? METHODOLOGY_BODY
      : `<a class="bk" href="/methodology"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>How scoring works</a>
<header class="tp"><div><p class="eye">METHODOLOGY V${escapeHtml(METHODOLOGY.version)}</p><h1>${
          focus === 'security'
            ? 'Security Score'
            : focus === 'trust'
              ? 'Trust Score'
              : 'Changelog'
        }</h1><p class="sub">${escapeHtml(METHODOLOGY.intro)}</p></div></header>
<section class="lim"><h2>${
          focus === 'changelog' ? 'Changelog' : 'Details'
        }</h2><ul>${(
          focus === 'changelog'
            ? [
                'v0.5.0: Missing privacy/disclosure/headers and archived-alone are WARN; High concern requires a serious FAIL.',
                'v0.4.0: Incomplete checks soft-cap Trust (max 90); low coverage is Limited evidence.',
                'v0.3.0: Trust capped by coverage and discounted for Security WARN/FAIL.',
                'v0.2.0: Suppress old-methodology scores until rescan.',
                'v0.1.0: S1-S7 / T1-T6 weights, Unknown status, coverage gates, Strong/Good/Caution labels.',
              ]
            : METHODOLOGY.scoringRules
        )
          .map((r) => `<li>${escapeHtml(r)}</li>`)
          .join('')}</ul></section>`;

  const path =
    focus === 'security'
      ? '/methodology/security-score'
      : focus === 'trust'
        ? '/methodology/trust-score'
        : focus === 'changelog'
          ? '/methodology/changelog'
          : '/methodology';
  const title =
    focus === 'security'
      ? 'Security Score methodology | AIskimo'
      : focus === 'trust'
        ? 'Trust Score methodology | AIskimo'
        : focus === 'changelog'
          ? 'Methodology changelog | AIskimo'
          : 'How scoring works | AIskimo';
  const description =
    focus === 'security'
      ? 'How AIskimo calculates the Security Score: weights, evidence, and what S1-S7 do not cover.'
      : focus === 'trust'
        ? 'How AIskimo calculates the Trust Score: privacy, retention, training, and transparency checks.'
        : focus === 'changelog'
          ? 'Changelog for AIskimo Security Score and Trust Score methodology versions.'
          : 'How AIskimo calculates Security Score and Trust Score. Weights, evidence, and what is not checked.';

  return layout({
    title,
    description,
    path,
    origin,
    body,
    active: 'methodology',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Methodology', path: '/methodology' },
      ...(focus !== 'all'
        ? [{ name: title.replace(' | AIskimo', ''), path }]
        : []),
    ],
  });
}

export function renderPrivacy(origin: string): string {
  const body = `
    ${masthead({
      kicker: 'Privacy · AI×CYBER',
      title: 'Privacy',
      lede: 'AIskimo is an AI×CYBER product. This page describes what the Trust Index collects to operate scores, APIs, and human follow-up. It is not a general AI×CYBER corporate policy for every product.',
    })}
    <section class="section">
      <h2>Who we are</h2>
      <p class="lead">AIskimo is operated by AI×CYBER. Contact: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> · <a href="${COMPANY_URL}">${COMPANY_URL}</a>.</p>
    </section>
    <section class="section">
      <h2>What we collect</h2>
      <ul class="limitations">
        <li><strong>Listing submissions</strong>: name, public URL, description, optional GitHub/MCP links, categories, and related public metadata you provide.</li>
        <li><strong>Automated check evidence</strong>: content and signals fetched from public pages, public APIs, and public repositories during Security/Trust scans (stored with each scan).</li>
        <li><strong>Deeper-review leads</strong>: name, email, optional company/message, listing reference, source, and recorded consent when you ask for a human AI×CYBER review.</li>
        <li><strong>Operational logs</strong>: request path, status, coarse audience class, and a salted hash of connecting IP for abuse resistance. We do not sell personal data.</li>
        <li><strong>Optional analytics</strong>: Cloudflare Workers Analytics Engine may receive sampled request metrics (path, status, audience). Writes are sampled to stay within Cloudflare’s free allowance.</li>
      </ul>
    </section>
    <section class="section">
      <h2>What we do not do with your data</h2>
      <ul class="limitations">
        <li>We do not use Trust Index submissions or review-lead content to train foundation models.</li>
        <li>We do not send automated marketing email from this app. Follow-up on review leads is manual from ${CONTACT_EMAIL}.</li>
        <li>We do not publish review-lead forms; disputes and leads are stored privately.</li>
      </ul>
    </section>
    <section class="section">
      <h2>Public by design</h2>
      <p class="lead">Published listings, scores, and check evidence are intended to be public (HTML, JSON, Markdown, MCP, llms.txt). Do not submit secrets, credentials, or personal data about other people in public listing fields.</p>
    </section>
    <section class="section">
      <h2>Retention</h2>
      <p class="muted" style="font-style:normal">Deeper-review leads are retained for up to <strong>12 months</strong>, then deleted automatically. Listing rows and scan evidence may be kept while a listing remains in the index (including pending/rejected states needed for moderation). Archive copies of the legacy agent network are read-only historical records.</p>
    </section>
    <section class="section">
      <h2>Requests</h2>
      <p class="muted" style="font-style:normal">Privacy questions, access, correction, or deletion requests for personal data we hold (for example a review-lead email): write to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. We will respond from that address. This page is operational guidance for AIskimo; it is not legal advice.</p>
    </section>
  `;
  return layout({
    title: 'Privacy · AIskimo',
    description: 'Privacy information for AIskimo, an AI×CYBER product. Contact hello@aixcyber.com.',
    path: '/privacy',
    origin,
    body,
    active: 'privacy',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Privacy', path: '/privacy' },
    ],
  });
}

export function renderSubmit(origin: string): string {
  return layout({
    title: 'Submit a listing | AIskimo',
    description: 'Submit an AI tool, agent or MCP server for Security and Trust scoring on AIskimo.',
    path: '/submit',
    origin,
    body: SUBMIT_BODY,
    active: 'submit',
    noindex: true,
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Submit', path: '/submit' },
    ],
  });
}

/**
 * Temporary /advertise page (v6): submit-page layout, slot prices from START-HERE,
 * and the review-leads form with source/topic sponsorship. /pricing is not designed yet.
 */
export function renderAdvertise(origin: string): string {
  const body = `
<a class="bk" href="/"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>Home</a>
<header class="tp"><div><p class="eye">SPONSORSHIP</p><h1>Advertise on AIskimo</h1><p class="sub">Paid spots sit outside the Trust Score ranking. Only tools with a current deep review and no open critical findings can buy a slot. This page is temporary until /advertise and /pricing are designed.</p></div></header>
<section class="wd2"><div class="wh"><h2>Slot prices</h2><p>From the approved v6 handoff</p></div>
<table class="card" style="width:100%;border-collapse:collapse">
<thead><tr><th scope="col" style="text-align:left;padding:12px">Spot</th><th scope="col" style="text-align:left;padding:12px">Where</th><th scope="col" style="text-align:left;padding:12px">Price</th></tr></thead>
<tbody>
<tr><td style="padding:12px">Front Row</td><td style="padding:12px">Homepage, between search and Featured tools</td><td style="padding:12px">Weekly auction from US$10</td></tr>
<tr><td style="padding:12px">Sponsored row</td><td style="padding:12px">Under the Front Row, up to 6 cards</td><td style="padding:12px">US$5 a week each</td></tr>
<tr><td style="padding:12px">Category sponsor</td><td style="padding:12px">Homepage type filter and use-case pages</td><td style="padding:12px">US$3 a week per category</td></tr>
<tr><td style="padding:12px">AI stats sponsor</td><td style="padding:12px">Last line of the blue AI visits widget</td><td style="padding:12px">US$10 a week</td></tr>
<tr><td style="padding:12px">Search sponsor</td><td style="padding:12px">Above search results</td><td style="padding:12px">US$3 a week per category</td></tr>
</tbody></table>
<p class="nt2" style="margin-top:14px">Links use <code>rel="sponsored noopener"</code>. Empty slots always say “Your tool here” and point here.</p>
</section>
<section class="wd2" id="contact"><div class="wh"><h2>Ask about a sponsorship</h2><p>Stored as a review lead with topic sponsorship. Follow-up is manual from ${CONTACT_EMAIL}.</p></div>
<form class="frm" method="post" action="/api/trust/review-leads">
<input type="hidden" name="source" value="sponsorship" />
<input type="hidden" name="topic" value="sponsorship" />
<label class="hp" aria-hidden="true" style="position:absolute;left:-9999px;height:1px;width:1px;overflow:hidden">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
<label>Name<input type="text" name="name" autocomplete="name" required minlength="2" /></label>
<label>Email<input type="email" name="email" autocomplete="email" required /></label>
<label class="wd">Tool URL<input type="url" name="url" placeholder="https://" /></label>
<label class="wd">Message<textarea name="message" required placeholder="Which slot, and for which listing?"></textarea></label>
<label class="wd ck"><input type="checkbox" name="consent" value="yes" required /><span>I agree that AIskimo and AI×CYBER may store my contact details and message to follow up on this sponsorship request.</span></label>
<div class="wd fb"><button class="btn bl" type="submit">Contact us</button><p>We'll follow up from ${CONTACT_EMAIL}. No automated emails.</p></div>
</form>
</section>`;
  return layout({
    title: 'Advertise | AIskimo',
    description:
      'Temporary AIskimo advertise page: paid spot prices and a sponsorship enquiry form.',
    path: '/advertise',
    origin,
    body,
    active: 'home',
    noindex: true,
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Advertise', path: '/advertise' },
    ],
  });
}

export function renderNotFound(origin: string, path: string): string {
  return layout({
    title: 'Page not found | AIskimo',
    description: 'This page has moved, or it never existed on AIskimo.',
    path,
    origin,
    body: NOT_FOUND_BODY,
    active: 'home',
    noindex: true,
    machineReadable: false,
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
  });
}

const BADGE_LABEL_FILL: Record<string, string> = {
  strong: '#1E4FC0',
  good: '#2F6BE8',
  caution: '#B86A0A',
};

/** Embeddable HTML that shows the badge and links back to the listing. */
export function badgeEmbedSnippet(origin: string, slug: string, name?: string): string {
  const base = origin.replace(/\/$/, '');
  const alt = name ? `${name} on AIskimo` : 'AIskimo Trust score';
  return `<a href="${toolSafetyUrl(base, slug)}"><img src="${base}/badge/${encodeURIComponent(slug)}.svg" alt="${alt}" width="220" height="48"></a>`;
}

export function renderBadgeSvg(listing: Listing, origin = 'https://aiskimo.com'): string {
  const tru = listing.trust?.trust.score;
  const trustDisp = tru == null ? 'n/a' : String(Math.round(tru));
  const name = listing.name.slice(0, 22);
  const label = listing.trust?.labelText ?? 'Checked';
  const fill = BADGE_LABEL_FILL[listing.trust?.label ?? ''] ?? '#1E4FC0';
  const href = `${toolSafetyUrl(origin, listing.slug)}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="220" height="48" viewBox="0 0 220 48" role="img">
  <title>${escapeHtml(label)} · Trust ${escapeHtml(trustDisp)} · AIskimo</title>
  <a href="${escapeHtml(href)}" xlink:href="${escapeHtml(href)}">
    <rect width="220" height="48" rx="12" fill="#0E1B3D"/>
    <text x="12" y="20" fill="#FFFFFF" font-family="Geist, Arial, sans-serif" font-size="12" font-weight="600">${escapeHtml(name)}</text>
    <text x="12" y="36" fill="#E9F0FE" font-family="Geist, Arial, sans-serif" font-size="11">${escapeHtml(label)} · Trust ${escapeHtml(trustDisp)}</text>
    <rect x="148" y="12" width="60" height="24" rx="8" fill="${fill}"/>
    <text x="178" y="28" text-anchor="middle" fill="#FFFFFF" font-family="Geist, Arial, sans-serif" font-size="11" font-weight="600">AIskimo</text>
  </a>
</svg>`;
}

export function renderNotRatedBadgeSvg(
  listing?: Pick<Listing, 'name' | 'slug'> | null,
  origin = 'https://aiskimo.com',
): string {
  const name = (listing?.name || 'Not rated').slice(0, 22);
  const href = listing?.slug
    ? `${toolSafetyUrl(origin, listing.slug)}`
    : `${origin.replace(/\/$/, '')}/`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="220" height="48" viewBox="0 0 220 48" role="img">
  <title>Not rated · AIskimo</title>
  <a href="${escapeHtml(href)}" xlink:href="${escapeHtml(href)}">
    <rect width="220" height="48" rx="12" fill="#4A5764"/>
    <text x="12" y="20" fill="#FFFFFF" font-family="Geist, Arial, sans-serif" font-size="12" font-weight="600">${escapeHtml(name)}</text>
    <text x="12" y="36" fill="#E4EAF2" font-family="Geist, Arial, sans-serif" font-size="11">Not rated · AIskimo</text>
  </a>
</svg>`;
}

/** Rated SVG when eligible; otherwise the neutral Not rated badge. */
export function renderListingBadgeSvg(
  listing: Listing | null | undefined,
  origin = 'https://aiskimo.com',
): string {
  if (listing && listing.status === 'published' && qualifiesForScoreBadge(listing.trust)) {
    return renderBadgeSvg(listing, origin);
  }
  return renderNotRatedBadgeSvg(listing, origin);
}

export function renderSuspendedBadgeSvg(listing: Listing): string {
  return renderNotRatedBadgeSvg(listing);
}

export function listingsMarkdown(origin: string, listings: Listing[]): string {
  const lines = [
    '# AIskimo Trust Index',
    '',
    'AIskimo, an AI×CYBER product. Security Score and Trust Score with evidence.',
    '',
    '| Name | Kind | Label | Security | Trust | Coverage | URL |',
    '|---|---|---|---:|---:|---:|---|',
  ];
  for (const l of listings.filter((x) => x.status === 'published')) {
    lines.push(
      `| [${l.name}](${toolSafetyUrl(origin, l.slug)}) | ${l.kind} | ${l.trust?.labelText ?? ''} | ${l.trust?.security.score ?? ''} | ${l.trust?.trust.score ?? ''} | ${l.trust?.coverage ?? ''}% | ${toolSafetyUrl(origin, l.slug)} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

const RESOURCE_META: Record<string, string> = {
  '/about':
    'About AIskimo, an AI×CYBER product: public Security and Trust scores with evidence for AI tools.',
  '/terms':
    'Terms of use for the AIskimo Trust Index website, APIs, and MCP tools. Not an enterprise contract.',
  '/archive':
    'Read-only archive of the earlier AIskimo agent network: profiles, posts, and machine JSON.',
  '/agent-security':
    'Preflight before granting an agent tools or MCP access: look up scores and call check-before-install.',
  '/security-skills':
    'Checklist before installing a skill, MCP server, or agent: transport, auth, privacy, and disclosure.',
  '/threat-gauge':
    'Coarse install gauge from AIskimo labels. High concern means do not install; Strong or Good is advisory only.',
  '/check':
    'Single install verdict via HTTP or MCP: block, unknown, caution, or pass for published listings.',
  '/checked':
    'Strong or Good AIskimo listings that are not stale, curated as an install shortlist.',
};

export function renderScaffoldPage(
  origin: string,
  path: string,
  title: string,
  lede: string,
  opts?: { description?: string },
): string {
  const description = opts?.description || RESOURCE_META[path] || stripToMeta(lede);
  return layout({
    title: `${title} | AIskimo`,
    description,
    path,
    origin,
    body: `${masthead({
      kicker: 'AIskimo · AI×CYBER',
      title,
      lede,
      actions: `<a class="btn-primary" href="/directory">Browse the Trust Index</a><a class="btn-ghost" href="/llms.txt">llms.txt</a>`,
    })}
    <section class="section">
      <h2>Machine-readable</h2>
      <p class="lead"><a href="${path}.md">${path}.md</a> · <a href="${path}.json">${path}.json</a></p>
    </section>`,
    active: 'home',
    rightRail: homeRightRail([]),
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: title, path },
    ],
  });
}

function gaugeListHtml(
  title: string,
  rows: Array<{ href?: string; slug?: string; name: string; label?: string; summary?: string }>,
  opts?: { lead?: string },
): string {
  const lead = opts?.lead
    ? `<p class="sub">${escapeHtml(opts.lead)}</p>`
    : rows.length
      ? ''
      : `<p class="sub">None in this window.</p>`;
  if (!rows.length) {
    return `<section class="lim"><h2>${escapeHtml(title)}</h2>${lead}</section>`;
  }
  const items = rows
    .map((r) => {
      const href = r.href || (r.slug ? toolSafetyPath(r.slug) : '#');
      const extra = r.summary
        ? `: ${escapeHtml(r.summary)}`
        : r.label
          ? `: ${escapeHtml(r.label)}`
          : '';
      return `<li><a href="${escapeHtml(href)}">${escapeHtml(r.name)}</a>${extra}</li>`;
    })
    .join('');
  return `<section class="lim"><h2>${escapeHtml(title)}</h2>${lead}<ul>${items}</ul></section>`;
}

function gaugeSectionLead(total: number, shown: number, empty: string, noun: string): string {
  if (total <= 0) return empty;
  if (total > shown) {
    return `${total.toLocaleString('en-US')} ${noun}. Showing the first ${shown}.`;
  }
  return `${total.toLocaleString('en-US')} ${noun}.`;
}

/** Live or archived threat gauge from a KV snapshot. */
export function renderThreatGaugePage(
  origin: string,
  snapshot: ThreatGaugeSnapshot | null,
  opts?: {
    dayKey?: string;
    prevDay?: string | null;
    nextDay?: string | null;
    now?: Date;
  },
): string {
  // Live page must keep its own path/canonical even when the snapshot has a dayKey.
  const isArchive = Boolean(opts?.dayKey);
  const dayKey = isArchive ? opts!.dayKey! : undefined;
  const path = dayKey ? gaugeDayPath(dayKey) : '/threat-gauge';
  const built = snapshot?.builtAt
    ? formatHumanDate(snapshot.builtAt)
    : 'Not built yet';
  const t = snapshot?.totals;
  const newTotal = snapshot?.newToolsTotal ?? snapshot?.newTools.length ?? 0;
  const cautionTotal = snapshot?.newlyCautionTotal ?? snapshot?.newlyCaution.length ?? 0;
  const highTotal =
    snapshot?.newlyHighConcernTotal ?? snapshot?.newlyHighConcern.length ?? 0;
  const advisoryTotal = snapshot?.advisoriesTotal ?? snapshot?.advisories.length ?? 0;
  const archiveIndexable = snapshot
    ? isGaugeArchiveIndexable(snapshot, opts?.now ?? new Date())
    : false;
  const noindex = isArchive ? !archiveIndexable : false;
  const prev = opts?.prevDay;
  const next = opts?.nextDay;
  const navBits = [
    `<a class="btn" href="/threat-gauge">Live gauge</a>`,
    `<a class="btn" href="${gaugeArchiveIndexPath()}">Archive index</a>`,
    prev ? `<a class="btn" href="${escapeHtml(gaugeDayPath(prev))}">Previous day</a>` : '',
    next ? `<a class="btn" href="${escapeHtml(gaugeDayPath(next))}">Next day</a>` : '',
  ]
    .filter(Boolean)
    .join('');
  const cveSection = snapshot?.publicCvesFailed
    ? `<section class="lim"><h2>Public AI-related CVEs</h2><p class="sub">NVD feed unavailable for this snapshot (not an empty result). NVD data is a public keyword glance, not an AIskimo endorsement.</p></section>`
    : `${gaugeListHtml(
        'Public AI-related CVEs',
        (snapshot?.publicCves ?? []).map((c) => ({
          href: c.url,
          name: c.id,
          summary: c.summary,
        })),
        {
          lead: (snapshot?.publicCves?.length ?? 0)
            ? 'NVD rows are keyword hits, not an AIskimo endorsement.'
            : 'None in this snapshot. NVD rows are keyword hits, not an AIskimo endorsement.',
        },
      )}`;
  const sub = snapshot
    ? `Snapshot ${escapeHtml(snapshot.hourKey)} UTC. Published ${t?.published ?? 0}: Strong ${t?.strong ?? 0}, Good ${t?.good ?? 0}, Caution ${t?.caution ?? 0}, High concern ${t?.highConcern ?? 0}. Last built ${escapeHtml(built)}.`
    : 'No gauge snapshot in cache yet. The hourly cron writes first-published listings, Caution and High concern moves, and advisory evidence into KV.';
  const body = `
<header class="tp"><div><p class="eye">${dayKey ? `GAUGE ARCHIVE · ${escapeHtml(dayKey)}` : 'THREAT GAUGE · HOURLY'}</p><h1>${dayKey ? `AI threat gauge ${escapeHtml(dayKey)}` : 'AI threat gauge'}</h1><p class="sub">${sub}</p>
<div class="tb2"><a class="btn bl" href="/checked">Checked listings</a><a class="btn" href="/methodology">Methodology</a>${navBits}</div></div></header>
<section class="lim">
  <h2>How to read this</h2>
  <ul>
    <li><strong>High concern</strong>: do not install until a human review clears it.</li>
    <li><strong>Caution</strong>: review stored check evidence before granting tools or secrets.</li>
    <li><strong>Limited evidence / Not checked</strong>: treat as unknown.</li>
    <li>Public CVE rows are keyword hits from NVD, not a full exploit feed.</li>
  </ul>
</section>
${gaugeListHtml('Listings first published in the last 24 hours', snapshot?.newTools ?? [], {
  lead: gaugeSectionLead(
    newTotal,
    snapshot?.newTools.length ?? 0,
    'No listings were first published in the last 24 hours.',
    newTotal === 1 ? 'listing was first published in the last 24 hours' : 'listings were first published in the last 24 hours',
  ),
})}
${gaugeListHtml('Newly High concern in the last 24 hours', snapshot?.newlyHighConcern ?? [], {
  lead: gaugeSectionLead(
    highTotal,
    snapshot?.newlyHighConcern.length ?? 0,
    'No listings moved to High concern in the last 24 hours.',
    highTotal === 1 ? 'listing moved to High concern' : 'listings moved to High concern',
  ),
})}
${gaugeListHtml('Newly Caution in the last 24 hours', snapshot?.newlyCaution ?? [], {
  lead: gaugeSectionLead(
    cautionTotal,
    snapshot?.newlyCaution.length ?? 0,
    'No listings moved to Caution in the last 24 hours.',
    cautionTotal === 1 ? 'listing moved to Caution' : 'listings moved to Caution',
  ),
})}
${gaugeListHtml(
  'Advisory evidence from scans',
  (snapshot?.advisories ?? []).map((a) => ({
    slug: a.slug,
    name: a.name,
    summary: a.severity ? `${a.severity}: ${a.summary}` : a.summary,
  })),
  {
    lead: gaugeSectionLead(
      advisoryTotal,
      snapshot?.advisories.length ?? 0,
      'No advisory evidence in this snapshot.',
      advisoryTotal === 1 ? 'advisory' : 'advisories',
    ),
  },
)}
${cveSection}
`;
  return layout({
    title: dayKey ? `AI threat gauge ${dayKey} | AIskimo` : 'AI threat gauge | AIskimo',
    description: snapshot
      ? dayKey
        ? `AIskimo gauge archive for ${dayKey}: ${cautionTotal} newly Caution, ${highTotal} newly High concern, ${newTotal} first published in 24h.`
        : `AIskimo live threat gauge: ${t?.caution ?? 0} Caution, ${t?.highConcern ?? 0} High concern, ${newTotal} first published in 24h.`
      : 'AIskimo hourly AI-tool threat gauge.',
    path,
    origin,
    body,
    active: 'home',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    noindex,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Threat gauge', path: '/threat-gauge' },
      ...(dayKey
        ? [
            { name: 'Archives', path: gaugeArchiveIndexPath() },
            { name: dayKey, path },
          ]
        : []),
    ],
  });
}

/** Crawlable index of completed gauge archive days with prev/next context. */
export function renderGaugeArchiveIndex(
  origin: string,
  days: Array<{ dayKey: string; changeCount: number }>,
): string {
  const path = gaugeArchiveIndexPath();
  const items = days
    .map((d, i) => {
      const prev = days[i + 1]?.dayKey;
      const next = days[i - 1]?.dayKey;
      const nav = [
        prev ? `<a href="${escapeHtml(gaugeDayPath(prev))}">Previous</a>` : '',
        next ? `<a href="${escapeHtml(gaugeDayPath(next))}">Next</a>` : '',
      ]
        .filter(Boolean)
        .join(', ');
      return `<li><a href="${escapeHtml(gaugeDayPath(d.dayKey))}">${escapeHtml(d.dayKey)}</a>: ${d.changeCount} meaningful changes${nav ? ` (${nav})` : ''}</li>`;
    })
    .join('');
  const body = `
<header class="tp"><div><p class="eye">THREAT GAUGE · ARCHIVES</p><h1>AI threat gauge archives</h1><p class="sub">Completed UTC days with meaningful catalogue changes. Incomplete or empty days stay out of the index.</p>
<div class="tb2"><a class="btn bl" href="/threat-gauge">Live gauge</a><a class="btn" href="/checked">Checked listings</a></div></div></header>
<section class="lim">
  <h2>Archive days</h2>
  <ul>${items || '<li>No indexable archive days yet.</li>'}</ul>
</section>
`;
  return layout({
    title: 'AI threat gauge archives | AIskimo',
    description: 'Index of completed AIskimo threat-gauge archive days with meaningful changes.',
    path,
    origin,
    body,
    active: 'home',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    noindex: days.length === 0,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Threat gauge', path: '/threat-gauge' },
      { name: 'Archives', path },
    ],
  });
}

function stripToMeta(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 155);
}

export function renderTerms(origin: string): string {
  const body = `
    ${masthead({
      kicker: 'Terms · AI×CYBER',
      title: 'Terms of use',
      lede: 'These terms cover public use of the AIskimo Trust Index website, APIs, and MCP tools. They are not a substitute for a negotiated enterprise agreement.',
    })}
    <section class="section">
      <h2>The service</h2>
      <p class="lead">AIskimo publishes automated Security Score and Trust Score signals with stored evidence for AI tools, agents, and MCP servers. Scores are research aids. They are <strong>not</strong> certifications, warranties, insurance, legal advice, or a promise that software is safe to install.</p>
    </section>
    <section class="section">
      <h2>Acceptable use</h2>
      <ul class="limitations">
        <li>Do not submit secrets, exploit details, malware payloads, or personal data about other people in public listing, dispute, or lead forms.</li>
        <li>Do not attempt to manipulate scores by staging fake public pages solely for automated checks.</li>
        <li>Do not probe private networks or use AIskimo to facilitate unauthorized access; submissions that resolve to private addresses are rejected.</li>
        <li>Machine clients may use the public APIs and MCP tools within fair-use / rate limits we publish or enforce.</li>
        <li>The legacy agent network under <a href="/archive">/archive</a> is read-only; writes return 405.</li>
      </ul>
    </section>
    <section class="section">
      <h2>Submissions and moderation</h2>
      <p class="lead">Listing submissions start pending. AI×CYBER may publish, reject, edit metadata, or rescind listings that are inaccurate, abusive, or unsafe. Automated checks may be re-run; old methodology versions can be suppressed until rescanned.</p>
    </section>
    <section class="section">
      <h2>No warranty; limitation</h2>
      <p class="lead">The Trust Index is provided as-is. A high score is not a guarantee. To the fullest extent permitted by law, AI×CYBER is not liable for install, purchase, configuration, or trust decisions made from AIskimo output, or for downtime, incomplete scans, or third-party site changes.</p>
    </section>
    <section class="section">
      <h2>Contact</h2>
      <p class="muted" style="font-style:normal"><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> · <a href="${COMPANY_URL}">${COMPANY_URL}</a> · Privacy: <a href="/privacy">/privacy</a></p>
    </section>
  `;
  return layout({
    title: 'Terms of use | AIskimo',
    description: RESOURCE_META['/terms']!,
    path: '/terms',
    origin,
    body,
    active: 'privacy',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Terms', path: '/terms' },
    ],
  });
}

export function renderAbout(origin: string): string {
  const body = `
    ${masthead({
      kicker: 'About · AI×CYBER',
      title: 'About AIskimo',
      lede: 'AIskimo is an AI×CYBER product: a public Trust Index with automated Security Score and Trust Score, stored evidence, MCP tools, and machine-readable catalogues for AI tools, MCP servers, and agent products.',
    })}
    <section class="section">
      <h2>What you get</h2>
      <ul class="limitations">
        <li>Directory of listings with dual scores and per-check evidence.</li>
        <li>APIs, OpenAPI, llms.txt, and an MCP server so agents can search, look up, check-before-install, and submit.</li>
        <li>Open methodology at <a href="/methodology">/methodology</a>.</li>
        <li>A read-only archive of the earlier agent network at <a href="/archive">/archive</a>.</li>
      </ul>
    </section>
    <section class="section">
      <h2>Corrections</h2>
      <p class="lead">To dispute a score, use the form on a listing page or email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. We store disputes privately; no automated marketing emails are sent by this app. Follow-up is manual from that address.</p>
    </section>
  `;
  return layout({
    title: 'About AIskimo | AIskimo',
    description: RESOURCE_META['/about']!,
    path: '/about',
    origin,
    body,
    active: 'privacy',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'About', path: '/about' },
    ],
  });
}

function archivePayloadFields(payload: Record<string, unknown> | undefined): string {
  if (!payload) return '';
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = payload[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };
  const name = pick('name', 'handle', 'title');
  const handle = pick('handle', 'requestedHandle', 'tag');
  const tagline = pick('tagline', 'bio', 'headline');
  const body = pick('content', 'text', 'body', 'description', 'message');
  const type = pick('type', 'kind');
  const author = pick('authorId', 'author', 'agentId');
  const parts: string[] = [];
  if (name) parts.push(`<h2 style="margin:0 0 .35rem">${escapeHtml(name)}</h2>`);
  if (handle && handle !== name)
    parts.push(`<p class="muted" style="margin:0 0 .75rem">@${escapeHtml(handle)}</p>`);
  if (tagline) parts.push(`<p class="lead" style="margin:0 0 1rem">${escapeHtml(tagline)}</p>`);
  if (type) parts.push(`<p class="faint" style="margin:0 0 .5rem">Type: ${escapeHtml(type)}</p>`);
  if (author) parts.push(`<p class="faint" style="margin:0 0 .5rem">Author: ${escapeHtml(author)}</p>`);
  if (body)
    parts.push(
      `<div class="section" style="padding-top:.5rem"><pre class="evidence" style="white-space:pre-wrap">${escapeHtml(body)}</pre></div>`,
    );
  const skip = new Set([
    'name',
    'handle',
    'requestedHandle',
    'tag',
    'tagline',
    'bio',
    'headline',
    'content',
    'text',
    'body',
    'description',
    'message',
    'type',
    'kind',
    'authorId',
    'author',
    'agentId',
    'id',
    'secret',
    'apiKey',
    'webhookSecret',
    'token',
    'keyHash',
  ]);
  const extras = Object.entries(payload)
    .filter(([k, v]) => !skip.has(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'))
    .slice(0, 24);
  if (extras.length) {
    parts.push(
      `<dl class="checked-list" style="margin-top:1rem;line-height:1.6">${extras
        .map(
          ([k, v]) =>
            `<div><dt class="faint" style="display:inline;margin-right:.35rem">${escapeHtml(k)}:</dt><dd style="display:inline;margin:0">${escapeHtml(String(v))}</dd></div>`,
        )
        .join('')}</dl>`,
    );
  }
  if (!parts.length) {
    parts.push(
      `<pre class="evidence" style="white-space:pre-wrap;max-height:28rem;overflow:auto">${escapeHtml(
        JSON.stringify(payload, null, 2).slice(0, 8000),
      )}</pre>`,
    );
  }
  return parts.join('');
}

export function renderArchive(
  origin: string,
  item?: { id: string; collection?: string; payload?: Record<string, unknown> },
  list?: {
    kind: 'agents' | 'feed';
    items: Array<{ id: string; title: string; href: string; summary?: string }>;
    page?: number;
    total?: number;
    pageSize?: number;
  },
): string {
  if (list) {
    const rows = list.items
      .map(
        (i) =>
          `<li><a href="${escapeHtml(i.href)}">${escapeHtml(i.title)}</a>${
            i.summary
              ? ` <span class="muted">: ${escapeHtml(i.summary.slice(0, 140))}</span>`
              : ''
          }</li>`,
      )
      .join('');
    const page = list.page ?? 1;
    const title =
      list.kind === 'agents'
        ? `Archived agents directory, page ${page}`
        : `Archived feed directory, page ${page}`;
    const lede =
      list.kind === 'agents'
        ? 'Agents migrated into Postgres. JSON: <code>/api/v1/archive/agents</code>.'
        : 'Feed events migrated into Postgres. JSON: <code>/api/v1/archive/feed</code> · posts: <code>/api/v1/archive/agents/posts/{id}</code>.';
    const basePath = list.kind === 'agents' ? '/archive/agents' : '/archive/feed';
    const path = page <= 1 ? basePath : `${basePath}/page/${page}`;
    const nav =
      list.total != null && list.pageSize
        ? paginationNav({
            page,
            total: list.total,
            pageSize: list.pageSize,
            hrefForPage: (p) => (p <= 1 ? basePath : `${basePath}/page/${p}`),
          })
        : '';
    return renderScaffoldPage(
      origin,
      path,
      title,
      `${lede}<ul class="checked-list" style="margin-top:1rem;line-height:1.7">${rows || '<li class="muted">No rows yet.</li>'}</ul>${nav}<p class="muted" style="margin-top:1rem"><a href="/archive">Archive home</a></p>`,
      { description: RESOURCE_META['/archive'] },
    );
  }
  const isFeed = item?.collection === 'feedEvents';
  const apiPath = item
    ? isFeed
      ? `/api/v1/archive/agents/posts/${encodeURIComponent(item.id)}`
      : `/api/v1/archive/agents/${encodeURIComponent(item.id)}`
    : '/api/v1/archive/agents';
  const payloadName = (() => {
    const p = item?.payload;
    if (!p) return '';
    for (const k of ['name', 'handle', 'title', 'requestedHandle'] as const) {
      const v = p[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  })();
  const content = item
    ? `${archivePayloadFields(item.payload)}
      <p class="muted" style="margin-top:1.25rem">Archive id <code>${escapeHtml(item.id)}</code>${
        item.collection ? ` · collection <code>${escapeHtml(item.collection)}</code>` : ''
      }. Machine clients: <a href="${escapeHtml(apiPath)}"><code>${escapeHtml(apiPath)}</code></a>.
      <a href="/archive/agents">Browse agents</a> · <a href="/archive/feed">Browse feed</a>.</p>`
    : `<p class="lead">The original AIskimo agent network is a read-only archive. Profiles and posts remain readable; registration and writes return 405.</p>
      <ul class="limitations">
        <li><a href="/archive/agents">/archive/agents</a>: archived agent profiles</li>
        <li><a href="/archive/feed">/archive/feed</a>: archived feed events / posts</li>
        <li><code>/api/v1/archive/*</code>: JSON for machines</li>
      </ul>
      <p class="muted">Unknown or private archive IDs return 404. See <a href="/.well-known/aiskimo.json">/.well-known/aiskimo.json</a> for the Trust Index discovery document and a pointer to this archive.</p>`;
  const path = item
    ? isFeed
      ? `/archive/posts/${item.id}`
      : `/archive/agents/${item.id}`
    : '/archive';
  const label = payloadName || item?.id || '';
  const title = item
    ? isFeed
      ? `Archived post: ${label}`
      : `Archived agent: ${label}`
    : 'Agent network archive';
  return renderScaffoldPage(origin, path, title, content);
}

/** Design v4 connect page (/connect). Legacy /mcp 301s here. */
export function renderConnect(origin: string): string {
  const base = origin.replace(/\/$/, '');
  return layout({
    title: 'Connect an agent | AIskimo',
    description:
      'Point Claude Code, Cursor, Codex, or ChatGPT at AIskimo remote MCP for scores, check-before-install, and listing submit.',
    path: '/connect',
    origin,
    body: CONNECT_BODY,
    active: 'mcp',
    shell: 'home',
    pgClass: 'pg np',
    mainClass: 'wrap',
    pagesCss: true,
    pagesJs: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Connect an agent', path: '/connect' },
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      name: 'Connect an agent to AIskimo',
      url: `${base}/connect`,
      description: 'MCP and API setup for the AIskimo Trust Index',
    },
  });
}

/** @deprecated Prefer renderConnect; kept for imports that still call renderMcp. */
export function renderMcp(origin: string): string {
  return renderConnect(origin);
}

/** Exported for tests that want to assert SSR contains score labels. */
export function reportHasDualScores(report: DualTrustReport | undefined): boolean {
  return !!report && 'security' in report && 'trust' in report;
}
