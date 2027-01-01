/** Paid placement slot ids (design/v6 START-HERE). */
export type SponsorSlotKind =
  | 'front_row'
  | 'sponsored_row'
  | 'category'
  | 'ai_stats'
  | 'search';

/** Design type keys used by category / search sponsors. */
export type SponsorTypeKey =
  | 'plat'
  | 'code'
  | 'agent'
  | 'mcp'
  | 'sec'
  | 'media'
  | 'data'
  | 'prod';

export type SponsorPlacement = {
  /** Stable id for this booking. */
  id: string;
  slot: SponsorSlotKind;
  /** Listing slug when filled; omit/empty = empty slot. */
  listingSlug?: string;
  /** Category/type for category + search slots. */
  typeKey?: SponsorTypeKey;
  /** Inclusive start (ISO date or datetime). */
  start: string;
  /** Exclusive end (ISO date or datetime). */
  end: string;
  /**
   * Preview-only invented sample. Never used on the live homepage unless
   * `?sponsors=sample` (or AISKIMO_SPONSORS_SAMPLE=1) is set for screenshots.
   */
  sample?: boolean;
};

export type SponsorEligibility = {
  /** Current deep review on file. */
  hasDeepReview: boolean;
  /** Open critical (FAIL) findings. */
  openCriticalFindings: number;
};

export function isSponsorEligible(e: SponsorEligibility): boolean {
  return e.hasDeepReview && e.openCriticalFindings <= 0;
}

export function placementActive(p: SponsorPlacement, now = new Date()): boolean {
  const t = now.getTime();
  const start = Date.parse(p.start);
  const end = Date.parse(p.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  return t >= start && t < end;
}
