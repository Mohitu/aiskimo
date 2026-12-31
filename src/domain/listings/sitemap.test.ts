import { describe, expect, it } from 'vitest';
import { listingSitemapEntries, renderSitemapXml } from './sitemap';
import type { Listing } from './types';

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
};

describe('sitemap', () => {
  it('includes listing, alternatives, category and built-with URLs', () => {
    const entries = listingSitemapEntries('https://aiskimo.com', [sample], ['saas', 'mcp']);
    const locs = entries.map((e) => e.loc);
    expect(locs).toContain('https://aiskimo.com/');
    expect(locs).toContain('https://aiskimo.com/l/demo-tool');
    expect(locs).toContain('https://aiskimo.com/alternatives/demo-tool');
    expect(locs).toContain('https://aiskimo.com/category/saas');
    expect(locs).toContain('https://aiskimo.com/built-with/openai');
  });

  it('renders valid-looking xml', () => {
    const xml = renderSitemapXml(
      listingSitemapEntries('https://aiskimo.com', [sample], ['saas']),
    );
    expect(xml).toContain('<?xml version="1.0"');
    expect(xml).toContain('<urlset');
    expect(xml).toContain('<loc>https://aiskimo.com/l/demo-tool</loc>');
    expect(xml).not.toContain('<loc>https://aiskimo.com/l/demo-tool</loc></loc>');
  });

  it('skips non-published listings', () => {
    const pending = { ...sample, status: 'pending' as const, slug: 'pending-one' };
    const entries = listingSitemapEntries('https://aiskimo.com', [pending], []);
    expect(entries.every((e) => !e.loc.includes('pending-one'))).toBe(true);
  });
});
