import { describe, expect, it, beforeEach } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import { LISTING_CATEGORIES, type Listing } from './types';
import { createCountingCacheKv } from './cacheKv';
import { clearAltsCandidateMemo } from './altsCandidateIndex';
import { clearOrderedListIdsMemo } from './listOrderedIds';
import {
  KV_FREE_WRITES_PER_DAY,
  REQUEST_SPEED_CACHE_KEYS,
  SEO_CACHE_MAX_WRITES_PER_REBUILD,
  SEO_CACHE_WRITE_WARN,
  SEO_REBUILD_DEBOUNCE_MS,
  rebuildSeoCaches,
  writeRequestSpeedCachesOnly,
} from './seoCacheRebuild';
import { SEO_MANIFEST_KEY, SEO_META_KEY, contentHash } from './kvWriteGate';
import { SITEMAP_KV_INDEX, SITEMAP_KV_PREFIX } from './sitemapCache';
import { ALTS_KV_INDEX } from './altsCandidateIndex';
import { LIST_ORDERED_IDS_KV_KEY } from './listOrderedIds';
import { createMemoryCacheKv } from './cacheKv';

const trust = {
  ...emptyReport('2026-06-01T00:00:00.000Z'),
  label: 'caution',
  labelText: 'Caution',
  coverage: 80,
  security: { ...emptyReport().security, score: 70 },
  trust: { ...emptyReport().trust, score: 65 },
} as DualTrustReport;

function listing(i: number): Listing {
  const cat = LISTING_CATEGORIES[i % LISTING_CATEGORIES.length]!;
  return {
    id: `id-${i}`,
    slug: `tool-${i}`,
    name: `Tool ${i}`,
    description: `Description for tool ${i} used in Round 10b write-budget fixtures.`,
    url: `https://example.com/t/${i}`,
    kind: i % 3 === 0 ? 'mcp_server' : i % 3 === 1 ? 'agent' : 'tool',
    categories: [cat],
    builtWith: i % 5 === 0 ? ['mcp'] : [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'example.com',
    trust: {
      ...trust,
      security: { ...trust.security, score: 40 + (i % 50) },
      checkedAt: '2026-06-01T00:00:00.000Z',
    },
  };
}

describe('SEO cache rebuild write budget (Round 10b)', () => {
  beforeEach(() => {
    clearAltsCandidateMemo();
    clearOrderedListIdsMemo();
  });

  it('documents KV Free daily write cap and soft warn threshold', () => {
    // https://developers.cloudflare.com/kv/platform/pricing/
    expect(KV_FREE_WRITES_PER_DAY).toBe(1_000);
    expect(SEO_CACHE_WRITE_WARN).toBe(800);
    expect(SEO_CACHE_MAX_WRITES_PER_REBUILD).toBe(120);
    expect(SEO_REBUILD_DEBOUNCE_MS).toBe(15 * 60 * 1000);
  });

  it('no-change rebuild performs 0 puts (manifest untouched)', async () => {
    const kv = createCountingCacheKv();
    const listings = Array.from({ length: 80 }, (_, i) => listing(i + 1));
    const cats = [...LISTING_CATEGORIES];

    const first = await rebuildSeoCaches(kv, 'https://aiskimo.com', listings, cats);
    expect(first.totalPuts).toBeGreaterThan(0);
    expect(first.totalPuts).toBe(kv.putCount);
    expect(await kv.get(SEO_MANIFEST_KEY)).toBeTruthy();
    const manifest1 = await kv.get(SEO_MANIFEST_KEY);
    const meta1 = await kv.get(SEO_META_KEY);

    kv.resetPuts();
    const second = await rebuildSeoCaches(kv, 'https://aiskimo.com', listings, cats);
    expect(second.totalPuts).toBe(0);
    expect(kv.putCount).toBe(0);
    expect(await kv.get(SEO_MANIFEST_KEY)).toBe(manifest1);
    expect(await kv.get(SEO_META_KEY)).toBe(meta1);
  });

  it('worst-case writes per full rebuild stay under the Free-plan rebuild ceiling', async () => {
    const kv = createCountingCacheKv();
    // Current preview scale (~1,167 published); scanned-like trust so sitemap grows.
    const listings = Array.from({ length: 1_167 }, (_, i) => listing(i + 1));
    const result = await rebuildSeoCaches(
      kv,
      'https://aiskimo.com',
      listings,
      [...LISTING_CATEGORIES],
    );

    expect(result.totalPuts).toBe(kv.putCount);
    expect(result.totalPuts).toBeLessThanOrEqual(SEO_CACHE_MAX_WRITES_PER_REBUILD);
    expect(result.sitemap.childPaths.length).toBeGreaterThan(0);
    // Chunks stay at 1,000 URLs.
    expect(
      result.sitemap.childPaths.filter((p) => p.includes('/sitemaps/listings')).length,
    ).toBeGreaterThanOrEqual(1);

    // Daily counter recorded on meta.
    const meta = JSON.parse((await kv.get(SEO_META_KEY))!);
    expect(meta.writesToday).toBe(result.totalPuts);
    expect(meta.writesToday).toBe(result.writesToday);

    // Manifest hashes match stored bodies.
    const manifest = JSON.parse((await kv.get(SEO_MANIFEST_KEY))!) as {
      hashes: Record<string, string>;
    };
    for (const [key, hash] of Object.entries(manifest.hashes)) {
      const body = await kv.get(key);
      expect(body).toBeTruthy();
      expect(contentHash(body!)).toBe(hash);
    }
  });

  it('records daily write counter and warns past 800', async () => {
    const kv = createCountingCacheKv();
    // Seed meta near the soft warn threshold.
    await kv.inner.put(
      SEO_META_KEY,
      JSON.stringify({
        day: new Date().toISOString().slice(0, 10),
        writesToday: 795,
      }),
    );
    // Manifest empty so first rebuild writes.
    const listings = [listing(1), listing(2), listing(3)];
    const result = await rebuildSeoCaches(
      kv,
      'https://aiskimo.com',
      listings,
      ['saas'],
    );
    expect(result.writesToday).toBeGreaterThanOrEqual(SEO_CACHE_WRITE_WARN);
    expect(result.warned).toBe(true);
    const meta = JSON.parse((await kv.get(SEO_META_KEY))!);
    expect(meta.warnWrites).toBe(true);
    expect(meta.writesToday).toBe(result.writesToday);
  });

  it('debounces rebuilds within 15 minutes', async () => {
    const kv = createCountingCacheKv();
    const listings = [listing(1), listing(2), listing(3), listing(4)];
    const t0 = new Date('2026-06-01T12:00:00.000Z');
    await rebuildSeoCaches(kv, 'https://aiskimo.com', listings, ['saas'], { now: t0 });
    kv.resetPuts();
    const again = await rebuildSeoCaches(kv, 'https://aiskimo.com', listings, ['saas'], {
      debounce: true,
      now: new Date(t0.getTime() + 5 * 60 * 1000),
    });
    expect(again.debounced).toBe(true);
    expect(again.totalPuts).toBe(0);
    expect(kv.putCount).toBe(0);
  });

  it('writeRequestSpeedCachesOnly puts compare/home/llms/scale-hub keys and never sitemap/alts/lists/seo', async () => {
    const kv = createMemoryCacheKv();
    const listings = Array.from({ length: 12 }, (_, i) => listing(i + 1)).map((row, i) => {
      if (i >= 2) return row;
      const checks: DualTrustReport['checks'] = [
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
          status: i === 0 ? 'pass' : 'warn',
          summary: i === 0 ? 'Clean permissions.' : 'Declares shell.',
          evidence: i === 0 ? { risky: [] } : { risky: ['shell'], toolNames: ['shell'] },
          points: i === 0 ? 20 : 10,
          maxPoints: 20,
          scoringNote: i === 0 ? 'pass' : 'warn',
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
      ];
      return {
        ...row,
        kind: 'mcp_server' as const,
        categories: ['mcp'],
        trust: {
          ...row.trust!,
          label: (i === 0 ? 'strong' : 'good') as DualTrustReport['label'],
          labelText: i === 0 ? 'Strong' : 'Good',
          coverage: 80,
          checks,
          security: { ...row.trust!.security, score: i === 0 ? 90 : 70, coverage: 80 },
          trust: { ...row.trust!.trust, score: i === 0 ? 88 : 72, coverage: 80 },
        },
      } satisfies Listing;
    });
    const result = await writeRequestSpeedCachesOnly(kv, 'https://aiskimo.com', listings);
    expect(result.keys).toContain(REQUEST_SPEED_CACHE_KEYS.compareIndex);
    expect(result.keys).toContain(REQUEST_SPEED_CACHE_KEYS.homeHtml);
    expect(result.keys).toContain(REQUEST_SPEED_CACHE_KEYS.llmsTxt);
    expect(result.keys).toContain(REQUEST_SPEED_CACHE_KEYS.scaleHubsHtml);
    expect(result.keys.some((k) => k.startsWith(REQUEST_SPEED_CACHE_KEYS.compareListingPrefix))).toBe(
      true,
    );
    expect(result.keys.some((k) => k.startsWith(REQUEST_SPEED_CACHE_KEYS.comparePairPrefix))).toBe(
      true,
    );
    expect(result.puts).toBeLessThan(200);
    const again = await writeRequestSpeedCachesOnly(kv, 'https://aiskimo.com', listings);
    expect(again.puts).toBe(0);
    expect(result.compareListings).toBeGreaterThan(0);
    expect(result.keys.every((k) => k.startsWith('compare:v2:') || k.startsWith('text:v6:'))).toBe(
      true,
    );
    expect(await kv.get(REQUEST_SPEED_CACHE_KEYS.compareIndex)).toBeTruthy();
    expect(await kv.get(REQUEST_SPEED_CACHE_KEYS.homeHtml)).toBeTruthy();
    expect(await kv.get(REQUEST_SPEED_CACHE_KEYS.llmsTxt)).toBeTruthy();
    expect(await kv.get(REQUEST_SPEED_CACHE_KEYS.scaleHubsHtml)).toBeTruthy();
    expect(await kv.get(SITEMAP_KV_INDEX)).toBeNull();
    expect(await kv.get(ALTS_KV_INDEX)).toBeNull();
    expect(await kv.get(LIST_ORDERED_IDS_KV_KEY)).toBeNull();
    expect(await kv.get(SEO_MANIFEST_KEY)).toBeNull();
    expect(await kv.get(SEO_META_KEY)).toBeNull();
    for (const key of kv.store.keys()) {
      expect(key.startsWith(SITEMAP_KV_PREFIX)).toBe(false);
      expect(key.startsWith('alts:v1:')).toBe(false);
      expect(key.startsWith('seo:v1:')).toBe(false);
      expect(key.startsWith('lists:v1:')).toBe(false);
    }
  });
});
