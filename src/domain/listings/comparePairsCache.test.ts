import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import { createMemoryCacheKv } from './cacheKv';
import {
  buildAndStoreComparePairsIndex,
  buildComparePairsIndex,
  clearComparePairsMemo,
  isAllowedComparePairFromKv,
  loadCompareListingsBySlug,
  loadComparePeerSlugs,
} from './comparePairsCache';
import { buildComparePairs, comparePairKey, isAllowedComparePair } from './scalePages';

function listing(slug: string, trust?: DualTrustReport): Listing {
  return {
    id: slug,
    slug,
    name: slug,
    description: 'A realistic tool description long enough for SEO gates and catalogue pages here.',
    url: `https://example.com/${slug}`,
    kind: 'mcp_server',
    categories: ['mcp'],
    builtWith: ['mcp'],
    submittedBy: 'seed',
    status: 'published',
    host: 'example.com',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    trust,
  };
}

function scored(
  label: DualTrustReport['label'],
  score: number,
  permStatus: 'pass' | 'warn' = 'warn',
): DualTrustReport {
  const base = emptyReport('2026-12-31T00:00:00.000Z');
  return {
    ...base,
    label,
    labelText: label === 'strong' ? 'Strong' : 'Good',
    coverage: 80,
    stale: false,
    trust: { ...base.trust, score, coverage: 80 },
    security: { ...base.security, score, coverage: 80 },
    checks: [
      {
        id: 'transport_security',
        pillar: 'security',
        status: 'pass',
        summary: 'HTTPS ok',
        evidence: {},
        points: 10,
        maxPoints: 10,
        scoringNote: 'pass',
      },
      {
        id: 'permissions',
        pillar: 'security',
        status: permStatus,
        summary: permStatus === 'pass' ? 'No risky tools declared.' : 'MCP manifest declares shell tool.',
        evidence:
          permStatus === 'pass'
            ? { risky: [], toolNames: [] }
            : { risky: ['shell'], toolNames: ['shell_exec'] },
        points: permStatus === 'pass' ? 20 : 10,
        maxPoints: 20,
        scoringNote: permStatus,
      },
      {
        id: 'privacy_policy',
        pillar: 'trust',
        status: 'pass',
        summary: 'Privacy policy found.',
        evidence: {},
        points: 15,
        maxPoints: 15,
        scoringNote: 'pass',
      },
    ],
  };
}

describe('comparePairsCache', () => {
  it('stores the same allowed pairs the live helper would accept', async () => {
    clearComparePairsMemo();
    const a = listing('alpha', scored('strong', 88, 'pass'));
    const b = listing('beta', scored('good', 70, 'warn'));
    const pool = [a, b, listing('thin')];
    const live = buildComparePairs(pool);
    expect(live.length).toBeGreaterThan(0);
    const index = buildComparePairsIndex(pool);
    expect(index.pairs.length).toBe(live.length);
    for (const pair of live) {
      expect(index.pairs).toContain(comparePairKey(pair.a, pair.b));
    }
    const kv = createMemoryCacheKv();
    await buildAndStoreComparePairsIndex(kv, pool);
    expect(await isAllowedComparePairFromKv(kv, 'alpha', 'beta')).toBe(true);
    expect(isAllowedComparePair(a, b, pool)).toBe(true);
    expect(await isAllowedComparePairFromKv(kv, 'alpha', 'missing-tool')).toBe(false);
    const peers = await loadComparePeerSlugs(kv, 'alpha');
    expect(peers).toContain('beta');
    expect(index.listings.alpha?.slug).toBe('alpha');
    expect(index.listings.beta?.slug).toBe('beta');
    const hydrated = await loadCompareListingsBySlug(kv, ['alpha', 'beta', 'missing']);
    expect(hydrated?.map((l) => l.slug).sort()).toEqual(['alpha', 'beta']);
  });

  it('answers disallowed pairs without needing listing bodies', async () => {
    clearComparePairsMemo();
    const pool = [
      listing('alpha', scored('strong', 88, 'pass')),
      listing('beta', scored('good', 70, 'warn')),
    ];
    const kv = createMemoryCacheKv();
    await buildAndStoreComparePairsIndex(kv, pool);
    expect(await isAllowedComparePairFromKv(kv, 'nope-a', 'nope-b')).toBe(false);
  });
});
