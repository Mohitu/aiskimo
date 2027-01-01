/**
 * Sponsor bookings. Live site has no real sponsors yet — every slot stays empty
 * unless a current eligible booking exists. Sample rows are preview-only.
 */

import type { SponsorPlacement } from '@/domain/sponsors/types';

/** Live bookings (empty until real sponsors exist). */
export const SPONSOR_PLACEMENTS: SponsorPlacement[] = [];

/**
 * Invented design samples from paid-spots / homepage handoff.
 * Used only when `sponsors=sample` preview flag is on — never on the default homepage.
 */
export const SAMPLE_SPONSOR_PLACEMENTS: SponsorPlacement[] = [
  {
    id: 'sample-front',
    slot: 'front_row',
    listingSlug: 'botpress',
    start: '2020-01-01T00:00:00.000Z',
    end: '2099-01-01T00:00:00.000Z',
    sample: true,
  },
  {
    id: 'sample-row-1',
    slot: 'sponsored_row',
    listingSlug: 'e2b',
    start: '2020-01-01T00:00:00.000Z',
    end: '2099-01-01T00:00:00.000Z',
    sample: true,
  },
  {
    id: 'sample-row-2',
    slot: 'sponsored_row',
    listingSlug: 'arcade',
    start: '2020-01-01T00:00:00.000Z',
    end: '2099-01-01T00:00:00.000Z',
    sample: true,
  },
  {
    id: 'sample-cat-code',
    slot: 'category',
    listingSlug: 'cursor',
    typeKey: 'code',
    start: '2020-01-01T00:00:00.000Z',
    end: '2099-01-01T00:00:00.000Z',
    sample: true,
  },
  {
    id: 'sample-search-code',
    slot: 'search',
    listingSlug: 'qodo',
    typeKey: 'code',
    start: '2020-01-01T00:00:00.000Z',
    end: '2099-01-01T00:00:00.000Z',
    sample: true,
  },
  {
    id: 'sample-ai-stats',
    slot: 'ai_stats',
    listingSlug: 'snyk',
    start: '2020-01-01T00:00:00.000Z',
    end: '2099-01-01T00:00:00.000Z',
    sample: true,
  },
];

export function resolvePlacements(opts?: {
  includeSamples?: boolean;
}): SponsorPlacement[] {
  if (opts?.includeSamples) return [...SPONSOR_PLACEMENTS, ...SAMPLE_SPONSOR_PLACEMENTS];
  return [...SPONSOR_PLACEMENTS];
}

/** True when preview should show filled sample sponsors (screenshots only). */
export function wantSampleSponsors(opts?: {
  query?: string | null;
  envFlag?: string | null;
}): boolean {
  const q = (opts?.query || '').toLowerCase();
  if (q.includes('sponsors=sample') || q === 'sample' || q.includes('sample=1')) return true;
  const env = opts?.envFlag || '';
  return env === '1' || env === 'true';
}
