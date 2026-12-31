/**
 * Evidence map treemap: 13 checks as weighted blocks (Security | Trust).
 */

import {
  CHECK_TITLES,
  SECURITY_WEIGHTS,
  TRUST_WEIGHTS,
  type CheckId,
  type CheckResult,
  type CheckStatus,
  type SecurityCheckId,
  type TrustCheckId,
} from '@/domain/trust/types';
import type { Listing } from '@/domain/listings/types';
import { escapeHtml } from '@/ssr/layout';

/** Display order and short labels for the mockup map. */
const SECURITY_ORDER: Array<{ id: SecurityCheckId; short: string }> = [
  { id: 'known_vulnerabilities', short: 'Vulnerabilities' },
  { id: 'transport_security', short: 'Transport' },
  { id: 'maintenance', short: 'Upkeep' },
  { id: 'web_security_config', short: 'Web config' },
  { id: 'authentication', short: 'Sign-in' },
  { id: 'permissions', short: 'Permissions' },
  { id: 'dependencies_integrity', short: 'Dependencies' },
];

const TRUST_ORDER: Array<{ id: TrustCheckId; short: string }> = [
  { id: 'publisher_identity', short: 'Publisher' },
  { id: 'data_retention', short: 'Data handling' },
  { id: 'ownership_transparency', short: 'Ownership' },
  { id: 'privacy_policy', short: 'Privacy' },
  { id: 'training_sharing', short: 'Training' },
  { id: 'security_disclosure', short: 'Disclosure' },
];

function statusGlyph(status: CheckStatus | 'unchecked'): string {
  switch (status) {
    case 'pass':
      return '✓';
    case 'warn':
      return '!';
    case 'fail':
      return '✕';
    case 'unknown':
    case 'skip':
    case 'unchecked':
    default:
      return '?';
  }
}

function resolveStatus(
  checksById: Map<CheckId, CheckResult>,
  id: CheckId,
): CheckStatus | 'unchecked' {
  const c = checksById.get(id);
  if (!c) return 'unchecked';
  if (c.evidence?.incomplete === true) return 'unchecked';
  return c.status;
}

function blockHtml(
  id: CheckId,
  short: string,
  weight: number,
  status: CheckStatus | 'unchecked',
  flexBasis: number,
): string {
  const title = CHECK_TITLES[id] ?? short;
  const cls = status === 'unchecked' ? 'unchecked' : status;
  return `<div class="emap-block status-${cls}" style="flex-grow:${weight};flex-basis:${flexBasis}%" title="${escapeHtml(title)}: ${escapeHtml(status)}">
    <span class="emap-glyph" aria-hidden="true">${statusGlyph(status)}</span>
    <span class="emap-label">${escapeHtml(short)}</span>
  </div>`;
}

function pillarColumn(
  pillar: 'security' | 'trust',
  items: Array<{ id: CheckId; short: string; weight: number }>,
  checksById: Map<CheckId, CheckResult>,
): string {
  const total = items.reduce((s, i) => s + i.weight, 0) || 1;
  const blocks = items
    .map((item) => {
      const status = resolveStatus(checksById, item.id);
      const pct = Math.max(8, Math.round((item.weight / total) * 100));
      return blockHtml(item.id, item.short, item.weight, status, pct);
    })
    .join('');
  const heading = pillar === 'security' ? 'Security checks' : 'Trust checks';
  return `<div class="emap-pillar emap-${pillar}">
    <p class="emap-pillar-label">${heading}</p>
    <div class="emap-blocks" role="list">${blocks}</div>
  </div>`;
}

/** Full evidence map for large tiles and safety/report views. */
export function evidenceMapHtml(
  listing: Listing,
  opts?: { showHeadings?: boolean; caption?: boolean },
): string {
  const checks = listing.trust?.checks ?? [];
  const byId = new Map<CheckId, CheckResult>();
  for (const c of checks) byId.set(c.id, c);

  const securityItems = SECURITY_ORDER.map((row) => ({
    id: row.id as CheckId,
    short: row.short,
    weight: SECURITY_WEIGHTS[row.id],
  }));
  const trustItems = TRUST_ORDER.map((row) => ({
    id: row.id as CheckId,
    short: row.short,
    weight: TRUST_WEIGHTS[row.id],
  }));

  const showHeadings = opts?.showHeadings !== false;
  const caption =
    opts?.caption === false
      ? ''
      : `<p class="emap-caption">13 checks. Block size is weight.</p>`;

  return `<div class="emap" aria-label="Evidence map">
    <div class="emap-split">
      ${
        showHeadings
          ? pillarColumn('security', securityItems, byId) +
            pillarColumn('trust', trustItems, byId)
          : `<div class="emap-pillar emap-security"><div class="emap-blocks" role="list">${securityItems
              .map((item) => {
                const status = resolveStatus(byId, item.id);
                const total = securityItems.reduce((s, i) => s + i.weight, 0) || 1;
                const pct = Math.max(8, Math.round((item.weight / total) * 100));
                return blockHtml(item.id, item.short, item.weight, status, pct);
              })
              .join('')}</div></div>
            <div class="emap-pillar emap-trust"><div class="emap-blocks" role="list">${trustItems
              .map((item) => {
                const status = resolveStatus(byId, item.id);
                const total = trustItems.reduce((s, i) => s + i.weight, 0) || 1;
                const pct = Math.max(8, Math.round((item.weight / total) * 100));
                return blockHtml(item.id, item.short, item.weight, status, pct);
              })
              .join('')}</div></div>`
      }
    </div>
    ${caption}
  </div>`;
}

/** Compact map without pillar headings (large mosaic tile). */
export function evidenceMapCompactHtml(listing: Listing): string {
  return evidenceMapHtml(listing, { showHeadings: false, caption: true });
}
