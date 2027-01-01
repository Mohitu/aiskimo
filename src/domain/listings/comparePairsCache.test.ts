import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import { createMemoryCacheKv } from './cacheKv';
import {
  buildAndStoreComparePairsIndex,
  buildComparePairsIndex,
  clearComparePairsMemo,
  compareListingKvKey,
  comparePairKvKey,
  isAllowedComparePairFromKv,
  loadCompareListingShard,
  loadCompareListingsBySlug,
  loadComparePairShard,
  loadComparePeerSlugs,
  slimListingForCompare,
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
        evidence: { bulky: 'x'.repeat(5000) },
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
  it('stores light index plus pair/listing shards for zero-DB reads', async () => {
    clearComparePairsMemo();
    const a = listing('alpha', scored('strong', 88, 'pass'));
    const b = listing('beta', scored('good', 70, 'warn'));
    const pool = [a, b, listing('thin')];
    const live = buildComparePairs(pool);
    expect(live.length).toBeGreaterThan(0);
    const index = buildComparePairsIndex(pool);
    expect(index.pairs.length).toBe(live.length);
    expect(index.listings).toBeUndefined();
    for (const pair of live) {
      expect(index.pairs).toContain(comparePairKey(pair.a, pair.b));
    }
    const kv = createMemoryCacheKv();
    const stored = await buildAndStoreComparePairsIndex(kv, pool, undefined, { shards: true });
    expect(stored.pairs).toBe(live.length);
    expect(stored.listings).toBeGreaterThan(0);
    expect(await isAllowedComparePairFromKv(kv, 'alpha', 'beta')).toBe(true);
    expect(isAllowedComparePair(a, b, pool)).toBe(true);
    expect(await isAllowedComparePairFromKv(kv, 'alpha', 'missing-tool')).toBe(false);

    const pair = await loadComparePairShard(kv, 'alpha', 'beta');
    expect(pair?.a.slug).toBe('alpha');
    expect(pair?.b.slug).toBe('beta');
    expect(pair?.a.trust?.checks?.some((c) => c.id === 'permissions')).toBe(true);
    expect(await kv.get(comparePairKvKey('alpha', 'beta'))).toBeTruthy();

    const shard = await loadCompareListingShard(kv, 'alpha');
    expect(shard?.listing.slug).toBe('alpha');
    expect(shard?.peers.some((p) => p.slug === 'beta')).toBe(true);
    expect(await kv.get(compareListingKvKey('alpha'))).toBeTruthy();

    const peers = await loadComparePeerSlugs(kv, 'alpha');
    expect(peers).toContain('beta');
    const hydrated = await loadCompareListingsBySlug(kv, ['alpha', 'beta', 'missing']);
    expect(hydrated?.map((l) => l.slug).sort()).toEqual(['alpha', 'beta']);
  });

  it('keeps check summaries but drops bulky evidence in compare slim bodies', () => {
    const row = slimListingForCompare(listing('alpha', scored('strong', 88, 'pass')));
    const check = row.trust?.checks?.find((c) => c.id === 'transport_security');
    expect(check?.summary).toBe('HTTPS ok');
    expect(check?.evidence?.bulky).toBeUndefined();
  });

  it('answers disallowed pairs without needing listing bodies', async () => {
    clearComparePairsMemo();
    const pool = [
      listing('alpha', scored('strong', 88, 'pass')),
      listing('beta', scored('good', 70, 'warn')),
    ];
    const kv = createMemoryCacheKv();
    await buildAndStoreComparePairsIndex(kv, pool, undefined, { shards: true });
    expect(await isAllowedComparePairFromKv(kv, 'nope-a', 'nope-b')).toBe(false);
    expect(await loadComparePairShard(kv, 'nope-a', 'nope-b')).toBeNull();
  });

  it('index-only store skips shards when shards:false', async () => {
    clearComparePairsMemo();
    const pool = [
      listing('alpha', scored('strong', 88, 'pass')),
      listing('beta', scored('good', 70, 'warn')),
    ];
    const kv = createMemoryCacheKv();
    const stored = await buildAndStoreComparePairsIndex(kv, pool, undefined, { shards: false });
    expect(stored.keys).toEqual(['compare:v1:index']);
    expect(await loadComparePairShard(kv, 'alpha', 'beta')).toBeNull();
    expect(await isAllowedComparePairFromKv(kv, 'alpha', 'beta')).toBe(true);
  });
});
