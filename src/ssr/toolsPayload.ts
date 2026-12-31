/**
 * Build the TOOLS map consumed by design v2 script.js (window.__AISKIMO_TOOLS__).
 * Shape matches /design/v2/script.js sample data; values come from persisted listings.
 */

import type { Listing } from '@/domain/listings/types';
import { listingUseTags, USE_TAG_LABELS } from '@/domain/listings/useTags';
import { categoryDisplayName } from '@/domain/listings/categoryLabels';
import { toolTypeForListing } from '@/domain/listings/toolTypes';
import { CHECK_TITLES, type CheckId, type CheckResult, type CheckStatus } from '@/domain/trust/types';
import { EMAP_CHECKS } from '@/ssr/designComponents';
import { clipAtWord, MODAL_DESCRIPTION_MAX } from '@/ssr/textClip';

export type ToolCheckTuple = [status: string, summary: string];

export type ToolPayload = {
  n: string;
  s: number;
  ty: string;
  d: string;
  u: string;
  r?: number;
  slug: string;
  sec: number | 'n/a';
  cov?: number;
  checked?: string;
  c?: Record<string, ToolCheckTuple>;
};

function checkStatus(c: CheckResult | undefined): CheckStatus | 'unknown' {
  if (!c) return 'unknown';
  if (c.evidence?.incomplete === true) return 'unknown';
  if (c.status === 'skip') return 'unknown';
  return c.status;
}

function formatChecked(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function useSearchBlob(listing: Listing): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  const push = (s: string) => {
    const k = s.trim().toLowerCase();
    if (!k || seen.has(k)) return;
    seen.add(k);
    parts.push(s.trim());
  };
  if (listing.categories[0]) push(categoryDisplayName(listing.categories[0]));
  for (const tag of listingUseTags(listing)) push(USE_TAG_LABELS[tag]);
  return parts.join(' ');
}

/** Convert one listing into a v2 TOOLS entry. Key = slug. */
export function listingToToolPayload(listing: Listing, rank?: number): ToolPayload {
  const type = toolTypeForListing(listing);
  const trust = listing.trust?.trust.score;
  const sec = listing.trust?.security.score;
  const cov = listing.trust?.coverage;
  const byId = new Map((listing.trust?.checks ?? []).map((c) => [c.id, c]));
  const hasChecks = (listing.trust?.checks?.length ?? 0) > 0;

  const tool: ToolPayload = {
    n: listing.name,
    s: trust == null ? 0 : Math.round(trust),
    ty: type,
    d: clipAtWord(listing.description ?? '', MODAL_DESCRIPTION_MAX),
    u: useSearchBlob(listing),
    slug: listing.slug,
    sec: sec == null ? 'n/a' : Math.round(sec),
  };
  if (rank != null && rank > 0) tool.r = rank;
  if (cov != null) tool.cov = Math.round(cov);
  const checked = formatChecked(listing.trust?.checkedAt);
  if (checked) tool.checked = checked;

  if (hasChecks) {
    const c: Record<string, ToolCheckTuple> = {};
    for (const row of EMAP_CHECKS) {
      const result = byId.get(row.id as CheckId);
      const st = checkStatus(result);
      const status = st === 'pass' || st === 'warn' || st === 'fail' ? st : 'unknown';
      let summary =
        result?.summary?.trim() ||
        (status === 'unknown' ? 'Not checked yet.' : CHECK_TITLES[row.id] ?? row.short);
      // Never expose raw 429 / rate-limit wording in client TOOLS payload.
      if (
        /429|rate\s*limit|Advisories query returned/i.test(summary) ||
        result?.evidence?.status === 429 ||
        result?.evidence?.status === 503
      ) {
        summary = 'Check not completed (rate limited); will retry.';
      } else if (result?.evidence?.incomplete === true && !summary.startsWith('Check not completed')) {
        summary = 'Check not completed.';
      }
      c[row.key] = [status, summary];
    }
    tool.c = c;
  }
  return tool;
}

/** Build TOOLS map keyed by slug for all provided listings (rank by trust order). */
export function toolsPayloadFromListings(listings: Listing[]): Record<string, ToolPayload> {
  const published = listings.filter((l) => l.status === 'published');
  const ranked = [...published].sort(
    (a, b) => (b.trust?.trust.score ?? -1) - (a.trust?.trust.score ?? -1),
  );
  const out: Record<string, ToolPayload> = {};
  ranked.forEach((l, i) => {
    out[l.slug] = listingToToolPayload(l, i + 1);
  });
  return out;
}

/** Inline script tag that sets window.__AISKIMO_TOOLS__ before aiskimo-ui.js runs. */
export function toolsBootstrapScript(tools: Record<string, ToolPayload>): string {
  const json = JSON.stringify(tools).replace(/</g, '\\u003c');
  return `<script>window.__AISKIMO_TOOLS__=${json};</script>`;
}
