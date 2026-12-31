import { describe, expect, it, vi } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import { createMemoryCacheKv } from './cacheKv';
import {
  SITEMAP_KV_CHUNK_URLS,
  SITEMAP_KV_INDEX,
  SITEMAP_KV_PREFIX,
  buildAndStoreSitemaps,
  emptyUrlsetXml,
  minimalSitemapIndexXml,
  serveSitemapChildFromKv,
  serveSitemapIndexFromKv,
} from './sitemapCache';
import * as sitemapMod from './sitemap';
import { rebuildSeoCaches } from './seoCacheRebuild';
import { SEO_META_KEY } from './kvWriteGate';

const trust = {
  ...emptyReport('2026-06-01T00:00:00.000Z'),
  label: 'caution',
  labelText: 'Caution',
  coverage: 80,
} as DualTrustReport;

function listing(i: number, category = 'saas'): Listing {
  return {
    id: `id-${i}`,
    slug: `tool-${i}`,
    name: `Tool ${i}`,
    description: `Description for tool ${i} used in Round 10 sitemap KV fixtures.`,
    url: `https://example.com/t/${i}`,
    kind: 'tool',
    categories: [category],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'example.com',
    trust,
  };
}

describe('sitemap KV cache (Round 10)', () => {
  it('cron builder writes index, meta, and chunked child keys', async () => {
    const kv = createMemoryCacheKv();
    // Force multiple listing chunks with a small catalogue + low chunk size via many URLs.
    const listings = Array.from({ length: 40 }, (_, i) => listing(i + 1));
    // Spy split to use tiny chunks so we get numbered children without 1000 rows.
    const splitSpy = vi
      .spyOn(sitemapMod, 'splitSitemapEntries')
      .mockImplementation((entries) => {
        const out: (typeof entries)[] = [];
        for (let i = 0; i < entries.length; i += 5) out.push(entries.slice(i, i + 5));
        return out.length ? out : [[]];
      });

    const result = await buildAndStoreSitemaps(
      kv,
      'https://aiskimo.com',
      listings,
      ['saas'],
    );
    splitSpy.mockRestore();

    expect(result.keys).toContain(SITEMAP_KV_INDEX);
    expect(result.childPaths.length).toBeGreaterThan(0);
    expect(result.childPaths.some((p) => p.includes('/sitemaps/listings'))).toBe(true);

    const index = await kv.get(SITEMAP_KV_INDEX);
    expect(index).toContain('<sitemapindex');
    for (const path of result.childPaths) {
      expect(index).toContain(path);
      const body = await kv.get(`${SITEMAP_KV_PREFIX}xml:${path}`);
      expect(body).toContain('<urlset');
    }
    expect(SITEMAP_KV_CHUNK_URLS).toBe(1_000);

    // Full rebuild records childPaths on the shared SEO meta key.
    await rebuildSeoCaches(kv, 'https://aiskimo.com', listings, ['saas']);
    const meta = JSON.parse((await kv.get(SEO_META_KEY))!);
    expect(meta.childPaths?.length).toBeGreaterThan(0);
  });

  it('request handlers never call the sitemap builder', async () => {
    const kv = createMemoryCacheKv();
    const buildSpy = vi.spyOn(sitemapMod, 'sitemapByType');
    const listSpy = vi.spyOn(sitemapMod, 'listingSitemapEntries');

    const indexRes = await serveSitemapIndexFromKv(kv, 'https://aiskimo.com');
    expect(indexRes.status).toBe(200);
    expect(await indexRes.text()).toContain('<sitemapindex');

    const childRes = await serveSitemapChildFromKv(kv, 'listings', 1);
    expect(childRes.status).toBe(200);
    expect(await childRes.text()).toContain('<urlset');

    expect(buildSpy).not.toHaveBeenCalled();
    expect(listSpy).not.toHaveBeenCalled();
    buildSpy.mockRestore();
    listSpy.mockRestore();
  });

  it('missing KV entry falls back to last-good, then minimal/empty XML', async () => {
    const kv = createMemoryCacheKv();
    // Seed only last-good index.
    const lastXml = minimalSitemapIndexXml('https://aiskimo.com', [
      '/sitemaps/listings.xml',
    ]);
    await kv.put(`${SITEMAP_KV_PREFIX}last:/sitemap.xml`, lastXml, {
      metadata: { etag: '"last"', lastModified: '2026-06-01T00:00:00.000Z' },
    });

    const fromLast = await serveSitemapIndexFromKv(kv, 'https://aiskimo.com');
    expect(await fromLast.text()).toBe(lastXml);
    expect(fromLast.headers.get('etag')).toBe('"last"');
    expect(fromLast.headers.get('cache-control')).toContain('s-maxage=3600');

    // No child keys → empty urlset (still valid).
    const emptyChild = await serveSitemapChildFromKv(undefined, 'resources', 1);
    expect(await emptyChild.text()).toBe(emptyUrlsetXml());

    // Completely missing KV → minimal index.
    const minimal = await serveSitemapIndexFromKv(undefined, 'https://aiskimo.com');
    const body = await minimal.text();
    expect(body).toContain('<sitemapindex');
    expect(body).toContain('/sitemaps/listings.xml');
  });

  it('serves ETag / Last-Modified / Cache-Control from stored metadata', async () => {
    const kv = createMemoryCacheKv();
    await buildAndStoreSitemaps(kv, 'https://aiskimo.com', [listing(1), listing(2), listing(3)], [
      'saas',
    ]);
    const res = await serveSitemapIndexFromKv(kv, 'https://aiskimo.com');
    expect(res.headers.get('content-type')).toContain('application/xml');
    expect(res.headers.get('etag')).toMatch(/^"/);
    expect(res.headers.get('last-modified')).toBeTruthy();
    expect(res.headers.get('cache-control')).toContain('stale-while-revalidate');

    const etag = res.headers.get('etag')!;
    const again = await serveSitemapIndexFromKv(
      kv,
      'https://aiskimo.com',
      new Request('https://aiskimo.com/sitemap.xml', {
        headers: { 'if-none-match': etag },
      }),
    );
    expect(again.status).toBe(304);
  });
});
