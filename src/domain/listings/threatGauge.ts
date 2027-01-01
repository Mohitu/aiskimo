/**
 * Hourly threat gauge snapshot + daily archives in AISKIMO_CACHE.
 * Built from catalogue facts and stored scan evidence — no invented copy.
 */

import type { Listing } from './types';
import type { CacheKv } from './cacheKv';

export const GAUGE_CURRENT_KEY = 'gauge:current';
export const GAUGE_DAY_PREFIX = 'gauge:day:';

export type GaugeAdvisory = {
  slug: string;
  name: string;
  summary: string;
  severity?: string;
};

export type GaugeListingRef = {
  slug: string;
  name: string;
  label: string;
  checkedAt?: string;
};

export type ThreatGaugeSnapshot = {
  builtAt: string;
  hourKey: string;
  dayKey: string;
  totals: {
    published: number;
    strong: number;
    good: number;
    caution: number;
    highConcern: number;
    limitedEvidence: number;
    notChecked: number;
  };
  newTools: GaugeListingRef[];
  newlyCaution: GaugeListingRef[];
  newlyHighConcern: GaugeListingRef[];
  advisories: GaugeAdvisory[];
  /** Uncapped counts (display lists may be sliced). */
  newToolsTotal?: number;
  newlyCautionTotal?: number;
  newlyHighConcernTotal?: number;
  advisoriesTotal?: number;
  /** true when NVD fetch failed (distinct from an empty successful feed). */
  publicCvesFailed?: boolean;
  /** Optional public-feed CVE hits (keyword filter); may be empty offline. */
  publicCves: Array<{ id: string; summary: string; url: string }>;
};

/** Archive index (crawlable hub for daily gauges). */
export function gaugeArchiveIndexPath(): string {
  return '/gauge';
}

/** True when dayKey is a completed UTC day (strictly before today). */
export function isGaugeDayComplete(dayKey: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;
  return dayKey < gaugeDayKey(now);
}

/**
 * Uncapped meaningful-change count for archive indexability.
 * Standing advisory inventory is excluded — only catalogue movement counts.
 */
export function gaugeChangeCount(snapshot: ThreatGaugeSnapshot): number {
  return (
    (snapshot.newToolsTotal ?? snapshot.newTools.length) +
    (snapshot.newlyCautionTotal ?? snapshot.newlyCaution.length) +
    (snapshot.newlyHighConcernTotal ?? snapshot.newlyHighConcern.length)
  );
}

function mergeGaugeRefs(
  a: GaugeListingRef[],
  b: GaugeListingRef[],
): GaugeListingRef[] {
  const map = new Map<string, GaugeListingRef>();
  for (const row of [...a, ...b]) map.set(row.slug, row);
  return [...map.values()].sort((x, y) => x.name.localeCompare(y.name));
}

function mergeAdvisories(a: GaugeAdvisory[], b: GaugeAdvisory[]): GaugeAdvisory[] {
  const map = new Map<string, GaugeAdvisory>();
  for (const row of [...a, ...b]) map.set(`${row.slug}|${row.summary}`, row);
  return [...map.values()];
}

/** Merge an hourly snapshot into the day's accumulator (keeps earlier UTC-day events). */
export function mergeGaugeDaySnapshot(
  previous: ThreatGaugeSnapshot | null,
  current: ThreatGaugeSnapshot,
): ThreatGaugeSnapshot {
  if (!previous || previous.dayKey !== current.dayKey) return current;
  const newTools = mergeGaugeRefs(previous.newTools, current.newTools);
  const newlyCaution = mergeGaugeRefs(previous.newlyCaution, current.newlyCaution);
  const newlyHighConcern = mergeGaugeRefs(previous.newlyHighConcern, current.newlyHighConcern);
  const advisories = mergeAdvisories(previous.advisories, current.advisories);
  return {
    ...current,
    newTools: newTools.slice(0, 40),
    newlyCaution: newlyCaution.slice(0, 40),
    newlyHighConcern: newlyHighConcern.slice(0, 40),
    advisories: advisories.slice(0, 40),
    newToolsTotal: Math.max(previous.newToolsTotal ?? 0, current.newToolsTotal ?? 0, newTools.length),
    newlyCautionTotal: Math.max(
      previous.newlyCautionTotal ?? 0,
      current.newlyCautionTotal ?? 0,
      newlyCaution.length,
    ),
    newlyHighConcernTotal: Math.max(
      previous.newlyHighConcernTotal ?? 0,
      current.newlyHighConcernTotal ?? 0,
      newlyHighConcern.length,
    ),
    advisoriesTotal: Math.max(
      previous.advisoriesTotal ?? 0,
      current.advisoriesTotal ?? 0,
      advisories.length,
    ),
  };
}

/**
 * Index daily archives only when the UTC day is complete and the snapshot
 * records meaningful catalogue movement (new tools, label moves, or advisories).
 */
export function isGaugeArchiveIndexable(
  snapshot: ThreatGaugeSnapshot,
  now = new Date(),
): boolean {
  if (!isGaugeDayComplete(snapshot.dayKey, now)) return false;
  return gaugeChangeCount(snapshot) > 0;
}

export function gaugeDayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function gaugeHourKey(d = new Date()): string {
  return d.toISOString().slice(0, 13); // YYYY-MM-DDTHH
}

export function gaugeDayPath(dayKey: string): string {
  return `/gauge/${dayKey}`;
}

export function parseGaugeDayPath(pathname: string): string | null {
  const m = pathname.match(/^\/gauge\/(\d{4}-\d{2}-\d{2})$/);
  return m ? m[1] : null;
}

/** True when `iso` is in [now - hours, now] (rejects future / invalid timestamps). */
function withinHours(iso: string | undefined, now: Date, hours: number): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return false;
  const ageMs = now.getTime() - t;
  return ageMs >= 0 && ageMs <= hours * 3600_000;
}

/**
 * Hours (UTC `YYYY-MM-DDTHH`) where this many listings share a createdAt are
 * treated as bulk catalogue imports, not organic first-publishes.
 */
const BULK_CREATED_HOUR_THRESHOLD = 50;

/** UTC hour keys that look like a bulk import (not first-publish signal). */
function bulkCreatedHours(listings: Listing[]): Set<string> {
  const counts = new Map<string, number>();
  for (const l of listings) {
    if (!l.createdAt) continue;
    const hour = l.createdAt.slice(0, 13);
    if (hour.length < 13) continue;
    counts.set(hour, (counts.get(hour) ?? 0) + 1);
  }
  const bulk = new Set<string>();
  for (const [hour, n] of counts) {
    if (n >= BULK_CREATED_HOUR_THRESHOLD) bulk.add(hour);
  }
  return bulk;
}

function isFirstPublishedInWindow(
  listing: Listing,
  now: Date,
  hours: number,
  bulkHours: Set<string>,
): boolean {
  if (!withinHours(listing.createdAt, now, hours)) return false;
  const hour = listing.createdAt.slice(0, 13);
  if (bulkHours.has(hour)) return false;
  return true;
}

function ref(listing: Listing): GaugeListingRef {
  return {
    slug: listing.slug,
    name: listing.name,
    label: listing.trust?.labelText ?? 'Not checked',
    checkedAt: listing.trust?.checkedAt || listing.trust?.lastChangedAt,
  };
}

/** Pull critical/high advisory blurbs from known_vulnerabilities evidence. */
export function advisoriesFromListing(listing: Listing): GaugeAdvisory[] {
  const check = listing.trust?.checks?.find((c) => c.id === 'known_vulnerabilities');
  if (!check || !check.summary) return [];
  if (check.status !== 'fail' && check.status !== 'warn') return [];
  const evidence = check.evidence || {};
  const severity =
    typeof evidence.highestSeverity === 'string'
      ? evidence.highestSeverity
      : Array.isArray(evidence.critical) && evidence.critical.length
        ? 'critical'
        : Array.isArray(evidence.high) && evidence.high.length
          ? 'high'
          : undefined;
  return [
    {
      slug: listing.slug,
      name: listing.name,
      summary: check.summary.slice(0, 240),
      severity,
    },
  ];
}

export function buildThreatGaugeSnapshot(
  listings: Listing[],
  opts: {
    now?: Date;
    publicCves?: ThreatGaugeSnapshot['publicCves'];
    publicCvesFailed?: boolean;
  } = {},
): ThreatGaugeSnapshot {
  const now = opts.now ?? new Date();
  const published = listings.filter((l) => l.status === 'published');
  const totals = {
    published: published.length,
    strong: 0,
    good: 0,
    caution: 0,
    highConcern: 0,
    limitedEvidence: 0,
    notChecked: 0,
  };
  const newTools: GaugeListingRef[] = [];
  const newlyCaution: GaugeListingRef[] = [];
  const newlyHighConcern: GaugeListingRef[] = [];
  const advisories: GaugeAdvisory[] = [];
  const bulkHours = bulkCreatedHours(published);

  for (const l of published) {
    const label = l.trust?.label ?? 'not_checked';
    if (label === 'strong') totals.strong += 1;
    else if (label === 'good') totals.good += 1;
    else if (label === 'caution') totals.caution += 1;
    else if (label === 'high_concern') totals.highConcern += 1;
    else if (label === 'insufficient_evidence') totals.limitedEvidence += 1;
    else totals.notChecked += 1;

    if (isFirstPublishedInWindow(l, now, 24, bulkHours)) newTools.push(ref(l));
    const changed = l.trust?.lastChangedAt || l.trust?.checkedAt;
    if (label === 'caution' && withinHours(changed, now, 24)) newlyCaution.push(ref(l));
    if (label === 'high_concern' && withinHours(changed, now, 24)) newlyHighConcern.push(ref(l));
    advisories.push(...advisoriesFromListing(l));
  }

  const byName = (a: GaugeListingRef, b: GaugeListingRef) => a.name.localeCompare(b.name);
  const sortedNew = newTools.sort(byName);
  const sortedCaution = newlyCaution.sort(byName);
  const sortedHigh = newlyHighConcern.sort(byName);
  return {
    builtAt: now.toISOString(),
    hourKey: gaugeHourKey(now),
    dayKey: gaugeDayKey(now),
    totals,
    newTools: sortedNew.slice(0, 40),
    newlyCaution: sortedCaution.slice(0, 40),
    newlyHighConcern: sortedHigh.slice(0, 40),
    advisories: advisories.slice(0, 40),
    newToolsTotal: sortedNew.length,
    newlyCautionTotal: sortedCaution.length,
    newlyHighConcernTotal: sortedHigh.length,
    advisoriesTotal: advisories.length,
    publicCvesFailed: opts.publicCvesFailed === true,
    publicCves: (opts.publicCves ?? []).slice(0, 20),
  };
}

export async function storeThreatGaugeSnapshot(
  kv: CacheKv,
  snapshot: ThreatGaugeSnapshot,
): Promise<{ currentKey: string; dayKey: string }> {
  const previous = await loadThreatGaugeSnapshot(kv, snapshot.dayKey);
  const daySnapshot = mergeGaugeDaySnapshot(previous, snapshot);
  const currentBody = JSON.stringify(snapshot);
  const dayBody = JSON.stringify(daySnapshot);
  await kv.put(GAUGE_CURRENT_KEY, currentBody, {
    metadata: { builtAt: snapshot.builtAt, dayKey: snapshot.dayKey },
  });
  await kv.put(`${GAUGE_DAY_PREFIX}${snapshot.dayKey}`, dayBody, {
    metadata: { builtAt: daySnapshot.builtAt, dayKey: daySnapshot.dayKey },
  });
  return { currentKey: GAUGE_CURRENT_KEY, dayKey: `${GAUGE_DAY_PREFIX}${snapshot.dayKey}` };
}

export async function loadThreatGaugeSnapshot(
  kv: CacheKv | undefined,
  dayKey?: string,
): Promise<ThreatGaugeSnapshot | null> {
  if (!kv) return null;
  const key = dayKey ? `${GAUGE_DAY_PREFIX}${dayKey}` : GAUGE_CURRENT_KEY;
  const raw = await kv.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ThreatGaugeSnapshot;
  } catch {
    return null;
  }
}

/** List archived gauge day keys (YYYY-MM-DD) from KV, newest first. Follows list cursors. */
export async function listGaugeDayKeys(
  kv: CacheKv | undefined,
  opts: { limit?: number } = {},
): Promise<string[]> {
  if (!kv?.list) return [];
  const limit = Math.min(Math.max(opts.limit ?? 90, 1), 366);
  const days: string[] = [];
  let cursor: string | undefined;
  do {
    const listed = await kv.list({ prefix: GAUGE_DAY_PREFIX, cursor, limit: 1000 });
    for (const k of listed.keys) {
      const d = k.name.slice(GAUGE_DAY_PREFIX.length);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) days.push(d);
    }
    cursor = listed.list_complete === false ? listed.cursor : undefined;
  } while (cursor);
  days.sort((a, b) => b.localeCompare(a));
  return days.slice(0, limit);
}

/** Load indexable completed archive days (newest first). */
export async function listIndexableGaugeDayKeys(
  kv: CacheKv | undefined,
  opts: { limit?: number; now?: Date } = {},
): Promise<string[]> {
  const days = await listGaugeDayKeys(kv, { limit: opts.limit ?? 366 });
  const now = opts.now ?? new Date();
  const out: string[] = [];
  for (const day of days) {
    const snap = await loadThreatGaugeSnapshot(kv, day);
    if (snap && isGaugeArchiveIndexable(snap, now)) out.push(day);
  }
  return out;
}

/**
 * Lightweight public CVE glance from NVD recent CVE API (keyword filter).
 * Failures return [] — gauge still works from catalogue evidence.
 */
export async function fetchPublicAiCves(
  opts: { fetchImpl?: typeof fetch; limit?: number; now?: Date } = {},
): Promise<{ cves: ThreatGaugeSnapshot['publicCves']; failed: boolean }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const limit = opts.limit ?? 8;
  const now = opts.now ?? new Date();
  const start = new Date(now.getTime() - 7 * 24 * 3600_000);
  const fmt = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, '.000');
  try {
    const url =
      `https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch=artificial%20intelligence` +
      `&resultsPerPage=${limit}&pubStartDate=${encodeURIComponent(fmt(start))}` +
      `&pubEndDate=${encodeURIComponent(fmt(now))}`;
    const res = await fetchImpl(url, {
      headers: { accept: 'application/json', 'user-agent': 'AIskimoGauge/1 (+https://aiskimo.com)' },
    });
    if (!res.ok) return { cves: [], failed: true };
    const json = (await res.json()) as {
      vulnerabilities?: Array<{
        cve?: {
          id?: string;
          descriptions?: Array<{ lang?: string; value?: string }>;
          references?: Array<{ url?: string }>;
        };
      }>;
    };
    const out: ThreatGaugeSnapshot['publicCves'] = [];
    for (const row of json.vulnerabilities ?? []) {
      const id = row.cve?.id;
      if (!id) continue;
      const desc =
        row.cve?.descriptions?.find((d) => d.lang === 'en')?.value ||
        row.cve?.descriptions?.[0]?.value ||
        id;
      const ref =
        row.cve?.references?.find((r) => r.url)?.url || `https://nvd.nist.gov/vuln/detail/${id}`;
      out.push({ id, summary: desc.slice(0, 220), url: ref });
      if (out.length >= limit) break;
    }
    return { cves: out, failed: false };
  } catch {
    return { cves: [], failed: true };
  }
}

