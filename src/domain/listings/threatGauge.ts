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
  /** Optional public-feed CVE hits (keyword filter); may be empty offline. */
  publicCves: Array<{ id: string; summary: string; url: string }>;
};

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

function withinHours(iso: string | undefined, now: Date, hours: number): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return false;
  return now.getTime() - t <= hours * 3600_000;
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
  opts: { now?: Date; publicCves?: ThreatGaugeSnapshot['publicCves'] } = {},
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

  for (const l of published) {
    const label = l.trust?.label ?? 'not_checked';
    if (label === 'strong') totals.strong += 1;
    else if (label === 'good') totals.good += 1;
    else if (label === 'caution') totals.caution += 1;
    else if (label === 'high_concern') totals.highConcern += 1;
    else if (label === 'insufficient_evidence') totals.limitedEvidence += 1;
    else totals.notChecked += 1;

    if (withinHours(l.createdAt, now, 24)) newTools.push(ref(l));
    const changed = l.trust?.lastChangedAt || l.trust?.checkedAt;
    if (label === 'caution' && withinHours(changed, now, 24)) newlyCaution.push(ref(l));
    if (label === 'high_concern' && withinHours(changed, now, 24)) newlyHighConcern.push(ref(l));
    advisories.push(...advisoriesFromListing(l));
  }

  const byName = (a: GaugeListingRef, b: GaugeListingRef) => a.name.localeCompare(b.name);
  return {
    builtAt: now.toISOString(),
    hourKey: gaugeHourKey(now),
    dayKey: gaugeDayKey(now),
    totals,
    newTools: newTools.sort(byName).slice(0, 40),
    newlyCaution: newlyCaution.sort(byName).slice(0, 40),
    newlyHighConcern: newlyHighConcern.sort(byName).slice(0, 40),
    advisories: advisories.slice(0, 40),
    publicCves: (opts.publicCves ?? []).slice(0, 20),
  };
}

export async function storeThreatGaugeSnapshot(
  kv: CacheKv,
  snapshot: ThreatGaugeSnapshot,
): Promise<{ currentKey: string; dayKey: string }> {
  const body = JSON.stringify(snapshot);
  await kv.put(GAUGE_CURRENT_KEY, body, {
    metadata: { builtAt: snapshot.builtAt, dayKey: snapshot.dayKey },
  });
  await kv.put(`${GAUGE_DAY_PREFIX}${snapshot.dayKey}`, body, {
    metadata: { builtAt: snapshot.builtAt, dayKey: snapshot.dayKey },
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

/**
 * Lightweight public CVE glance from NVD recent CVE API (keyword filter).
 * Failures return [] — gauge still works from catalogue evidence.
 */
export async function fetchPublicAiCves(
  opts: { fetchImpl?: typeof fetch; limit?: number } = {},
): Promise<ThreatGaugeSnapshot['publicCves']> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const limit = opts.limit ?? 8;
  try {
    const url = `https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch=artificial%20intelligence&resultsPerPage=${limit}`;
    const res = await fetchImpl(url, {
      headers: { accept: 'application/json', 'user-agent': 'AIskimoGauge/1 (+https://aiskimo.com)' },
    });
    if (!res.ok) return [];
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
    return out;
  } catch {
    return [];
  }
}

