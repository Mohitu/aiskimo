/**
 * Round 22 shared design components (Claude Design homepage-single-file.html).
 */

import type { Listing } from '@/domain/listings/types';
import {
  TOOL_TYPES,
  type ToolType,
  interleaveByToolType,
  toolTypeDepth,
  toolTypeForListing,
  toolTypeLabel,
} from '@/domain/listings/toolTypes';
import { listingUseTags, USE_TAG_LABELS, useTagPath } from '@/domain/listings/useTags';
import { categoryDisplayName } from '@/domain/listings/categoryLabels';
import { categoryPath } from '@/domain/listings/pagination';
import { type CheckId, type CheckResult, type CheckStatus } from '@/domain/trust/types';
import { escapeHtml } from '@/ssr/layout';
import { clipAtWord, MODAL_DESCRIPTION_MAX, topFindings } from '@/ssr/textClip';

/** Type filter → category page when one exists (crawlable href; JS still fades the wall). */
const TOOL_TYPE_CATEGORY: Partial<Record<ToolType, string>> = {
  plat: 'llm',
  code: 'coding',
  agent: 'agent',
  mcp: 'mcp',
  sec: 'security',
  media: 'voice',
  data: 'data',
  prod: 'productivity',
};

export function toolTypeCategoryHref(type: ToolType): string | null {
  const cat = TOOL_TYPE_CATEGORY[type];
  return cat ? categoryPath(cat, 1) : null;
}

const ICON_ARROW = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8H13M9 4 13 8 9 12"></path></svg>`;
const ICON_STRONG = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M8 1.5 13.5 3.6V7.6c0 3.3-2.3 5.7-5.5 6.9C4.8 13.3 2.5 10.9 2.5 7.6V3.6Z"></path><path d="M5.5 7.9 7.3 9.7 10.7 6.2"></path></svg>`;
const ICON_GOOD = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3.5 8.2 6.5 11.2 12.5 4.8"></path></svg>`;
const ICON_CAUTION = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M8 2.2 14.2 13.2H1.8Z"></path><path d="M8 6.2v3.2M8 11.2h.01"></path></svg>`;
const ICON_LIMITED = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><circle cx="8" cy="8" r="6" stroke-dasharray="2.6 2.2"></circle><path d="M5.5 8H10.5"></path></svg>`;
const ICON_HIGH = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M5.2 2.2h5.6L13.8 5.2v5.6L10.8 13.8H5.2L2.2 10.8V5.2Z"></path><path d="M8 5.5v3.2M8 10.5h.01"></path></svg>`;
export const ICON_CLOSE = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5"></path></svg>`;
export const ICON_SEARCH = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><circle cx="7" cy="7" r="4.5"></circle><path d="M10.5 10.5 14 14"></path></svg>`;

/** Design short keys ↔ CheckId for the evidence map. */
export const EMAP_CHECKS: Array<{
  key: string;
  id: CheckId;
  short: string;
  pillar: 'security' | 'trust';
}> = [
  { key: 'vuln', id: 'known_vulnerabilities', short: 'Vulnerabilities', pillar: 'security' },
  { key: 'auth', id: 'authentication', short: 'Sign-in', pillar: 'security' },
  { key: 'perm', id: 'permissions', short: 'Permissions', pillar: 'security' },
  { key: 'tls', id: 'transport_security', short: 'Transport', pillar: 'security' },
  { key: 'maint', id: 'maintenance', short: 'Upkeep', pillar: 'security' },
  { key: 'dep', id: 'dependencies_integrity', short: 'Dependencies', pillar: 'security' },
  { key: 'web', id: 'web_security_config', short: 'Web config', pillar: 'security' },
  { key: 'pub', id: 'publisher_identity', short: 'Publisher', pillar: 'trust' },
  { key: 'train', id: 'training_sharing', short: 'Training', pillar: 'trust' },
  { key: 'data', id: 'data_retention', short: 'Data handling', pillar: 'trust' },
  { key: 'priv', id: 'privacy_policy', short: 'Privacy', pillar: 'trust' },
  { key: 'disc', id: 'security_disclosure', short: 'Disclosure', pillar: 'trust' },
  { key: 'own', id: 'ownership_transparency', short: 'Ownership', pillar: 'trust' },
];

/** Featured mosaic size classes by rank (1–23) from the design .pN layout. */
export function featuredTileKind(rank: number): 'xl' | 'lg' | 'me' | 'sm' {
  if (rank === 1) return 'xl';
  if (rank <= 3) return 'lg';
  const medium = new Set([6, 7, 9, 10, 12, 14, 16, 17]);
  if (medium.has(rank)) return 'me';
  return 'sm';
}

export type StatusKind = 'high' | 'limited' | 'strong' | 'good' | 'caution' | 'unchecked';

/** Status order from START-HERE: High concern → Limited evidence → Strong → Good → Caution. */
export function statusKindForListing(listing: Listing): StatusKind {
  const report = listing.trust;
  if (!report || report.label === 'not_checked') return 'unchecked';
  const checks = report.checks ?? [];
  const anyFail =
    report.label === 'high_concern' || checks.some((c) => c.status === 'fail');
  if (anyFail) return 'high';
  const cov = report.coverage ?? report.trust?.coverage ?? report.security?.coverage ?? 0;
  if (cov < 60) return 'limited';
  const score = report.trust?.score ?? report.security?.score ?? 0;
  if (score >= 85) return 'strong';
  if (score >= 70) return 'good';
  if (score >= 50) return 'caution';
  return 'limited';
}

export function statusPillHtml(listing: Listing): string {
  const kind = statusKindForListing(listing);
  switch (kind) {
    case 'high':
      return `<span class="st high">${ICON_HIGH}High concern</span>`;
    case 'limited':
      return `<span class="st limited">${ICON_LIMITED}Limited evidence</span>`;
    case 'strong':
      return `<span class="st strong">${ICON_STRONG}Strong</span>`;
    case 'good':
      return `<span class="st good">${ICON_GOOD}Good</span>`;
    case 'caution':
      return `<span class="st caution">${ICON_CAUTION}Caution</span>`;
    default:
      return `<span class="st limited">${ICON_LIMITED}Not checked</span>`;
  }
}

function checkStatus(c: CheckResult | undefined): CheckStatus | 'unknown' {
  if (!c) return 'unknown';
  if (c.evidence?.incomplete === true) return 'unknown';
  if (c.status === 'skip') return 'unknown';
  return c.status;
}

export function coverageBarHtml(listing: Listing): string {
  const cov = listing.trust?.coverage;
  if (cov == null) {
    return `<div class="cov"><div class="covh"><span>Evidence</span><b>n/a</b></div><div class="bar" role="img" aria-label="Evidence coverage unknown"><i style="width:0%"></i><u></u></div></div>`;
  }
  const pct = Math.max(0, Math.min(100, Math.round(cov)));
  const below = pct < 60 ? ' Below 60 percent is limited evidence.' : '';
  return `<div class="cov"><div class="covh"><span>Evidence</span><b>${pct}% coverage</b></div><div class="bar" role="img" aria-label="Evidence coverage ${pct} percent.${below}"><i style="width:${pct}%"></i><u></u></div></div>`;
}

export function designEvidenceMapHtml(listing: Listing): string {
  const byId = new Map((listing.trust?.checks ?? []).map((c) => [c.id, c]));
  let pass = 0;
  let warn = 0;
  let fail = 0;
  let unknown = 0;
  const blocks = EMAP_CHECKS.map((row) => {
    const st = checkStatus(byId.get(row.id));
    const cls = st === 'pass' || st === 'warn' || st === 'fail' ? st : 'unknown';
    if (cls === 'pass') pass += 1;
    else if (cls === 'warn') warn += 1;
    else if (cls === 'fail') fail += 1;
    else unknown += 1;
    return `<span class="c ${row.key} ${cls}"><em>${escapeHtml(row.short)}</em></span>`;
  }).join('');
  const aria = `13 checks: ${pass} pass, ${warn} warn, ${fail} fail, ${unknown} unknown. Block size shows how much each check counts.`;
  return `<div class="mapw"><div class="map" role="img" aria-label="${escapeHtml(aria)}">${blocks}</div><p class="mk">13 checks. Block size is weight.</p></div>`;
}

export function findingsListHtml(listing: Listing, limit = 2): string {
  const findings = topFindings(listing, limit);
  if (!findings.length) return '';
  const items = findings
    .map((f) => {
      const st = f.status === 'unknown' || f.status === 'skip' ? 'unknown' : f.status;
      const label = st === 'unknown' ? 'UNKNOWN' : st.toUpperCase();
      return `<li class="f"><span class="fs ${st}">${label}</span><div><strong>${escapeHtml(f.title)}</strong><span>${escapeHtml(clipAtWord(f.summary, 100))}</span></div></li>`;
    })
    .join('');
  return `<ul class="fs-l">${items}</ul>`;
}

function chipItems(listing: Listing, max = 3): Array<{ label: string; href: string }> {
  const type = toolTypeForListing(listing);
  const out: Array<{ label: string; href: string }> = [];
  const seen = new Set<string>();
  const push = (label: string, href: string) => {
    const key = label.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ label, href });
  };
  if (listing.categories[0]) {
    push(categoryDisplayName(listing.categories[0]), categoryPath(listing.categories[0], 1));
  } else {
    const href = toolTypeCategoryHref(type) ?? '/directory';
    push(toolTypeLabel(type), href);
  }
  for (const tag of listingUseTags(listing)) {
    push(USE_TAG_LABELS[tag], useTagPath(tag));
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}

function chipsHtml(listing: Listing, max = 3): string {
  return `<div class="chips">${chipItems(listing, max)
    .map(
      (c) =>
        `<a class="chip" href="${escapeHtml(c.href)}">${escapeHtml(c.label)}</a>`,
    )
    .join('')}</div>`;
}

function safetyHref(origin: string, slug: string): string {
  const base = origin.replace(/\/$/, '');
  return `${base}/tools/${encodeURIComponent(slug)}/safety`;
}

function listingHref(slug: string): string {
  return `/l/${encodeURIComponent(slug)}`;
}

function fullListingLink(listing: Listing): string {
  return `<a class="lk" href="${listingHref(listing.slug)}">Full listing</a>`;
}

function numsHtml(listing: Listing): string {
  const sec = listing.trust?.security.score;
  const tru = listing.trust?.trust.score;
  return `<dl class="nums"><div><dt>Security</dt><dd>${sec == null ? 'Not scored' : sec}</dd></div><div><dt>Trust</dt><dd>${tru == null ? 'Not scored' : tru}</dd></div></dl>`;
}

export type DesignTileMode = 'featured' | 'list';

function slabHtml(listing: Listing, trustDisp: string): string {
  const trust = listing.trust?.trust.score;
  const v = trust == null ? 0 : Math.round(trust);
  return `<div class="slab" style="--v:${v}"><span>Trust</span><b>${escapeHtml(trustDisp)}</b></div>`;
}

function openButton(listing: Listing, origin: string): string {
  // Anchor keeps crawlable /tools/<slug>/safety; script.js preventDefault opens the fold modal.
  return `<a class="open" href="${safetyHref(origin, listing.slug)}" data-open="${escapeHtml(listing.slug)}">${escapeHtml(listing.name)}</a>`;
}

function reportLink(origin: string, listing: Listing): string {
  return `<a class="rep" href="${safetyHref(origin, listing.slug)}">View safety report ${ICON_ARROW}</a>`;
}

/** Featured / directory tile matching design v2 markup (article + open button + crawlable .rep). */
export function designTileHtml(
  listing: Listing,
  origin: string,
  rank: number,
  opts?: { mode?: DesignTileMode },
): string {
  const type = toolTypeForListing(listing);
  const trust = listing.trust?.trust.score;
  const trustDisp = trust == null ? 'n/a' : String(Math.round(trust));
  const mode = opts?.mode ?? 'featured';
  const featured = mode === 'featured' && rank >= 1 && rank <= 23;
  // Directory / search / use grids size every card the same (`.mos.list`), so every
  // list tile uses the medium content model: ring, description, coverage, both scores.
  // Compact `.sm` is only for featured mosaic positions (and leftover featured ranks).
  let kind: 'xl' | 'lg' | 'me' | 'sm';
  if (mode === 'list') kind = 'me';
  else if (featured) kind = featuredTileKind(rank);
  else kind = rank % 3 === 1 ? 'me' : 'sm';
  const pos = featured ? ` p${rank}` : '';
  const head = `<div class="top"><div class="hd"><span class="rk">#${rank}</span><h3>${openButton(listing, origin)}</h3></div>${slabHtml(listing, trustDisp)}</div>`;

  if (kind === 'sm') {
    return `<article class="tile sm ${type}${pos}">${head}${chipsHtml(listing, 2)}<div class="ft">${fullListingLink(listing)}${reportLink(origin, listing)}</div></article>`;
  }

  const desc = clipAtWord(listing.description, kind === 'xl' ? 220 : 140);
  const sizeClass =
    kind === 'xl' ? `lg ${type} xl` : kind === 'lg' ? `lg ${type}` : `me ${type}`;

  if (kind === 'me') {
    const cov =
      listing.trust?.coverage != null ? coverageBarHtml(listing) : '';
    return `<article class="tile ${sizeClass}${pos}">
${head}
${desc ? `<p class="ds">${escapeHtml(desc)}</p>` : ''}
<div class="btm">${cov}${numsHtml(listing)}<div class="ft">${chipsHtml(listing, 2)}${statusPillHtml(listing)}${fullListingLink(listing)}${reportLink(origin, listing)}</div></div>
</article>`;
  }

  return `<article class="tile ${sizeClass}${pos}">
${head}
${desc ? `<p class="ds">${escapeHtml(desc)}</p>` : ''}
<div class="row">${numsHtml(listing)}${coverageBarHtml(listing)}</div>
${kind === 'xl' ? designEvidenceMapHtml(listing) : ''}
${findingsListHtml(listing, 2)}
<div class="ft">${chipsHtml(listing, 3)}${statusPillHtml(listing)}${fullListingLink(listing)}${reportLink(origin, listing)}</div>
</article>`;
}

export function designTagBrick(
  listing: Listing,
  origin: string,
  opts?: { delayMs?: number; className?: string },
): string {
  const type = toolTypeForListing(listing);
  const depth = toolTypeDepth(listing.trust?.trust.score);
  const score = listing.trust?.trust.score;
  const delay =
    opts?.delayMs != null ? ` style="animation-delay:${opts.delayMs}ms"` : '';
  const extra = opts?.className ? ` ${opts.className}` : '';
  return `<a class="b ${type} ${depth}${extra}" href="${safetyHref(origin, listing.slug)}" data-open="${escapeHtml(listing.slug)}"${delay}><i></i><span>${escapeHtml(listing.name)}</span><b>${score == null ? 'n/a' : Math.round(score)}</b></a>`;
}

export function typeFilterHtml(): string {
  const all = `<button type="button" data-type="all" aria-pressed="true">All types</button>`;
  const rest = TOOL_TYPES.map((t) => {
    const href = toolTypeCategoryHref(t);
    const label = escapeHtml(toolTypeLabel(t));
    if (href) {
      return `<a class="${t}" href="${escapeHtml(href)}" data-type="${t}" aria-pressed="false"><i></i>${label}</a>`;
    }
    return `<button type="button" class="${t}" data-type="${t}" aria-pressed="false"><i></i>${label}</button>`;
  }).join('');
  return `<div class="key" role="group" aria-label="Highlight a type">${all}${rest}</div>`;
}

/** Static two-panel fold markup (same structure script.js builds) for fragment / safety embeds. */
export function designSafetyFragment(listing: Listing, opts?: { rank?: number }): string {
  const type = toolTypeForListing(listing);
  const typeLabel = toolTypeLabel(type);
  const trust = listing.trust?.trust.score;
  const sec = listing.trust?.security.score;
  const trustDisp = trust == null ? 'n/a' : String(Math.round(trust));
  const trustV = trust == null ? 0 : Math.round(trust);
  const cov = listing.trust?.coverage;
  const checkedRaw = listing.trust?.checkedAt;
  const checked = checkedRaw
    ? new Date(checkedRaw).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Unknown';
  const byId = new Map((listing.trust?.checks ?? []).map((c) => [c.id, c]));
  const hasChecks = (listing.trust?.checks?.length ?? 0) > 0;

  const ring = (cls: string, v: number, label: string, x: string) =>
    `<div class="slab ${cls}" style="--v:${v}"><span>${escapeHtml(label)}</span><b>${escapeHtml(x)}</b></div>`;

  let rings = ring(type, trustV, 'Trust', trustDisp);
  let mid = `<p class="nt">All 13 checks, with the evidence behind each one, are in the safety report for this listing.</p>`;
  let right = '';

  if (hasChecks) {
    const n = sec == null;
    rings += ring(`sc${n ? ' none' : ''}`, n ? 0 : Math.round(sec!), 'Security', n ? 'Not scored' : String(Math.round(sec!)));
    const covPct = cov == null ? 0 : Math.round(cov);
    const mapBlocks = EMAP_CHECKS.map((row) => {
      const st = checkStatus(byId.get(row.id));
      const cls = st === 'pass' || st === 'warn' || st === 'fail' ? st : 'unknown';
      return `<span class="c ${row.key} ${cls}"></span>`;
    }).join('');
    mid = `<div class="card"><div class="cov"><div class="covh"><span>Evidence</span><b>${covPct}% coverage</b></div><div class="bar"><i style="width:${covPct}%"></i><u></u></div></div><div class="halves"><span>Security checks</span><span>Trust checks</span></div><div class="map" role="img" aria-label="Map of 13 checks, listed in full beside it">${mapBlocks}</div></div>`;

    const groups: Array<[string, string]> = [
      ['fail', 'High concern'],
      ['warn', 'Needs attention'],
      ['unknown', 'Not checked'],
      ['pass', 'Passed'],
    ];
    right = `<div class="pn r"><h3>13 checks</h3>${groups
      .map(([s, l]) => {
        const rows = EMAP_CHECKS.filter((row) => {
          const st = checkStatus(byId.get(row.id));
          const cls = st === 'pass' || st === 'warn' || st === 'fail' ? st : 'unknown';
          return cls === s;
        });
        if (!rows.length) return '';
        return `<section><h4>${escapeHtml(l)} · ${rows.length}</h4><ul class="card ls">${rows
          .map((row) => {
            const result = byId.get(row.id);
            const summary = result?.summary?.trim() || 'Not checked yet.';
            // Long title matches script.js CHECKS middle column
            const long =
              row.key === 'vuln'
                ? 'Known vulnerabilities and malicious code'
                : row.key === 'auth'
                  ? 'Authentication and access control'
                  : row.key === 'perm'
                    ? 'Permissions and least privilege'
                    : row.key === 'tls'
                      ? 'Transport security'
                      : row.key === 'maint'
                        ? 'Maintenance'
                        : row.key === 'dep'
                          ? 'Dependencies and release integrity'
                          : row.key === 'web'
                            ? 'Web security configuration'
                            : row.key === 'pub'
                              ? 'Publisher identity'
                              : row.key === 'train'
                                ? 'Training and sharing'
                                : row.key === 'data'
                                  ? 'Data collection, retention and deletion'
                                  : row.key === 'priv'
                                    ? 'Privacy policy'
                                    : row.key === 'disc'
                                      ? 'Security and incident disclosure'
                                      : 'Ownership and change transparency';
            return `<li class="${s}"><i></i><div><strong>${escapeHtml(long)}</strong><span>${escapeHtml(clipAtWord(summary, 160))}</span></div></li>`;
          })
          .join('')}</ul></section>`;
      })
      .join('')}</div>`;
  }

  const rankBit = opts?.rank != null ? `#${opts.rank} · ` : '';
  const covNote = hasChecks && (cov ?? 0) < 60 ? statusPillHtml(listing) : hasChecks ? statusPillHtml(listing) : '';

  return `<div class="fold${hasChecks ? '' : ' one'}" data-slug="${escapeHtml(listing.slug)}" role="dialog" aria-modal="true" aria-labelledby="mdt" tabindex="-1">
<button type="button" class="cl" data-modal-close aria-label="Close">${ICON_CLOSE}</button>
<div class="pn l"><div class="mt"><p class="ey">${rankBit}${escapeHtml(typeLabel)}</p><h2 id="mdt">${escapeHtml(listing.name)}</h2><p class="de">${escapeHtml(clipAtWord(listing.description, MODAL_DESCRIPTION_MAX))}</p>${covNote}</div><div class="card rgs">${rings}</div>${mid}<div class="mf"><a class="btn bl" href="/tools/${encodeURIComponent(listing.slug)}/safety">View safety report</a><p>Last checked ${escapeHtml(checked)}. Automated checks, not a penetration test or certification.</p></div></div>${right}
</div>`;
}

/** Hero tag-arch from design v2 homepage.html — fixed px gap widths. */
const WALL_ROWS: Array<{
  kind: 'full' | 'gap';
  left: number;
  right?: number;
  gapPx?: number;
}> = [
  { kind: 'full', left: 8 },
  { kind: 'full', left: 10 },
  { kind: 'gap', left: 3, gapPx: 470, right: 3 },
  { kind: 'gap', left: 2, gapPx: 800, right: 2 },
  { kind: 'gap', left: 1, gapPx: 880, right: 2 },
  { kind: 'gap', left: 1, gapPx: 900, right: 1 },
  { kind: 'gap', left: 1, gapPx: 900, right: 2 },
  { kind: 'gap', left: 1, gapPx: 900, right: 2 },
  { kind: 'gap', left: 2, gapPx: 900, right: 1 },
  { kind: 'gap', left: 1, gapPx: 900, right: 2 },
  { kind: 'gap', left: 1, gapPx: 900, right: 1 },
  { kind: 'gap', left: 2, gapPx: 900, right: 1 },
];

export const HERO_WALL_COUNT = WALL_ROWS.reduce(
  (n, r) => n + r.left + (r.right ?? 0),
  0,
);

/** Score-ordered listings, interleaved by tool type so arch colours do not cluster. */
export function orderForTagArch(listings: Listing[]): Listing[] {
  const ranked = listings.map((listing) => ({
    listing,
    score: listing.trust?.trust.score ?? -1,
  }));
  ranked.sort((a, b) => b.score - a.score);
  return interleaveByToolType(ranked).map((r) => r.listing);
}

export function heroTagWallHtml(listings: Listing[], origin: string): string {
  const bricks = orderForTagArch(listings).slice(0, HERO_WALL_COUNT);
  let i = 0;
  let delay = 0;
  const take = (n: number) => {
    const slice = bricks.slice(i, i + n);
    i += n;
    return slice
      .map((l) => {
        const html = designTagBrick(l, origin, { delayMs: delay });
        delay += 22;
        return html;
      })
      .join('');
  };
  const rows = WALL_ROWS.map((row) => {
    if (row.kind === 'full') {
      return `<div class="cr full">${take(row.left)}</div>`;
    }
    return `<div class="cr"><div class="fl">${take(row.left)}</div><div class="gp" style="width:${row.gapPx ?? 900}px"></div><div class="fl">${take(row.right ?? 0)}</div></div>`;
  }).join('');
  // Mobile fallback strip (design `.lb`): first 26 of the wall set.
  const lb = bricks
    .slice(0, 26)
    .map((l, idx) => designTagBrick(l, origin, { delayMs: idx * 22 }))
    .join('');
  return `<div class="wall" aria-label="Listed tools with Trust Scores">${rows}<div class="lb">${lb}</div></div>`;
}
