import { describe, expect, it, beforeEach } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import { createMemoryCacheKv } from './cacheKv';
import {
  ALTS_KV_META,
  ALTS_KV_TOP,
  buildAndStoreAltsCandidateIndex,
  clearAltsCandidateMemo,
  loadPeerPoolForListing,
  slimListingForAlts,
} from './altsCandidateIndex';
import { displayedAlternatives } from './seoIndexability';

const trust = {
  ...emptyReport('2026-06-01T00:00:00.000Z'),
  label: 'caution',
  labelText: 'Caution',
  coverage: 80,
  security: {
    ...emptyReport().security,
    score: 70,
    checks: [{ id: 'x', pillar: 'security' } as never],
  },
} as DualTrustReport;

function listing(i: number, category: string, kind: Listing['kind'] = 'tool'): Listing {
  return {
    id: `id-${i}`,
    slug: `tool-${i}`,
    name: `Tool ${i}`,
    description: `Description for tool ${i} long enough for listing rows.`,
    url: `https://example.com/t/${i}`,
    kind,
    categories: [category],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'example.com',
    trust: {
      ...trust,
      security: { ...trust.security, score: 50 + i },
    },
  };
}

describe('alternatives candidate KV index (Round 10)', () => {
  beforeEach(() => {
    clearAltsCandidateMemo();
  });

  it('cron builder writes category, kind, top, and meta keys', async () => {
    const kv = createMemoryCacheKv();
    const listings = [
      listing(1, 'saas'),
      listing(2, 'saas'),
      listing(3, 'mcp', 'mcp_server'),
      listing(4, 'mcp', 'mcp_server'),
    ];
    const result = await buildAndStoreAltsCandidateIndex(kv, listings);
    expect(result.categories).toBe(2);
    expect(result.kinds).toBe(2);
    expect(result.keys).toContain(ALTS_KV_META);
    expect(result.keys).toContain(ALTS_KV_TOP);
    expect(result.keys.some((k) => k.includes('cat:saas'))).toBe(true);
    expect(result.keys.some((k) => k.includes('kind:mcp_server'))).toBe(true);

    const meta = JSON.parse((await kv.get(ALTS_KV_META))!);
    expect(meta.published).toBe(4);
  });

  it('loads only category/kind peers for a listing (not the full catalogue)', async () => {
    const kv = createMemoryCacheKv();
    const listings = [
      listing(1, 'saas'),
      listing(2, 'saas'),
      listing(3, 'saas'),
      listing(10, 'mcp', 'mcp_server'),
      listing(11, 'mcp', 'mcp_server'),
    ];
    await buildAndStoreAltsCandidateIndex(kv, listings);

    const subject = listings[0]!;
    const pool = await loadPeerPoolForListing(kv, subject);
    expect(pool).not.toBeNull();
    // Category/kind peers are present; top-by-security may also be merged for the right rail.
    expect(pool!.some((l) => l.slug === 'tool-2')).toBe(true);
    expect(pool!.some((l) => l.slug === 'tool-3')).toBe(true);

    const alts = displayedAlternatives(subject, pool!);
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.every((a) => a.slug !== subject.slug)).toBe(true);
    expect(alts.every((a) => a.categories.includes('saas') || a.kind === 'tool')).toBe(true);
  });

  it('returns null on missing KV so callers can fall back', async () => {
    const kv = createMemoryCacheKv();
    const pool = await loadPeerPoolForListing(kv, listing(1, 'saas'));
    expect(pool).toBeNull();
    expect(await loadPeerPoolForListing(undefined, listing(1, 'saas'))).toBeNull();
  });

  it('slimListingForAlts drops heavy check arrays', () => {
    const slim = slimListingForAlts(listing(1, 'saas'));
    expect(slim.trust?.checks).toEqual([]);
    expect(slim.trust?.security.checks).toEqual([]);
    expect(slim.trust?.security.score).toBeGreaterThan(0);
  });
});
