import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';

function scoreOrNeg(report: DualTrustReport | undefined, pillar: 'security' | 'trust'): number {
  const s = report?.[pillar]?.score;
  return s == null ? -1 : s;
}

/**
 * Alternatives for a listing: same category or kind, ranked by security score
 * then trust score — using real check data, not votes.
 */
export function findAlternatives(listing: Listing, pool: Listing[], limit = 12): Listing[] {
  const cats = new Set(listing.categories);
  return pool
    .filter((l) => l.status === 'published' && l.id !== listing.id)
    .map((l) => {
      const shared = l.categories.filter((c) => cats.has(c)).length;
      const kindBonus = l.kind === listing.kind ? 1 : 0;
      const security = scoreOrNeg(l.trust, 'security');
      const trust = scoreOrNeg(l.trust, 'trust');
      return { l, shared, kindBonus, security, trust };
    })
    .filter((x) => x.shared > 0 || x.kindBonus > 0)
    .sort((a, b) => {
      if (b.shared !== a.shared) return b.shared - a.shared;
      if (b.security !== a.security) return b.security - a.security;
      if (b.trust !== a.trust) return b.trust - a.trust;
      return a.l.name.localeCompare(b.l.name);
    })
    .slice(0, limit)
    .map((x) => x.l);
}

export function listingsBuiltWith(tool: string, pool: Listing[]): Listing[] {
  const key = tool.trim().toLowerCase();
  return pool
    .filter((l) => l.status === 'published' && l.builtWith.map((b) => b.toLowerCase()).includes(key))
    .sort((a, b) => scoreOrNeg(b.trust, 'security') - scoreOrNeg(a.trust, 'security'));
}
