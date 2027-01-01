import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { Listing } from './types';
import { createMemoryCacheKv } from './cacheKv';
import {
  buildAndStoreTextPages,
  clearTextPageMemo,
  HOME_KV_HTML,
  homeKvHtmlKey,
  loadHomeHtml,
  loadLlmsTxt,
} from './textPageCache';
import { SSR_DESIGN_CACHE_VERSION } from './mosaicCache';

function listing(i: number): Listing {
  const slug = `tool-${i}`;
  const trust = emptyReport('2026-06-01T00:00:00.000Z');
  trust.label = 'good';
  trust.labelText = 'Good';
  trust.coverage = 80;
  trust.security.score = 70;
  trust.trust.score = 70;
  return {
    id: slug,
    slug,
    name: `Tool ${i}`,
    description: 'A realistic tool description long enough for SEO gates and catalogue pages here.',
    url: `https://example.com/${slug}`,
    kind: 'tool',
    categories: ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    host: 'example.com',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    trust,
  };
}

describe('textPageCache', () => {
  it('stores home HTML and llms.txt for request handlers', async () => {
    clearTextPageMemo();
    const kv = createMemoryCacheKv();
    const pool = Array.from({ length: 5 }, (_, i) => listing(i + 1));
    const built = await buildAndStoreTextPages(kv, 'https://aiskimo.com', pool);
    expect(built.puts).toBeGreaterThan(0);
    expect(HOME_KV_HTML).toBe(`text:${SSR_DESIGN_CACHE_VERSION}:home:html`);
    expect(HOME_KV_HTML).toContain('text:v6:');
    const home = await loadHomeHtml(kv);
    expect(home).toContain('AIskimo');
    expect(home).toContain('Tool 1');
    const llms = await loadLlmsTxt(kv);
    expect(llms).toContain('# AIskimo');
    expect(llms).toContain('/tools/');
  });

  it('keys home HTML by deploy id so a new upload cannot read the previous body', async () => {
    clearTextPageMemo();
    const kv = createMemoryCacheKv();
    const pool = Array.from({ length: 5 }, (_, i) => listing(i + 1));
    await buildAndStoreTextPages(kv, 'https://aiskimo.com', pool, undefined, 'upload-1');
    expect(homeKvHtmlKey('upload-1')).toBe('text:v6.upload-1:home:html');
    expect(await kv.get(homeKvHtmlKey('upload-1'))).toContain('Tool 1');
    expect(await loadHomeHtml(kv, 'upload-1')).toContain('Tool 1');
    expect(await loadHomeHtml(kv, 'upload-2')).toBeNull();
    expect(await loadHomeHtml(kv)).toBeNull();
  });
});
