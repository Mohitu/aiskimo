/**
 * Shared text helpers for SSR tiles / fragments (avoids circular imports).
 */

import type { Listing } from '@/domain/listings/types';
import { CHECK_TITLES, type CheckResult, type CheckStatus } from '@/domain/trust/types';

const WEAK_CLIP_TAIL =
  /^(?:a|an|the|and|or|but|to|of|for|in|on|at|by|with|from|as|is|are|be|into|onto|over|under|via|vs|vs\.|its|their|our|your|than|then|that|this|these|those|such|per)$/i;

/**
 * Modal left-panel `.mt .de` budget matches design v3 samples at 1440×900:
 * max ~79 chars / 2 lines (15px / 22.5px). Longer real copy must not push
 * the disclaimer below the 752px fold.
 */
export const MODAL_DESCRIPTION_MAX = 90;

/** Replace em dashes in rendered/product copy (U+2014). */
export function stripEmDashes(value: string): string {
  return value.replace(/\s*\u2014\s*/g, ' - ');
}

/** Clip prose on a word boundary so mosaic descriptions never end mid-word. */
export function clipAtWord(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  const slice = t.slice(0, max + 1);
  const sp = slice.lastIndexOf(' ');
  let base = sp >= Math.floor(max * 0.55) ? slice.slice(0, sp) : t.slice(0, max);
  base = base.replace(/[\s.,;:]+$/g, '');
  const parts = base.split(' ');
  while (parts.length > 1 && WEAK_CLIP_TAIL.test(parts[parts.length - 1]!)) {
    parts.pop();
  }
  const out = parts.join(' ').replace(/[\s.,;:]+$/g, '');
  return `${out}…`;
}

export type MosaicFinding = {
  title: string;
  summary: string;
  status: CheckStatus | 'unknown';
};

function findingStatus(c: CheckResult): CheckStatus | 'unknown' {
  if (c.evidence?.incomplete === true) return 'unknown';
  if (c.status === 'skip') return 'unknown';
  return c.status;
}

/**
 * Prefer fail → warn → unknown → pass; skip bland all-pass noise when richer findings exist.
 */
export function topFindings(listing: Listing, limit = 2): MosaicFinding[] {
  const checks = listing.trust?.checks ?? [];
  if (!checks.length) return [];
  const order: Record<string, number> = { fail: 0, warn: 1, unknown: 2, pass: 3, skip: 4 };
  const ranked = [...checks].sort((a, b) => {
    const sa = findingStatus(a);
    const sb = findingStatus(b);
    const d = (order[sa] ?? 9) - (order[sb] ?? 9);
    if (d !== 0) return d;
    return (CHECK_TITLES[a.id] ?? a.id).localeCompare(CHECK_TITLES[b.id] ?? b.id);
  });
  const interesting = ranked.filter((c) => {
    const st = findingStatus(c);
    return st === 'fail' || st === 'warn' || st === 'unknown';
  });
  const pick = (interesting.length ? interesting : ranked).slice(0, limit);
  return pick.map((c) => {
    let summary = c.summary || c.scoringNote || '';
    const incomplete = c.evidence?.incomplete === true;
    const rateLimited =
      incomplete &&
      (c.evidence?.status === 429 ||
        c.evidence?.status === 503 ||
        /429|rate\s*limit/i.test(summary));
    if (rateLimited || /HTTP\s*429|GitHub API returned\s*429|rate\s*limit/i.test(summary)) {
      summary = 'Check not completed (rate limited); will retry.';
    } else if (incomplete && summary.startsWith('Check not completed') === false) {
      summary = 'Check not completed.';
    }
    return {
      title: CHECK_TITLES[c.id] ?? c.id,
      summary,
      status: findingStatus(c),
    };
  });
}
