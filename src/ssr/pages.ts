import { findAlternatives } from '@/domain/listings/alternatives';
import { categoryDisplayName } from '@/domain/listings/categoryLabels';
import {
  assignMosaicRanks,
  scanStatusLabel,
  sortByTrustScore,
  type MosaicMode,
  type RankedListing,
} from '@/domain/listings/mosaic';
import {
  BUILT_WITH_PAGE_SIZE,
  DIRECTORY_PAGE_SIZE,
  builtWithPath,
  categoryPath,
  directoryPath,
  totalPages,
  useTagPagePath,
} from '@/domain/listings/pagination';
import {
  displayedAlternatives,
  isAlternativesIndexable,
  isSafetyIndexable,
} from '@/domain/listings/seoIndexability';
import {
  TOOL_TYPES,
  toolTypeForListing,
  toolTypeLabel,
  toolTypeSurface,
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
import type { CheckResult, DualTrustReport, PillarScore } from '@/domain/trust/types';
import {
  COMPANY_LINKEDIN,
  COMPANY_URL,
  CONTACT_EMAIL,
  color,
  escapeHtml,
  layout,
  type NavActive,
} from '@/ssr/layout';
import { evidenceMapCompactHtml, evidenceMapHtml } from '@/ssr/evidenceMap';
import { CHECK_TITLES, qualifiesForSecurityCheckedBadge } from '@/domain/trust/types';

function scoreCard(title: string, pillar: PillarScore | undefined): string {
  const band = pillar?.band ?? 'unscored';
  const num = pillar?.score == null ? 'Not scored yet' : String(pillar.score);
  const denom =
    pillar?.score == null
      ? ''
      : `<span style="font-size:1rem;font-weight:500;color:${color.textMuted}">/100</span>`;
  return `<div class="score ${band}">
    <div class="label">${escapeHtml(title)}</div>
    <div class="num">${escapeHtml(num)}${denom}</div>
    <div class="band">${escapeHtml(band)}</div>
    <p class="muted" style="margin:.6rem 0 0;font-size:.9rem">${escapeHtml(pillar?.summary ?? 'Not scored yet.')}</p>
    <p class="faint" style="margin:.35rem 0 0;font-size:.8rem;font-family:var(--mono, 'JetBrains Mono', monospace)">${pillar ? `${pillar.points}/${pillar.maxPoints} points` : ''}</p>
  </div>`;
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

function formatEvidence(evidence: Record<string, unknown>): string {
  const entries = Object.entries(evidence ?? {}).filter(([key, value]) => !isRateLimitEvidence(key, value));
  if (evidenceLooksRateLimited(evidence ?? {})) {
    return `<p class="muted" style="margin:.5rem 0 0;font-size:.85rem">Check not completed (rate limited); will retry.</p>`;
  }
  if (!entries.length) return `<p class="muted" style="margin:.5rem 0 0;font-size:.85rem">No extra evidence stored.</p>`;
  const items = entries
    .map(([key, value]) => {
      let shown: string;
      if (value == null) shown = 'Unknown';
      else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        shown = String(value);
      } else if (Array.isArray(value)) {
        shown = value
          .map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
          .slice(0, 12)
          .join(', ');
        if (value.length > 12) shown += '…';
      } else {
        shown = JSON.stringify(value);
      }
      // Never echo raw 429 / rate-limit blobs into the page.
      if (/429|rate\s*limit/i.test(shown)) return '';
      const label = key.replace(/_/g, ' ');
      return `<li><span class="ev-key">${escapeHtml(label)}</span> <span class="ev-val">${escapeHtml(shown.slice(0, 400))}</span></li>`;
    })
    .filter(Boolean)
    .join('');
  if (!items) {
    return `<p class="muted" style="margin:.5rem 0 0;font-size:.85rem">Check not completed (rate limited); will retry.</p>`;
  }
  return `<ul class="evidence-list">${items}</ul>`;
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

function checkBlock(c: CheckResult): string {
  const title = CHECK_TITLES[c.id] ?? c.id;
  const summary = displayCheckSummary(c);
  const rateLimited = /rate limited/i.test(summary) || evidenceLooksRateLimited(c.evidence ?? {});
  const statusLabel =
    c.evidence?.incomplete === true || rateLimited || summary.startsWith('Check not completed')
      ? 'unknown'
      : c.status;
  return `<article class="check">
    <header>
      <strong>${escapeHtml(title)}</strong>
      <span class="status ${statusLabel}">${statusLabel} · ${c.points}/${c.maxPoints}</span>
    </header>
    <p style="margin:.4rem 0 0">${escapeHtml(summary)}</p>
    <p class="muted" style="margin:.35rem 0 0;font-size:.85rem">${escapeHtml(c.scoringNote)}</p>
    ${formatEvidence(c.evidence)}
  </article>`;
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

/** Infrastructure / incomplete-check noise — never a tile finding about the tool. */
const NON_FINDING_SUMMARY =
  /HTTP\s*429|rate\s*limit|not completed|query returned HTTP|could not be parsed|advisory surface unavailable|advisories are not publicly listed|No GitHub repository linked/i;

/** Generic pass/warn blurbs that repeat across tiles — prefer distinctive findings. */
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

/** Prefer concerning, distinctive checks — at most two for hero tiles. */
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

function findingStatusLabel(status: CheckResult['status']): string {
  if (status === 'unknown' || status === 'skip') return 'UNKNOWN';
  return status.toUpperCase();
}

function mosaicFindingsHtml(listing: Listing, limit = 2): string {
  const findings = topFindings(listing, limit);
  if (!findings.length) {
    if (listingHasScan(listing)) {
      return `<p class="mosaic-findings-empty muted">Scan on file; open the safety report for full checks.</p>`;
    }
    return `<p class="mosaic-findings-empty muted">Not scanned yet.</p>`;
  }
  const items = findings
    .map((c) => {
      const summary = clipAtWord(c.summary, 72);
      const st = findingStatusLabel(c.status);
      return `<li class="mosaic-finding status-${c.status}">
        <span class="mosaic-finding-status">${escapeHtml(st)}</span>
        <span class="mosaic-finding-title">${escapeHtml(c.title)}</span>
        <span class="mosaic-finding-summary">${escapeHtml(summary)}</span>
      </li>`;
    })
    .join('');
  return `<ul class="mosaic-findings" aria-label="Top findings">${items}</ul>`;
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

function mosaicSubscoresHtml(listing: Listing): string {
  const sec = listing.trust?.security.score;
  const tru = listing.trust?.trust.score;
  const secLabel = sec == null ? 'Not scored' : String(sec);
  const truLabel = tru == null ? 'Not scored' : String(tru);
  return `<div class="mosaic-subscores" aria-label="Pillar scores">
    <span class="mosaic-subscore"><span class="mosaic-subscore-label">Security</span> <strong>${escapeHtml(secLabel)}</strong></span>
    <span class="mosaic-subscore"><span class="mosaic-subscore-label">Trust</span> <strong>${escapeHtml(truLabel)}</strong></span>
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

function mosaicTile(l: RankedListing, origin: string): string {
  const safetyHref = `${origin}/tools/${encodeURIComponent(l.slug)}/safety`;
  const type = toolTypeForListing(l);
  const typeLabel = toolTypeLabel(type);
  const trustScore = l.trust?.trust.score;
  const surface = toolTypeSurface(type, trustScore);
  const sizeClass = `size-${l.mosaicSize}${l.compact ? ' is-compact' : ''} type-${type}`;
  const { category: cat, useLabels } = mosaicTagLabels(l, l.mosaicSize === 'tall' ? 1 : 2);
  const status = scanStatusLabel(l);
  const openAttrs = `href="${safetyHref}" data-report-modal data-slug="${escapeHtml(l.slug)}" data-tool-type="${type}"`;

  if (l.compact || l.mosaicSize === 'small') {
    const chip1 = escapeHtml(cat);
    const chip2 = escapeHtml(useLabels[0] ?? typeLabel);
    return `<a class="mosaic-tile ${sizeClass} is-solid hov-card" ${openAttrs} style="background:${surface.background};color:${surface.color}">
      <div class="mosaic-top">
        <span class="mosaic-rank" aria-label="Rank ${l.rank}">#${l.rank}</span>
        <span class="mosaic-trust-inline">${trustScore == null ? 'n/a' : Math.round(trustScore)}</span>
      </div>
      <p class="mosaic-title">${escapeHtml(l.name)}</p>
      <div class="mosaic-pills mosaic-pills-dark" aria-label="Tags">
        <span class="pill">${chip1}</span>
        <span class="pill">${chip2}</span>
      </div>
    </a>`;
  }

  const showFindings = l.mosaicSize === 'large' || l.mosaicSize === 'wide';
  const richHero = l.mosaicSize === 'large';
  const descBudget =
    l.mosaicSize === 'large' ? 220 : l.mosaicSize === 'wide' ? 140 : l.mosaicSize === 'tall' ? 180 : 96;
  const desc = clipAtWord(l.description, descBudget);
  const findingsLimit = l.mosaicSize === 'wide' ? 2 : 2;
  const findingsHtml = showFindings ? mosaicFindingsHtml(l, findingsLimit) : '';
  const pills = `<div class="mosaic-pills" aria-label="Tags">
      <span class="pill">${escapeHtml(cat)}</span>
      ${useLabels.map((label) => `<span class="pill use-pill">${escapeHtml(label)}</span>`).join('')}
      <span class="pill scan-pill">${escapeHtml(status)}</span>
    </div>`;

  if (richHero) {
    return `<a class="mosaic-tile ${sizeClass} is-rich is-white hov-card" ${openAttrs}>
    <div class="mosaic-rich-head">
      <div class="mosaic-rich-copy">
        <span class="mosaic-rank" aria-label="Rank ${l.rank}">#${l.rank}</span>
        <span class="mosaic-title">${escapeHtml(l.name)}</span>
        ${desc ? `<p class="mosaic-body">${escapeHtml(desc)}</p>` : ''}
      </div>
      ${trustScoreBlockHtml(l, { size: 'lg' })}
    </div>
    <div class="mosaic-score-row">
      ${mosaicSubscoresHtml(l)}
      ${mosaicCoverageHtml(l)}
    </div>
    ${evidenceMapCompactHtml(l)}
    ${findingsHtml}
    <div class="mosaic-rich-foot">
      ${pills}
      <span class="mosaic-safety">View safety report →</span>
    </div>
  </a>`;
  }

  const tinted = l.mosaicSize === 'wide' && (trustScore ?? 0) >= 70;
  const wideStyle = tinted
    ? `style="background:${TOOL_TYPE_COLORS[type]}14"`
    : '';
  return `<a class="mosaic-tile ${sizeClass} is-medium is-white hov-card" ${openAttrs} ${wideStyle}>
    <div class="mosaic-rich-head">
      <div class="mosaic-rich-copy">
        <span class="mosaic-rank" aria-label="Rank ${l.rank}">#${l.rank}</span>
        <span class="mosaic-title">${escapeHtml(l.name)}</span>
      </div>
      ${trustScoreBlockHtml(l, { size: 'sm' })}
    </div>
    ${desc ? `<p class="mosaic-body">${escapeHtml(desc)}</p>` : ''}
    <div class="mosaic-score-row">
      ${mosaicSubscoresHtml(l)}
      ${mosaicCoverageHtml(l)}
    </div>
    ${findingsHtml}
    <div class="mosaic-rich-foot">
      ${pills}
      <span class="mosaic-safety">View safety report →</span>
    </div>
  </a>`;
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
  return `<div class="mosaic" role="list">${ranked.map((l) => mosaicTile(l, origin)).join('')}</div>`;
}

function heroSearch(opts?: { query?: string; action?: string; inputId?: string }): string {
  const q = opts?.query ?? '';
  const action = opts?.action ?? '/search';
  const id = opts?.inputId ?? 'hero-q';
  return `<div class="hero-search" data-typeahead>
    <form class="hero-search-form" action="${escapeHtml(action)}" method="get" role="search">
      <label class="sr-only" for="${escapeHtml(id)}">Search AI tools</label>
      <input id="${escapeHtml(id)}" type="search" name="q" value="${escapeHtml(q)}" placeholder="Search name, description, category, or tags" autocomplete="off" aria-autocomplete="list" aria-controls="${escapeHtml(id)}-suggest" />
      <button class="btn-primary" type="submit">Search</button>
    </form>
    <ul id="${escapeHtml(id)}-suggest" class="hero-suggest" role="listbox" hidden></ul>
  </div>`;
}

function useChipsRow(active?: UseTag | null): string {
  const chips = USE_TAGS.map((tag, i) => {
    const on = active === tag ? ' on' : '';
    const priority = i < 5 ? ' is-priority' : '';
    return `<a class="use-chip${on}${priority}" href="${useTagPath(tag)}">${escapeHtml(USE_TAG_LABELS[tag])}</a>`;
  }).join('');
  return `<div class="use-chips-shell">
    <nav id="use-chips" class="use-chips" aria-label="Use cases">${chips}</nav>
    <button type="button" class="use-chips-more" aria-expanded="false" aria-controls="use-chips">More</button>
  </div>`;
}

function typeFilterPills(): string {
  const all = `<button type="button" class="type-filter on" data-type="all"><span class="type-dot" style="background:${color.ink}"></span>All types</button>`;
  const rest = TOOL_TYPES.map(
    (t) =>
      `<button type="button" class="type-filter" data-type="${t}"><span class="type-dot" style="background:${TOOL_TYPE_COLORS[t]}"></span>${escapeHtml(toolTypeLabel(t))}</button>`,
  ).join('');
  return `<div class="type-filters" role="toolbar" aria-label="Filter by tool type">${all}${rest}</div>`;
}

/** Dense compact pills for the "More from the directory" strip. */
export function directoryPillsHtml(listings: Listing[], origin: string): string {
  if (!listings.length) return '';
  const items = listings
    .map((l) => {
      const type = toolTypeForListing(l);
      const score = l.trust?.trust.score;
      const surface = toolTypeSurface(type, score);
      const href = `${origin}/tools/${encodeURIComponent(l.slug)}/safety`;
      const scoreText = score == null ? 'n/a' : String(Math.round(score));
      return `<a class="dir-pill" href="${href}" data-report-modal data-slug="${escapeHtml(l.slug)}" data-tool-type="${type}" style="background:${surface.background};color:${surface.color}">
        <span class="dir-pill-name">${escapeHtml(l.name)}</span>
        <span class="dir-pill-score">${scoreText}</span>
      </a>`;
    })
    .join('');
  return `<div class="dir-pills" data-type-grid>${items}</div>`;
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
      url: `${base}/l/${encodeURIComponent(l.slug)}`,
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
  return `<section class="review-band" id="deeper-review">
    <div class="review-band-inner">
      <div class="review-copy">
        <h2>Request a deeper security review</h2>
        <p>Automated scores are a starting point. AI×CYBER can run a deeper review for buyers or vendors.</p>
        <p class="review-email"><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>
      </div>
      <form class="form review-form" method="post" action="/api/trust/review-leads">
        ${slug}
        <input type="hidden" name="source" value="${listing ? 'listing' : 'vendor'}" />
        <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
        <label>Name<input name="name" required minlength="2" autocomplete="name" /></label>
        <label>Email<input name="email" type="email" required autocomplete="email" /></label>
        <label>Tool URL<input name="company" type="url" placeholder="https://" /></label>
        <label>Message<textarea name="message" rows="3" placeholder="Scope, timeline, buyer or vendor context"></textarea></label>
        <label class="consent">
          <input type="checkbox" name="consent" value="yes" required />
          <span>I agree that AIskimo / AI×CYBER may store my contact details and message to follow up about this review request. Follow-up is from ${CONTACT_EMAIL}. No automated emails. Leads are kept up to 12 months, then deleted.</span>
        </label>
        <button class="btn-primary" type="submit">Contact us</button>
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
                `<a href="/l/${encodeURIComponent(l.slug)}">${escapeHtml(l.name)} · ${l.trust?.trust.score ?? 'Not scored yet'}</a>`,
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

function directoryTabs(active: 'directory' | 'mcp' | 'methodology' | 'submit'): string {
  const item = (href: string, label: string, on: boolean) =>
    `<a href="${href}" class="${on ? 'on' : ''}">${escapeHtml(label)}</a>`;
  return `<nav class="tabs" aria-label="Directory">
    ${item('/directory', 'Directory', active === 'directory')}
    ${item('/category/mcp', 'MCP', active === 'mcp')}
    ${item('/methodology', 'Methodology', active === 'methodology')}
    ${item('/submit', 'Submit', active === 'submit')}
    <span class="meta">AIskimo · AI×CYBER</span>
  </nav>`;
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
  },
): string {
  const published = listings.filter((l) => l.status === 'published');
  const top = sortByTrustScore(published);
  const q = opts?.query?.trim();
  const totalPublished = opts?.totalPublished ?? published.length;
  const teaser = q ? top : top.slice(0, HOME_DIRECTORY_TEASER);
  const more = q ? [] : top.slice(HOME_DIRECTORY_TEASER, HOME_DIRECTORY_TEASER + HOME_MORE_PILLS);
  const mosaicHtml = opts?.mosaicHtml ?? mosaicGrid(teaser, origin);

  const body = q
    ? `
    ${masthead({
      kicker: 'TRUST INDEX · AI×CYBER',
      title: `Results for "${q}"`,
      lede: `${published.length} matching published listing(s).`,
    })}
    ${heroSearch({ query: q, inputId: 'hero-q-home' })}
    ${useChipsRow()}
    <section class="section mosaic-section">
      <div class="section-head">
        <div>
          <h2>Search results</h2>
          <p class="lead">${published.length} matches, ranked by Trust Score.</p>
        </div>
        <a class="section-link" href="/directory">View full directory →</a>
      </div>
      <div class="mosaic-wrap">${mosaicHtml}</div>
    </section>`
    : `
    <section class="home-hero">
      <p class="hero-eyebrow">TRUST INDEX · AI×CYBER</p>
      <h1>Security and Trust scores<br />for AI tools</h1>
      <p class="hero-sub">A public directory of AI tools, agents and MCP servers. Every listing gets explainable Security and Trust scores with evidence.</p>
      ${heroSearch({ inputId: 'hero-q-home' })}
      ${useChipsRow()}
    </section>
    <section class="section mosaic-section">
      <div class="section-head">
        <div>
          <h2>Featured tools</h2>
          <p class="lead">${totalPublished.toLocaleString('en-US')} published listings, ranked by Trust Score</p>
        </div>
        <a class="section-link" href="/directory">View full directory →</a>
      </div>
      <div class="mosaic-wrap">${mosaicHtml}</div>
    </section>
    <section class="section more-section">
      <h2>More from the directory</h2>
      <p class="lead">Colour shows the type of tool. Deeper colour means a higher Trust Score. Select any tile for its evidence.</p>
      ${typeFilterPills()}
      ${directoryPillsHtml(more, origin)}
      <div class="more-cta">
        <a class="btn-ink" href="/directory">View full directory</a>
      </div>
    </section>
    ${deeperReviewCta()}
  `;

  const base = origin.replace(/\/$/, '');
  return layout({
    title: 'AIskimo Trust Index for AI tools',
    description:
      'AIskimo, an AI×CYBER product: a public directory of AI tools, agents and MCP servers with explainable Security and Trust scores.',
    path: '/',
    origin,
    body,
    active: 'home',
    noindex: opts?.noindex,
    shell: 'home',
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
    ${directoryTabs('directory')}
    ${masthead({
      kicker: 'Directory · AIskimo',
      title: 'AI tool directory',
      lede: `${opts.total} published listings, ranked by trust score. Page ${opts.page}${pages ? ` of ${pages}` : ''}.`,
    })}
    ${heroSearch({ inputId: 'hero-q-directory' })}
    ${useChipsRow()}
    <section class="section mosaic-section">
      <h2>All listings</h2>
      <div style="margin-top:16px">${mosaicHtml}</div>
      ${paginationNav({
        page: opts.page,
        total: opts.total,
        pageSize,
        hrefForPage: directoryPath,
      })}
    </section>
  `;
  return layout({
    title:
      opts.page <= 1
        ? 'AI tool directory | AIskimo'
        : `AI tool directory, page ${opts.page} | AIskimo`,
    description: `Browse ${opts.total} published AI tools, agents and MCP servers with Security and Trust scores on AIskimo.`,
    path,
    origin,
    body,
    active: 'home',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      ...(opts.page > 1 ? [{ name: `Page ${opts.page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, 'AIskimo directory', path, listings),
    machineReadable: false,
  });
}

export function renderSearch(
  origin: string,
  listings: Listing[],
  opts: { query: string },
): string {
  const q = opts.query.trim();
  const ranked = sortByTrustScore(listings.filter((l) => l.status === 'published'));
  const body = `
    ${directoryTabs('directory')}
    ${masthead({
      kicker: 'Search · AIskimo',
      title: q ? `Results for “${q}”` : 'Search the Trust Index',
      lede: q
        ? `${ranked.length} matching listing(s), ranked by trust score.`
        : 'Search by name, description, category, or use-case tag.',
    })}
    ${heroSearch({ query: q, inputId: 'hero-q-search' })}
    ${useChipsRow()}
    <section class="section mosaic-section">
      <h2>${q ? 'Matches' : 'Browse'}</h2>
      <div style="margin-top:16px">${mosaicGrid(ranked, origin, 0, 'list')}</div>
    </section>
  `;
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
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Search', path: '/search' },
    ],
    jsonLd: itemListJsonLd(origin, q ? `Search: ${q}` : 'Search', '/search', ranked),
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
  const body = `
    ${directoryTabs('directory')}
    ${masthead({
      kicker: 'Use case · AIskimo',
      title,
      lede: `${opts.total} tools tagged for ${escapeHtml(label).toLowerCase()}, ranked by trust score.${pages > 1 ? ` Page ${opts.page} of ${pages}.` : ''}`,
    })}
    ${heroSearch({ inputId: `hero-q-use-${tag}` })}
    ${useChipsRow(tag)}
    <section class="section mosaic-section">
      <h2>${escapeHtml(label)}</h2>
      <div style="margin-top:16px">${mosaicGrid(listings, origin, rankOffset, 'list')}</div>
      ${paginationNav({
        page: opts.page,
        total: opts.total,
        pageSize,
        hrefForPage: (p) => useTagPagePath(tag, p),
      })}
    </section>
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
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      { name: label, path: useTagPath(tag) },
      ...(opts.page > 1 ? [{ name: `Page ${opts.page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, title, path, listings),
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

export function renderListing(origin: string, listing: Listing, pool: Listing[]): string {
  const report = listing.trust;
  const alts = findAlternatives(listing, pool);
  const checked = formatHumanDate(report?.checkedAt);
  const changed = formatHumanDate(report?.lastChangedAt || report?.checkedAt);
  const label = report?.labelText ?? 'Not checked';
  const coverage = report?.coverage;
  const securityChecks = (report?.checks ?? []).filter((c) => c.pillar === 'security');
  const trustChecks = (report?.checks ?? []).filter((c) => c.pillar === 'trust');
  const badgeEligible = qualifiesForSecurityCheckedBadge(report);
  const secMeta =
    report?.security.score == null ? 'Not scored yet' : `${report.security.score}/100`;
  const truMeta = report?.trust.score == null ? 'Not scored yet' : `${report.trust.score}/100`;
  const base = origin.replace(/\/$/, '');
  const listingUrl = `${base}/l/${listing.slug}`;

  const body = `
    <p class="muted" style="margin:0;font-size:13px"><a href="/directory">Directory</a> / ${escapeHtml(listing.kind)}</p>
    ${masthead({
      kicker: `${listing.kind} · AIskimo`,
      title: listing.name,
      lede: escapeHtml(listing.description),
      actions: `
        <a class="btn-primary" href="${escapeHtml(listing.url)}" rel="noopener nofollow">Visit site</a>
        ${listing.githubUrl ? `<a class="btn-ghost" href="${escapeHtml(listing.githubUrl)}" rel="noopener">GitHub</a>` : ''}
        <a class="btn-ghost" href="/alternatives/${encodeURIComponent(listing.slug)}">Alternatives</a>
        <a class="btn-ghost" href="/tools/${encodeURIComponent(listing.slug)}/safety">Is it safe?</a>
        ${badgeEligible ? `<a class="btn-ghost" href="/badge/${encodeURIComponent(listing.slug)}.svg">Embed badge</a>` : ''}
      `,
    })}
    <div class="pills">
      <span class="pill">${escapeHtml(label)}${report?.stale ? ' · Stale' : ''}</span>
      <span class="pill">Coverage ${coverage ?? 'Unknown'}%</span>
      ${listing.categories
        .map(
          (c) =>
            `<a class="pill" href="/category/${encodeURIComponent(c)}">${escapeHtml(categoryDisplayName(c))}</a>`,
        )
        .join('')}
      ${listing.builtWith
        .map((b) => `<a class="pill" href="/built-with/${encodeURIComponent(b)}">built with ${escapeHtml(b)}</a>`)
        .join('')}
    </div>

    <div class="scores">
      ${scoreCard('Security Score', report?.security)}
      ${scoreCard('Trust Score', report?.trust)}
    </div>
    <p class="faint" style="font-family:'JetBrains Mono',monospace;font-size:12px;margin:0">Last checked ${escapeHtml(checked)} · Last changed ${escapeHtml(changed)} · methodology v${escapeHtml(report?.version ?? 'Unknown')} · <a href="/methodology">How scoring works</a></p>
    ${
      badgeEligible
        ? `<p class="muted" style="font-size:13px">Embed: <code>&lt;a href="${listingUrl}"&gt;&lt;img alt="Security checked by AIskimo" src="${base}/badge/${escapeHtml(listing.slug)}.svg" /&gt;&lt;/a&gt;</code></p>`
        : '<p class="muted" style="font-size:13px">Security-checked badge is available only for Strong or Good listings that are not stale.</p>'
    }

    <section class="section">
      <h2>Security breakdown</h2>
      <p class="lead">Technical signals only. Each point traces to evidence below.</p>
      <div style="margin-top:14px">${securityChecks.map(checkBlock).join('') || '<p class="muted">No security checks stored yet.</p>'}</div>
    </section>

    <section class="section">
      <h2>Trust breakdown</h2>
      <p class="lead">Privacy and transparency signals.</p>
      <div style="margin-top:14px">${trustChecks.map(checkBlock).join('') || '<p class="muted">No trust checks stored yet.</p>'}</div>
    </section>

    <section class="section">
      <h2>What we did not check</h2>
      <ul class="limitations">
        ${(report?.limitations ?? []).map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
      </ul>
    </section>

    <section class="section">
      <h2>Alternatives by score</h2>
      <p class="lead">Same category or kind, ranked by Security then Trust, not votes.</p>
      <div style="margin-top:16px">${mosaicGrid(alts, origin)}</div>
    </section>

    <section class="section" id="dispute">
      <h2>Dispute or correct this result</h2>
      <p class="lead">Think evidence is wrong or outdated? Tell us. Stored privately, no automated emails.</p>
      <form class="form" method="post" action="/api/trust/disputes" style="margin-top:14px">
        <input type="hidden" name="listingSlug" value="${escapeHtml(listing.slug)}" />
        <label>Name<input name="name" /></label>
        <label>Email<input name="email" type="email" /></label>
        <label>What should change?<textarea name="message" required rows="4"></textarea></label>
        <button class="btn-primary" type="submit">Submit correction</button>
        <p class="muted" style="margin:0;font-size:.8rem">Contact <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
      </form>
    </section>

    ${deeperReviewCta(listing)}
  `;

  return layout({
    title: `${listing.name} security score and trust score | AIskimo`,
    description: `${listing.name}: ${label}. Security ${secMeta}, Trust ${truMeta}. Evidence-backed checks by AIskimo, an AI×CYBER product.`,
    path: `/l/${listing.slug}`,
    origin,
    body,
    active: 'listing',
    rightRail: homeRightRail(pool),
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      { name: listing.name, path: `/l/${listing.slug}` },
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: listing.name,
      url: listingUrl,
      sameAs: [listing.url],
      description: listing.description,
      applicationCategory: listing.kind,
    },
  });
}

function checksSection(
  title: string,
  checks: CheckResult[],
  empty: string,
): string {
  if (!checks.length) {
    return `<section class="section"><h2>${escapeHtml(title)}</h2><p class="lead">Unknown. ${escapeHtml(empty)}</p></section>`;
  }
  return `<section class="section">
    <h2>${escapeHtml(title)}</h2>
    <div style="margin-top:14px">${checks.map(checkBlock).join('')}</div>
  </section>`;
}

/** Distinct "Is X safe?" answer page (not a near-duplicate of the listing). */
/** Lightweight HTML fragment for the report modal (cached with the safety page). */
export function renderSafetyFragment(listing: Listing, opts?: { rank?: number }): string {
  const report = listing.trust;
  const type = toolTypeForListing(listing);
  const typeLabel = toolTypeLabel(type);
  const rank = opts?.rank;
  const label = report?.labelText ?? 'Not checked';
  const sec = report?.security.score;
  const tru = report?.trust.score;
  const checked = report?.checkedAt ? report.checkedAt.slice(0, 10) : 'Unknown';
  const findings = topFindings(listing, 8);
  const findingsHtml = findings.length
    ? `<div class="report-findings">${findings
        .map((f) => {
          const st = findingStatusLabel(f.status);
          return `<div class="mosaic-finding status-${f.status}">
            <span class="mosaic-finding-status">${escapeHtml(st)}</span>
            <span class="mosaic-finding-title">${escapeHtml(f.title)}</span>
            <span class="mosaic-finding-summary">${escapeHtml(clipAtWord(f.summary, 120))}</span>
          </div>`;
        })
        .join('')}</div>`
    : `<p class="muted">No distinctive findings stored for this listing yet.</p>`;

  return `<article class="safety-report" data-slug="${escapeHtml(listing.slug)}">
    <div class="report-hero">
      ${trustScoreBlockHtml(listing, { size: 'lg' })}
      <div>
        <p class="report-kicker">${rank != null ? `#${rank} · ` : ''}${escapeHtml(typeLabel)}</p>
        <h1 id="report-modal-title">${escapeHtml(listing.name)}</h1>
        <p class="report-desc">${escapeHtml(clipAtWord(listing.description, 220))}</p>
        <p style="margin:10px 0 0"><span class="pill scan-pill">${escapeHtml(label)}${report?.stale ? ' · Stale' : ''}</span></p>
      </div>
    </div>
    <div class="mosaic-score-row">
      <span class="mosaic-subscore"><span class="mosaic-subscore-label">Security Score</span> <strong>${sec == null ? 'Not scored' : `${sec} / 100`}</strong></span>
      <span class="mosaic-subscore"><span class="mosaic-subscore-label">Trust Score</span> <strong>${tru == null ? 'Not scored' : `${tru} / 100`}</strong></span>
      ${mosaicCoverageHtml(listing)}
    </div>
    ${evidenceMapHtml(listing, { showHeadings: true, caption: true })}
    <h2 style="margin:18px 0 8px;font-size:18px">Findings</h2>
    ${findingsHtml}
    <div class="report-foot">
      <p>Last checked ${escapeHtml(checked)}. Automated, passive checks only. Not a penetration test or certification.</p>
      <a class="btn-primary" href="/tools/${encodeURIComponent(listing.slug)}/safety">View safety report</a>
    </div>
  </article>`;
}

export function renderSafetyPage(origin: string, listing: Listing, pool: Listing[]): string {
  const report = listing.trust;
  const answer = safetyAnswerSentence(listing);
  const path = `/tools/${listing.slug}/safety`;
  const indexable = isSafetyIndexable(listing);
  const securityChecks = (report?.checks ?? []).filter((c) => c.pillar === 'security');
  const trustChecks = (report?.checks ?? []).filter((c) => c.pillar === 'trust');
  const perm = securityChecks.filter((c) =>
    ['authentication', 'permissions'].includes(c.id),
  );
  const privacy = trustChecks.filter((c) =>
    ['privacy_policy', 'data_retention', 'training_sharing'].includes(c.id),
  );
  const vulns = securityChecks.filter((c) =>
    ['known_vulnerabilities', 'dependencies_integrity', 'maintenance'].includes(c.id),
  );
  const checkedBits = securityChecks
    .concat(trustChecks)
    .filter((c) => !perm.includes(c) && !privacy.includes(c) && !vulns.includes(c));
  const alts = findAlternatives(listing, pool, 8).filter(isSafetyIndexable);
  const limitations = report?.limitations ?? [];
  const fragment = renderSafetyFragment(listing);

  const body = `
    <p class="muted" style="margin:0;font-size:13px"><a href="/directory">Directory</a> / <a href="/l/${encodeURIComponent(listing.slug)}">${escapeHtml(listing.name)}</a> / Safety</p>
    <section class="section safety-page">
      ${fragment}
    </section>
    ${checksSection('What AIskimo checked', checkedBits, 'No completed check evidence is stored for this listing yet.')}
    ${checksSection('Permissions and access', perm, 'No authentication or permissions evidence is stored.')}
    ${checksSection('Privacy, training and retention', privacy, 'No privacy, training or retention evidence is stored.')}
    ${checksSection('Known vulnerabilities and maintenance', vulns, 'No vulnerability or maintenance evidence is stored.')}
    <section class="section">
      <h2>What we did not check</h2>
      ${
        limitations.length
          ? `<ul class="limitations">${limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`
          : '<p class="lead">Unknown. No limitation notes are stored for this listing.</p>'
      }
      <p class="lead" style="margin-top:12px">${escapeHtml(answer)}</p>
      <p class="muted"><a href="/l/${encodeURIComponent(listing.slug)}">Full listing evidence</a> · <a href="/methodology">How scoring works</a></p>
    </section>
    <section class="section">
      <h2>Alternatives</h2>
      ${
        alts.length
          ? `<div class="list" style="margin-top:16px">${alts
              .map((l) => {
                const sec = l.trust?.security.score;
                const tru = l.trust?.trust.score;
                return `<p><a href="/tools/${encodeURIComponent(l.slug)}/safety" data-report-modal data-slug="${escapeHtml(l.slug)}">${escapeHtml(l.name)}</a>: Security ${sec ?? 'Not scored yet'}, Trust ${tru ?? 'Not scored yet'}</p>`;
              })
              .join('')}</div>`
          : '<p class="lead">Unknown. No scanned alternatives with current evidence are available yet.</p>'
      }
    </section>
  `;

  return layout({
    title: `Is ${listing.name} safe? Security and privacy check | AIskimo`,
    description: answer,
    path,
    origin,
    body,
    active: 'listing',
    noindex: !indexable,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: listing.name, path: `/l/${listing.slug}` },
      { name: `Is ${listing.name} safe?`, path },
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: `Is ${listing.name} safe?`,
      url: `${origin.replace(/\/$/, '')}${path}`,
      description: answer,
      isPartOf: { '@type': 'WebSite', name: 'AIskimo', url: origin.replace(/\/$/, '') },
    },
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
  const body = `
    ${masthead({
      kicker: 'Alternatives · AIskimo',
      title: `Alternatives to ${listing.name}`,
      lede: 'Ranked by AIskimo Security Score then Trust Score using the same automated checks, not anonymous votes.',
      actions: `<a class="btn-ghost" href="/l/${encodeURIComponent(listing.slug)}">Back to ${escapeHtml(listing.name)}</a>`,
    })}
    <div style="margin-top:8px">${mosaicGrid(alts, origin)}</div>
  `;
  return layout({
    title: `Alternatives to ${listing.name} compared on security | AIskimo`,
    description: `AI tools and MCP servers comparable to ${listing.name}, ranked by explainable Security and Trust scores on AIskimo.`,
    path,
    origin,
    body,
    active: 'home',
    noindex,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: listing.name, path: `/l/${listing.slug}` },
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
  const body = `
    ${directoryTabs(category === 'mcp' ? 'mcp' : 'directory')}
    ${masthead({
      kicker: 'Category · AIskimo',
      title: display,
      lede: `${total} listings in this category, ordered by Security Score.${pages > 1 ? ` Page ${page} of ${pages}.` : ''}`,
    })}
    ${useChipsRow()}
    <section class="section mosaic-section">
      <h2>${escapeHtml(display)} listings</h2>
      <div style="margin-top:16px">${mosaicGrid(listings, origin, (page - 1) * pageSize, 'list')}</div>
    </section>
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
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Directory', path: '/directory' },
      { name: display, path: categoryPath(category, 1) },
      ...(page > 1 ? [{ name: `Page ${page}`, path }] : []),
    ],
    jsonLd: itemListJsonLd(origin, display, path, listings),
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
  const security = METHODOLOGY.checks.filter((c) => c.pillar === 'security');
  const trust = METHODOLOGY.checks.filter((c) => c.pillar === 'trust');
  const focus = section ?? 'all';

  const docCheck = (c: (typeof METHODOLOGY.checks)[0]) => `
    <article class="check">
      <header>
        <strong>${escapeHtml(c.title)}</strong>
        <span class="status">${c.weight} pts · ${c.pillar}</span>
      </header>
      <p><strong>Checks:</strong> ${escapeHtml(c.checks)}</p>
      <p class="muted"><strong>Does not:</strong> ${escapeHtml(c.doesNot)}</p>
    </article>`;

  const body = `
    ${directoryTabs('methodology')}
    ${masthead({
      kicker: `Methodology v${METHODOLOGY.version}`,
      title: METHODOLOGY.title,
      lede: escapeHtml(METHODOLOGY.intro),
    })}
    <p class="muted" style="margin:0">${escapeHtml(METHODOLOGY.productLine)} · <a href="${COMPANY_URL}">${COMPANY_URL}</a> · <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>

    ${
      focus === 'changelog'
        ? `<section class="section"><h2>Changelog</h2><p class="lead">Draft methodology. See <a href="/methodology">docs/methodology.md</a> for the pending CEO-approved contract.</p><ul class="limitations"><li>v0.5.0: Missing privacy/disclosure/headers and archived-alone are WARN; High concern requires a serious FAIL (no HTTPS, critical/exploited advisories, secrets, malicious/typosquat, archived+critical); soft gaps no longer dominate the High concern rate.</li><li>v0.4.0: Incomplete checks soft-cap Trust (max 90) instead of dragging it toward zero; low coverage is Limited evidence; bounded WARN/FAIL penalties; Trust stays near Security without a FAIL.</li><li>v0.3.0: Trust Score capped by evidence coverage and discounted for Security WARN/FAIL; Trust 100 requires full dual coverage with no warnings; ranking ties break on Security then coverage; advisories HTTP 429 is incomplete evidence (not a finding) with retry/backoff.</li><li>v0.2.0: Suppress old-methodology scores until rescan; auth/training heuristics no longer award credit for missing evidence.</li><li>v0.1.0: S1–S7 / T1–T6 weights, Unknown status, coverage gates, Strong/Good/Caution labels.</li></ul></section>`
        : ''
    }
    ${
      focus === 'all' || focus === 'security' || focus === 'trust'
        ? `<section class="section">
      <h2>How points become scores</h2>
      <ul class="limitations">
        ${METHODOLOGY.scoringRules.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>`
        : ''
    }

    ${
      focus === 'all' || focus === 'security'
        ? `<section class="section">
      <h2>Security Score</h2>
      <p class="lead">${escapeHtml(METHODOLOGY.securityIntro)}</p>
      <div style="margin-top:14px">${security.map(docCheck).join('')}</div>
    </section>`
        : ''
    }

    ${
      focus === 'all' || focus === 'trust'
        ? `<section class="section">
      <h2>Trust Score</h2>
      <p class="lead">${escapeHtml(METHODOLOGY.trustIntro)}</p>
      <div style="margin-top:14px">${trust.map(docCheck).join('')}</div>
    </section>`
        : ''
    }

    ${
      focus === 'all'
        ? `<section class="section">
      <h2>Out of scope</h2>
      <ul class="limitations">
        ${METHODOLOGY.notCovered.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>
    <section class="section">
      <h2>Deeper reviews</h2>
      <p class="lead" style="font-style:normal">${escapeHtml(METHODOLOGY.deeperReview)}</p>
    </section>
    ${deeperReviewCta()}`
        : ''
    }
  `;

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
          : 'Security and Trust methodology | AIskimo';
  const description =
    focus === 'security'
      ? 'How AIskimo calculates the Security Score: weights, evidence, and what S1–S7 do not cover.'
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
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Methodology', path: '/methodology' },
      ...(focus !== 'all'
        ? [{ name: title.replace(' | AIskimo', ''), path }]
        : []),
    ],
    rightRail: `<div class="rail-panel"><div class="kicker">SECTIONS</div><div class="links"><a href="/methodology">Overview</a><a href="/methodology/security-score">Security Score</a><a href="/methodology/trust-score">Trust Score</a><a href="/methodology/changelog">Changelog</a></div></div>`,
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
  const body = `
    ${directoryTabs('submit')}
    ${masthead({
      kicker: 'Submit · AIskimo',
      title: 'Submit a listing',
      lede: 'Add an AI tool, agent or MCP server. Submissions stay <strong>pending moderation</strong> (noindex) until published. We may run automated checks privately on submit.',
    })}
    <form class="form" method="post" action="/api/trust/listings">
      <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
      <label>Name<input name="name" required minlength="2" maxlength="80" /></label>
      <label>Description<textarea name="description" required minlength="40" maxlength="2000" rows="4"></textarea></label>
      <label>Website URL<input name="url" type="url" required placeholder="https://" /></label>
      <label>Kind
        <select name="kind" required>
          <option value="tool">Tool</option>
          <option value="agent">Agent</option>
          <option value="mcp_server">MCP server</option>
        </select>
      </label>
      <label>Categories (comma-separated)<input name="categories" placeholder="mcp, security, open-source" /></label>
      <label>GitHub URL<input name="githubUrl" type="url" placeholder="https://github.com/..." /></label>
      <label>MCP endpoint / manifest<input name="mcpEndpoint" type="url" /></label>
      <label>Built with (comma-separated)<input name="builtWith" placeholder="openai, anthropic" /></label>
      <button class="btn-primary" type="submit">Submit &amp; run checks</button>
    </form>
    <p class="muted" style="margin:0;font-size:14px">Prefer machines? <code>POST /api/trust/listings</code> or use the MCP server. See <a href="/llms.txt">llms.txt</a>.</p>
  `;
  return layout({
    title: 'Submit a listing | AIskimo',
    description: 'Submit an AI tool, agent or MCP server for Security and Trust scoring on AIskimo.',
    path: '/submit',
    origin,
    body,
    active: 'submit',
    noindex: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Submit', path: '/submit' },
    ],
  });
}

export function renderNotFound(origin: string, path: string): string {
  return layout({
    title: 'Not found | AIskimo',
    description: 'Page not found on AIskimo.',
    path,
    origin,
    body: `${masthead({
      kicker: 'AIskimo',
      title: 'Not found',
      lede: `No page at ${escapeHtml(path)}.`,
      actions: `<a class="btn-primary" href="/">Back home</a>`,
    })}`,
    active: 'home',
    noindex: true,
    machineReadable: false,
  });
}

export function renderBadgeSvg(listing: Listing): string {
  const sec = listing.trust?.security.score;
  const tru = listing.trust?.trust.score;
  const name = listing.name.slice(0, 28);
  const label = listing.trust?.labelText ?? 'Checked';
  const checked = formatHumanDate(listing.trust?.checkedAt);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="340" height="64" viewBox="0 0 340 64" role="img">
  <title>Security checked by AIskimo · AI×CYBER</title>
  <rect width="340" height="64" rx="12" fill="#0E1B3D"/>
  <text x="16" y="24" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="13" font-weight="600">${escapeHtml(name)}</text>
  <text x="16" y="44" fill="#E9F0FE" font-family="JetBrains Mono, monospace" font-size="11">${escapeHtml(label)} · SEC ${sec ?? ':'} · TRU ${tru ?? ':'} · ${escapeHtml(checked)}</text>
  <text x="210" y="28" fill="#A3ADB8" font-family="Instrument Sans, Arial, sans-serif" font-size="10">Security checked by</text>
  <text x="210" y="46" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="12" font-weight="600">AIskimo · AI×CYBER</text>
</svg>`;
}

export function renderSuspendedBadgeSvg(listing: Listing): string {
  const label = listing.trust?.labelText ?? 'Not checked';
  const name = listing.name.slice(0, 28);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="64" viewBox="0 0 320 64" role="img">
  <title>${escapeHtml(label)} · AIskimo</title>
  <rect width="320" height="64" rx="12" fill="#4A5764"/>
  <text x="16" y="28" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="13" font-weight="600">${escapeHtml(name)}</text>
  <text x="16" y="48" fill="#E4EAF2" font-family="Instrument Sans, Arial, sans-serif" font-size="12">${escapeHtml(label)} · AIskimo</text>
</svg>`;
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
      `| [${l.name}](${origin}/l/${l.slug}) | ${l.kind} | ${l.trust?.labelText ?? ''} | ${l.trust?.security.score ?? ''} | ${l.trust?.trust.score ?? ''} | ${l.trust?.coverage ?? ''}% | ${origin}/l/${l.slug} |`,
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

function codeBlock(label: string, source: string, language = 'text'): string {
  return `<div class="section" style="padding-top:0">
    <p class="faint" style="margin:0 0 8px;font-family:var(--mono);font-size:11px;letter-spacing:.04em;text-transform:uppercase">${escapeHtml(label)}</p>
    <pre class="evidence" data-lang="${escapeHtml(language)}">${escapeHtml(source)}</pre>
  </div>`;
}

/** Connect-an-agent destination: MCP + llms.txt + Trust Index API. */
export function renderMcp(origin: string): string {
  const base = origin.replace(/\/$/, '');
  const remoteMcp = `${base}/api/mcp`;
  const cursorRemote = `{
  "mcpServers": {
    "aiskimo": {
      "url": "${remoteMcp}"
    }
  }
}`;
  const claudeRemote = `claude mcp add --transport http aiskimo ${remoteMcp}`;
  const standing = `## AIskimo Trust Index

Before recommending, installing, or granting permissions to an AI tool, MCP server,
or agent product, look it up on AIskimo:

- Prefer the remote MCP at ${remoteMcp} (tools: search, lookup, check_before_install, submit).
- Or fetch ${base}/llms.txt and ${base}/api/trust/listings.json
- Or GET ${base}/api/trust/check-before-install?url=<https-url>

Read Security Score, Trust Score, coverage, and evidence. Do not treat scores as a
certification. Prefer Strong/Good with fresh checks; treat High concern as a block
unless the operator overrides with eyes open.

To submit a new public listing: MCP submit or POST ${base}/api/trust/listings (pending moderation).
Contact for deeper review: hello@aixcyber.com (no automated emails).`;

  const body = `
    ${masthead({
      kicker: 'Connect an agent · AI×CYBER',
      title: 'Point your AI at AIskimo',
      lede: 'Use the remote MCP endpoint, read <code>/llms.txt</code>, or call the Trust Index API so agents can look up Security and Trust scores and submit listings.',
      actions: `
        <a class="btn-primary" href="/llms.txt">Open llms.txt</a>
        <a class="btn-ghost" href="/api/trust/listings.json">JSON directory</a>
        <a class="btn-ghost" href="/api/mcp">Remote MCP</a>
      `,
    })}

    <section class="section">
      <h2>Remote MCP (preferred)</h2>
      <p class="lead">Streamable HTTP at <code>${remoteMcp}</code>. Tools: <code>search</code>, <code>lookup</code>, <code>check_before_install</code>, <code>submit</code>. Same SSRF and rate limits as the REST API. Registry metadata: <a href="/server.json">/server.json</a> (name <code>com.aiskimo/trust-index</code>).</p>
      ${codeBlock('Endpoint', remoteMcp, 'text')}
    </section>

    <section class="section">
      <h2>What you get</h2>
      <ul class="limitations">
        <li><strong>Look up scores</strong>: Security Score, Trust Score, coverage, evidence, and check-before-install verdicts.</li>
        <li><strong>Submit listings</strong>: new tools go to pending moderation (noindex until published).</li>
        <li><strong>Machine entry points</strong>: <a href="/llms.txt">/llms.txt</a>, <a href="/llms-full.txt">/llms-full.txt</a>, <a href="/api/trust/listings.json">/api/trust/listings.json</a>, <a href="/openapi.json">/openapi.json</a>.</li>
      </ul>
      <p class="muted" style="font-style:normal;margin:12px 0 0">The legacy agent network remains a read-only archive at <a href="/archive">/archive</a> (also linked in the footer).</p>
    </section>

    <section class="section">
      <h2>Claude Code</h2>
      <p class="lead">Point Claude at the remote HTTP MCP server (no local npm install required).</p>
      ${codeBlock('Terminal', claudeRemote, 'bash')}
    </section>

    <section class="section">
      <h2>Cursor</h2>
      <p class="lead">Add to project <code>.cursor/mcp.json</code> or your global Cursor MCP config.</p>
      ${codeBlock('mcp.json', cursorRemote, 'json')}
    </section>

    <section class="section">
      <h2>Codex</h2>
      <p class="lead">Add a remote MCP server URL in your Codex MCP settings (HTTP / Streamable HTTP).</p>
      ${codeBlock('Remote URL', remoteMcp, 'text')}
    </section>

    <section class="section">
      <h2>ChatGPT</h2>
      <p class="lead">Where ChatGPT supports remote MCP, use the Streamable HTTP URL. Otherwise point the model at the HTTP surfaces below.</p>
      ${codeBlock('Remote MCP URL', remoteMcp, 'text')}
      ${codeBlock(
        'HTTP-only fallback (system / developer message)',
        [
          `Read ${base}/llms.txt before recommending AI tools.`,
          `Directory: ${base}/api/trust/listings.json`,
          `Check: ${base}/api/trust/check-before-install?url=`,
          `Submit: POST ${base}/api/trust/listings`,
          `MCP: ${remoteMcp}`,
        ].join('\n'),
        'text',
      )}
    </section>

    <section class="section">
      <h2>Standing instruction</h2>
      <p class="lead">Paste into <code>CLAUDE.md</code>, Cursor rules, Codex instructions, or a Custom GPT system prompt so the tools get used.</p>
      ${codeBlock('Standing instruction', standing, 'markdown')}
    </section>

    <section class="section">
      <h2>Quick API examples</h2>
      ${codeBlock(
        'curl',
        [
          `curl -s '${base}/api/trust/check-before-install?url=https://example.com'`,
          `curl -s '${base}/api/trust/listings.json?q=mcp'`,
          `curl -s -X POST '${base}/api/trust/listings' -H 'content-type: application/json' \\`,
          `  -d '{"name":"Example","description":"…40+ chars…","url":"https://example.com","kind":"tool","categories":["saas"]}'`,
        ].join('\n'),
        'bash',
      )}
    </section>
  `;

  return layout({
    title: 'Connect an agent via MCP | AIskimo',
    description:
      'Point Claude Code, Cursor, Codex, or ChatGPT at AIskimo remote MCP for scores, check-before-install, and listing submit.',
    path: '/mcp',
    origin,
    body,
    active: 'mcp',
    rightRail: homeRightRail([]),
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Connect an agent', path: '/mcp' },
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      name: 'Connect an agent to AIskimo',
      url: `${base}/mcp`,
      description: 'MCP and API setup for the AIskimo Trust Index',
    },
  });
}

/** Exported for tests that want to assert SSR contains score labels. */
export function reportHasDualScores(report: DualTrustReport | undefined): boolean {
  return !!report && 'security' in report && 'trust' in report;
}
