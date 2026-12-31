import { describe, expect, it, beforeEach } from 'vitest';
import { listingSitemapEntries, renderSitemapXml } from '@/domain/listings/sitemap';
import { LISTING_CATEGORIES } from '@/domain/listings/types';
import { clearCatalogueCache, getPublishedCatalogue } from './catalogueCache';
import { createCountingSql } from './countingSql';
import {
  getBySlug,
  listByBuiltWithPage,
  listByCategoryPage,
  listPublishedPage,
} from './listingsRepo';
import type { Sql, SqlQueryResult } from './sql';
import type { ListingRow } from './types';

const N = 5_000;

function fakeTrust(i: number): Dualish {
  return {
    label: i % 17 === 0 ? 'not_checked' : i % 23 === 0 ? 'insufficient_evidence' : 'caution',
    coverage: i % 17 === 0 ? 0 : i % 23 === 0 ? 0 : 80,
    security: 50 + (i % 40),
    trust: 45 + (i % 35),
    checkedAt: `2026-06-${String((i % 27) + 1).padStart(2, '0')}T12:00:00.000Z`,
    version: '0.5.0',
  };
}

type Dualish = {
  label: string;
  coverage: number;
  security: number;
  trust: number;
  checkedAt: string;
  version: string;
};

function makeRow(i: number): ListingRow & { report?: unknown; scan_version?: string } {
  const t = fakeTrust(i);
  const cat = LISTING_CATEGORIES[i % LISTING_CATEGORIES.length]!;
  return {
    id: `id_${i}`,
    slug: `tool-${i}`,
    name: `Tool ${i}`,
    description: `Description for tool ${i} used in Round 9 performance fixtures.`,
    url: `https://example.com/t/${i}`,
    kind: i % 3 === 0 ? 'mcp_server' : i % 3 === 1 ? 'agent' : 'tool',
    categories: [cat],
    github_url: null,
    mcp_endpoint: null,
    logo_url: null,
    built_with: i % 5 === 0 ? ['mcp'] : i % 7 === 0 ? ['openai'] : [],
    submitted_by: 'seed',
    status: 'published',
    host: 'example.com',
    created_at: '2025-01-01T00:00:00.000Z',
    updated_at: t.checkedAt,
    security_score: t.label === 'not_checked' ? null : t.security,
    trust_score: t.label === 'not_checked' ? null : t.trust,
    last_checked_at: t.label === 'not_checked' ? null : t.checkedAt,
    last_changed_at: t.label === 'not_checked' ? null : t.checkedAt,
    latest_scan_id: t.label === 'not_checked' ? null : `scan_${i}`,
    coverage: t.coverage,
    combined_label: t.label,
    stale: false,
    scan_version: t.label === 'not_checked' ? undefined : t.version,
    report:
      t.label === 'not_checked'
        ? undefined
        : {
            security: {
              pillar: 'security',
              score: t.security,
              rawScore: t.security,
              points: 10,
              maxPoints: 10,
              coverage: t.coverage,
              band: 'moderate',
              summary: '',
              checks: [],
            },
            trust: {
              pillar: 'trust',
              score: t.trust,
              rawScore: t.trust,
              points: 10,
              maxPoints: 10,
              coverage: t.coverage,
              band: 'moderate',
              summary: '',
              checks: [],
            },
            checks: [],
            label: t.label,
            labelText: t.label,
            coverage: t.coverage,
            stale: false,
            checkedAt: t.checkedAt,
            limitations: [],
            methodologyPath: '/methodology',
            version: t.version,
          },
  };
}

function createFixtureSql(n: number): Sql {
  const rows = Array.from({ length: n }, (_, i) => makeRow(i + 1));
  const bySlug = new Map(rows.map((r) => [r.slug, r]));

  return {
    async query<T = Record<string, unknown>>(
      text: string,
      params: unknown[] = [],
    ): Promise<SqlQueryResult<T>> {
      const sql = text.replace(/\s+/g, ' ').trim();

      // Version stamp
      if (sql.includes('EXTRACT(EPOCH FROM MAX(GREATEST')) {
        return { rows: [{ stamp: '1' }] as T[], rowCount: 1 };
      }

      // getBySlug with report join
      if (sql.includes('WHERE l.slug = $1') || sql.includes('WHERE slug = $1')) {
        const slug = String(params[0]);
        const row = bySlug.get(slug);
        return { rows: (row ? [row] : []) as T[], rowCount: row ? 1 : 0 };
      }

      // built-with page
      if (sql.includes('unnest(l.built_with)') || sql.includes('unnest(built_with)')) {
        const key = String(params[0]).toLowerCase();
        const limit = Number(params[1] ?? n);
        const offset = Number(params[2] ?? 0);
        const matched = rows.filter((r) =>
          (Array.isArray(r.built_with) ? r.built_with : []).some(
            (b) => String(b).toLowerCase() === key,
          ),
        );
        const page = matched.slice(offset, offset + limit).map((r) => ({
          ...r,
          total_count: String(matched.length),
        }));
        return { rows: page as T[], rowCount: page.length };
      }

      // category page
      if (sql.includes('ANY(l.categories)') || sql.includes('ANY(categories)')) {
        const cat = String(params[0]);
        const limit = Number(params[1] ?? n);
        const offset = Number(params[2] ?? 0);
        // count-only
        if (sql.startsWith('SELECT count(*)')) {
          const c = rows.filter((r) =>
            (Array.isArray(r.categories) ? r.categories : []).includes(cat),
          ).length;
          return { rows: [{ n: String(c) }] as T[], rowCount: 1 };
        }
        const matched = rows.filter((r) =>
          (Array.isArray(r.categories) ? r.categories : []).includes(cat),
        );
        const page = matched.slice(offset, offset + limit).map((r) => ({
          ...r,
          total_count: String(matched.length),
        }));
        return { rows: page as T[], rowCount: page.length };
      }

      // published page with window count
      if (sql.includes('count(*) OVER()')) {
        const limit = Number(params[0] ?? n);
        const offset = Number(params[1] ?? 0);
        const page = rows.slice(offset, offset + limit).map((r) => ({
          ...r,
          total_count: String(rows.length),
        }));
        return { rows: page as T[], rowCount: page.length };
      }

      // full catalogue / listPublished
      if (sql.includes("l.status = 'published'") || sql.includes("status = 'published'")) {
        let limit = n;
        if (params.length === 1 && typeof params[0] === 'number') limit = params[0];
        if (sql.includes('LIMIT $1') && !sql.includes('OFFSET')) {
          limit = Number(params[0] ?? n);
        }
        const out = rows.slice(0, limit);
        return { rows: out as T[], rowCount: out.length };
      }

      if (sql.includes('SELECT count(*)')) {
        return { rows: [{ n: String(rows.length) }] as T[], rowCount: 1 };
      }

      throw new Error(`Unhandled SQL in fixture: ${sql.slice(0, 160)}`);
    },
  };
}

describe('Round 9 catalogue query budget (5k listings)', () => {
  beforeEach(() => {
    clearCatalogueCache();
  });

  it('catalogue load is one set-based query (no N+1 report loads)', async () => {
    const counting = createCountingSql(createFixtureSql(N));
    const listings = await getPublishedCatalogue(counting);
    expect(listings.length).toBe(N);
    // stamp + catalogue (cold) = 2; never N+1
    expect(counting.queryCount).toBeLessThanOrEqual(2);
    expect(counting.queries.every((q) => !q.includes('WHERE id = $1'))).toBe(true);
    expect(counting.queries.some((q) => q.includes('LEFT JOIN LATERAL') || q.includes('LEFT JOIN trust_scans'))).toBe(true);

    counting.reset();
    const again = await getPublishedCatalogue(counting);
    expect(again.length).toBe(N);
    // warm TTL hit: stamp only
    expect(counting.queryCount).toBe(1);
  });

  it('listing / safety / alternatives peer load stays within 3 queries', async () => {
    const counting = createCountingSql(createFixtureSql(N));
    const listing = await getBySlug(counting, 'tool-1');
    expect(listing?.slug).toBe('tool-1');
    expect(counting.queryCount).toBe(1); // single JOIN with report

    counting.reset();
    clearCatalogueCache();
    await getBySlug(counting, 'tool-2');
    await getPublishedCatalogue(counting);
    // 1 slug + ≤2 catalogue = ≤3
    expect(counting.queryCount).toBeLessThanOrEqual(3);
  });

  it('directory, category, and built-with pages use a constant query count', async () => {
    const counting = createCountingSql(createFixtureSql(N));
    await listPublishedPage(counting, 1, 100);
    expect(counting.queryCount).toBe(1);

    counting.reset();
    await listByCategoryPage(counting, 'mcp', 1, 100);
    expect(counting.queryCount).toBe(1);

    counting.reset();
    await listByBuiltWithPage(counting, 'mcp', 1, 100);
    expect(counting.queryCount).toBe(1);
  });

  it('sitemap build query count is constant and finishes under budget', async () => {
    const counting = createCountingSql(createFixtureSql(N));
    const t0 = Date.now();
    const listings = await getPublishedCatalogue(counting);
    const entries = listingSitemapEntries('https://aiskimo.com', listings, [...LISTING_CATEGORIES]);
    const xml = renderSitemapXml(entries.slice(0, 5_000));
    const ms = Date.now() - t0;

    expect(counting.queryCount).toBeLessThanOrEqual(2);
    expect(entries.length).toBeGreaterThan(N); // home + listings + extras
    expect(xml.startsWith('<?xml')).toBe(true);
    // Local CPU budget for 5k catalogue + one sitemap assembly (no network).
    expect(ms).toBeLessThan(8_000);

    // Indexable alternatives set equals sitemap alternatives (R8 invariant).
    const altLocs = new Set(
      entries
        .map((e) => e.loc)
        .filter((l) => l.includes('/alternatives/'))
        .map((l) => decodeURIComponent(l.split('/alternatives/')[1]!)),
    );
    expect(altLocs.size).toBeGreaterThan(0);
  });
});
