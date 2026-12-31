/**
 * In-isolate memo for the published catalogue used by alternatives / sitemap / peers.
 * Keyed by a cheap version stamp (max updated/checked). TTL keeps Workers CPU under control.
 */

import type { Listing } from '@/domain/listings/types';
import type { Sql } from './sql';
import { catalogueVersionStamp, listAllPublished } from './listingsRepo';

const TTL_MS = 5 * 60 * 1000;

type Memo = {
  stamp: string;
  fetchedAt: number;
  listings: Listing[];
};

let memo: Memo | null = null;

/** Test helper — clear memo between cases. */
export function clearCatalogueCache(): void {
  memo = null;
}

/**
 * Return the published catalogue, refreshing at most once per TTL when the stamp moves.
 * Query budget: 1 (stamp hit + warm) or 2 (stamp miss → reload). Never N+1.
 */
export async function getPublishedCatalogue(sql: Sql): Promise<Listing[]> {
  const now = Date.now();
  if (memo && now - memo.fetchedAt < TTL_MS) {
    const stamp = await catalogueVersionStamp(sql);
    if (stamp === memo.stamp) return memo.listings;
    const listings = await listAllPublished(sql);
    memo = { stamp, fetchedAt: now, listings };
    return listings;
  }
  const [stamp, listings] = await Promise.all([
    catalogueVersionStamp(sql),
    listAllPublished(sql),
  ]);
  memo = { stamp, fetchedAt: now, listings };
  return listings;
}
