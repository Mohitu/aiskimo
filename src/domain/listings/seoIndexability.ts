import { findAlternatives } from './alternatives';
import type { Listing } from './types';

/** Same display limit for /alternatives HTML, .md, .json, and sitemap decisions. */
export const ALTERNATIVES_DISPLAY_LIMIT = 30;

/**
 * Completed, current-methodology scan suitable for indexable safety pages.
 * "Insufficient evidence" at any coverage is treated as unscanned.
 */
export function hasIndexableScan(listing: Listing): boolean {
  const report = listing.trust;
  if (!report) return false;
  if (report.label === 'not_checked') return false;
  if (report.label === 'insufficient_evidence') return false;
  if (report.stale) return false;
  return true;
}

export function isSafetyIndexable(listing: Listing): boolean {
  return listing.status === 'published' && hasIndexableScan(listing);
}

/** Alternatives actually shown on the alternatives page (shared across HTML/md/json/sitemap). */
export function displayedAlternatives(
  listing: Listing,
  pool: Listing[],
  limit = ALTERNATIVES_DISPLAY_LIMIT,
): Listing[] {
  return findAlternatives(listing, pool, limit);
}

/**
 * Index alternatives pages only when at least `min` of the displayed alternatives
 * have an indexable scan. Insufficient-evidence subjects are never indexable, and
 * insufficient-evidence peers do not count toward the scanned minimum.
 */
export function isAlternativesIndexable(
  listing: Listing,
  pool: Listing[],
  min = 3,
  limit = ALTERNATIVES_DISPLAY_LIMIT,
): boolean {
  if (listing.status !== 'published') return false;
  // Insufficient-evidence subjects never get an indexable alternatives page.
  if (listing.trust?.label === 'insufficient_evidence') return false;
  const displayed = displayedAlternatives(listing, pool, limit);
  // Peers with insufficient_evidence do not count (hasIndexableScan is false for them).
  return displayed.filter(hasIndexableScan).length >= min;
}

function altSecurity(listing: Listing): number {
  return listing.trust?.security.score ?? -1;
}

function altTrust(listing: Listing): number {
  return listing.trust?.trust.score ?? -1;
}

/** Same ordering as findAlternatives after the shared-category key. */
function compareAltPeer(a: Listing, b: Listing): number {
  const sd = altSecurity(b) - altSecurity(a);
  if (sd !== 0) return sd;
  const td = altTrust(b) - altTrust(a);
  if (td !== 0) return td;
  return a.name.localeCompare(b.name);
}

type ScoredPeer = { listing: Listing; shared: number; security: number; trust: number };

function compareScored(a: ScoredPeer, b: ScoredPeer): number {
  if (b.shared !== a.shared) return b.shared - a.shared;
  if (b.security !== a.security) return b.security - a.security;
  if (b.trust !== a.trust) return b.trust - a.trust;
  return a.listing.name.localeCompare(b.listing.name);
}

/**
 * Insert into a fixed-size descending buffer (keeps the best `limit` peers).
 * Avoids sorting every peer bucket for every listing.
 */
function pushTop(buf: ScoredPeer[], peer: ScoredPeer, limit: number): void {
  if (buf.length < limit) {
    buf.push(peer);
    buf.sort(compareScored);
    return;
  }
  const worst = buf[buf.length - 1]!;
  if (compareScored(peer, worst) >= 0) return;
  buf[buf.length - 1] = peer;
  buf.sort(compareScored);
}

/**
 * Precompute which listing slugs get an indexable /alternatives URL.
 * Builds category/kind indexes once and selects top-N peers without a full
 * per-listing sort of the candidate pool (sitemap CPU budget).
 */
export function indexableAlternativesSlugs(
  published: Listing[],
  min = 3,
  limit = ALTERNATIVES_DISPLAY_LIMIT,
): Set<string> {
  const byCategory = new Map<string, Listing[]>();
  const byKind = new Map<string, Listing[]>();
  const indexableIds = new Set<string>();

  for (const l of published) {
    if (l.status !== 'published') continue;
    if (hasIndexableScan(l)) indexableIds.add(l.id);
    for (const c of l.categories) {
      const arr = byCategory.get(c);
      if (arr) arr.push(l);
      else byCategory.set(c, [l]);
    }
    const kindArr = byKind.get(l.kind);
    if (kindArr) kindArr.push(l);
    else byKind.set(l.kind, [l]);
  }

  // Pre-sort buckets so the common single-category path is a linear scan.
  for (const arr of byCategory.values()) arr.sort(compareAltPeer);
  for (const arr of byKind.values()) arr.sort(compareAltPeer);

  const out = new Set<string>();
  for (const listing of published) {
    if (listing.status !== 'published') continue;
    if (listing.trust?.label === 'insufficient_evidence') continue;

    const cats = listing.categories;
    // Fast path: one category — peers already sorted by security/trust/name;
    // shared is identical (1) for every same-category peer, so order matches findAlternatives.
    if (cats.length === 1) {
      const catPeers = byCategory.get(cats[0]!) ?? [];
      let taken = 0;
      let scanned = 0;
      const seen = new Set<string>();
      for (const peer of catPeers) {
        if (peer.id === listing.id) continue;
        seen.add(peer.id);
        taken += 1;
        if (indexableIds.has(peer.id)) scanned += 1;
        if (taken >= limit) break;
      }
      if (taken < limit) {
        for (const peer of byKind.get(listing.kind) ?? []) {
          if (peer.id === listing.id || seen.has(peer.id)) continue;
          taken += 1;
          if (indexableIds.has(peer.id)) scanned += 1;
          if (taken >= limit) break;
        }
      }
      if (scanned >= min) out.add(listing.slug);
      continue;
    }

    // Multi-category: shared counts differ — keep a bounded top-N buffer.
    const top: ScoredPeer[] = [];
    const seen = new Set<string>();
    const catSet = new Set(cats);
    for (const c of cats) {
      for (const peer of byCategory.get(c) ?? []) {
        if (peer.id === listing.id || seen.has(peer.id)) continue;
        seen.add(peer.id);
        let shared = 0;
        for (const pc of peer.categories) if (catSet.has(pc)) shared += 1;
        pushTop(
          top,
          {
            listing: peer,
            shared,
            security: altSecurity(peer),
            trust: altTrust(peer),
          },
          limit,
        );
      }
    }
    for (const peer of byKind.get(listing.kind) ?? []) {
      if (peer.id === listing.id || seen.has(peer.id)) continue;
      seen.add(peer.id);
      let shared = 0;
      for (const pc of peer.categories) if (catSet.has(pc)) shared += 1;
      pushTop(
        top,
        {
          listing: peer,
          shared,
          security: altSecurity(peer),
          trust: altTrust(peer),
        },
        limit,
      );
    }
    if (top.length < min) continue;
    let scanned = 0;
    for (const row of top) {
      if (indexableIds.has(row.listing.id)) scanned += 1;
    }
    if (scanned >= min) out.add(listing.slug);
  }
  return out;
}
