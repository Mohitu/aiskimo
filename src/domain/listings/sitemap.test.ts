import { describe, expect, it } from 'vitest';
import {
  listingSitemapEntries,
  renderSitemapIndex,
  renderSitemapXml,
  splitSitemapEntries,
} from './sitemap';
import type { Listing } from './types';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';

const checkedTrust = {
  ...emptyReport('2026-06-01T00:00:00.000Z'),
  label: 'caution',
  labelText: 'Caution',
  coverage: 80,
} as DualTrustReport;

const sample: Listing = {
  id: '1',
  slug: 'demo-tool',
  name: 'Demo Tool',
  description: 'A demo tool for sitemap tests that is long enough.',
  url: 'https://demo.example',
  kind: 'tool',
  categories: ['saas'],
  builtWith: ['openai'],
  submittedBy: 'seed',
  status: 'published',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
  host: 'demo.example',
  trust: checkedTrust,
};

describe('sitemap', () => {
  it('includes listing, alternatives, category, use-tag and built-with URLs for checked listings', () => {
    const peers = [1, 2, 3, 4, 5].map((i) => ({
      ...sample,
      id: `p${i}`,
      slug: `peer-${i}`,
      name: `Peer ${i}`,
      description: 'AI helper for gaming worlds and NPC dialogue.',
      categories: ['saas', 'llm'] as string[],
    }));
    const entries = listingSitemapEntries(
      'https://aiskimo.com',
      [
        { ...sample, description: 'AI helper for gaming worlds and NPC dialogue.', categories: ['saas', 'llm'] },
        ...peers,
      ],
      ['saas', 'mcp'],
    );
    const locs = entries.map((e) => e.loc);
    expect(locs).toContain('https://aiskimo.com/');
    expect(locs).toContain('https://aiskimo.com/directory');
    expect(locs).toContain('https://aiskimo.com/tools/demo-tool/safety');
    expect(locs).toContain('https://aiskimo.com/alternatives/demo-tool');
    expect(locs).not.toContain('https://aiskimo.com/l/demo-tool');
    expect(locs).toContain('https://aiskimo.com/category/saas');
    expect(locs).toContain('https://aiskimo.com/built-with/openai');
    expect(locs).toContain('https://aiskimo.com/threat-gauge');
    // /gauge stays out until at least one indexable archive day exists.
    expect(locs).not.toContain('https://aiskimo.com/gauge');
    expect(locs).toContain('https://aiskimo.com/use/gaming');
    expect(locs).not.toContain('https://aiskimo.com/is-demo-tool-safe');
    // Compare URLs need check-level diffs; these fixtures share emptyReport checks.
    const home = entries.find((e) => e.loc === 'https://aiskimo.com/');
    expect(home?.lastmod).toBeUndefined();
  });

  it('emits gauge day archives and /gauge only when indexable days exist', () => {
    const without = listingSitemapEntries('https://aiskimo.com', [sample], ['saas']).map(
      (e) => e.loc,
    );
    expect(without).not.toContain('https://aiskimo.com/gauge');

    const locs = listingSitemapEntries('https://aiskimo.com', [sample], ['saas'], {
      gaugeDays: ['2026-12-31', 'not-a-day'],
    }).map((e) => e.loc);
    expect(locs).toContain('https://aiskimo.com/gauge');
    expect(locs).toContain('https://aiskimo.com/gauge/2026-12-31');
    expect(locs).not.toContain('https://aiskimo.com/gauge/not-a-day');
  });

  it('omits safety and alternatives for unchecked listings', () => {
    const unchecked: Listing = {
      ...sample,
      slug: 'ocean',
      trust: { ...emptyReport(), label: 'not_checked', labelText: 'Not checked' },
    };
    const locs = listingSitemapEntries('https://aiskimo.com', [unchecked], []).map((e) => e.loc);
    // Unscanned / not_checked listings stay out of the sitemap entirely.
    expect(locs).not.toContain('https://aiskimo.com/tools/ocean/safety');
    expect(locs).not.toContain('https://aiskimo.com/l/ocean');
    expect(locs).not.toContain('https://aiskimo.com/alternatives/ocean');
  });

  it('renders valid-looking xml and a multi-child index', () => {
    const xml = renderSitemapXml(
      listingSitemapEntries('https://aiskimo.com', [sample], ['saas']),
    );
    expect(xml).toContain('<?xml version="1.0"');
    expect(xml).toContain('<urlset');
    expect(xml).toContain('<loc>https://aiskimo.com/tools/demo-tool/safety</loc>');
    const index = renderSitemapIndex('https://aiskimo.com', [sample]);
    expect(index).toContain('/sitemaps/listings.xml');
    expect(index).toContain('/sitemaps/categories.xml');
    expect(index).toContain('/sitemaps/resources.xml');
  });

  it('skips non-published listings', () => {
    const pending = { ...sample, status: 'pending' as const, slug: 'pending-one' };
    const entries = listingSitemapEntries('https://aiskimo.com', [pending], []);
    expect(entries.every((e) => !e.loc.includes('pending-one'))).toBe(true);
  });

  it('splits child sitemaps before soft URL limits', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({
      loc: `https://aiskimo.com/tools/item-${i}/safety`,
      lastmod: '2026-06-01',
    }));
    const chunks = splitSitemapEntries(many, { maxUrls: 2 });
    expect(chunks.length).toBe(3);
    expect(chunks[0]).toHaveLength(2);
    expect(chunks[2]).toHaveLength(1);
  });

  it('omits generation date from sitemap index children', () => {
    const index = renderSitemapIndex('https://aiskimo.com', [sample]);
    expect(index).not.toContain('<lastmod>');
  });
});
