/**
 * Workers connect with postgres.js fetch_types:false — JS arrays must be
 * passed through encodePgArray() for ::text[] / ::bigint[] parameters.
 */
import { describe, expect, it, vi } from 'vitest';
import { encodePgArray } from './decode';

describe('listingsRepo array params (fetch_types:false)', () => {
  it('encodePgArray produces a Postgres text[] literal Workers can bind', () => {
    expect(encodePgArray(['e2b', 'botpress'], 'text')).toBe('{e2b,botpress}');
    expect(encodePgArray(['has space'], 'text')).toBe('{"has space"}');
    expect(encodePgArray([], 'text')).toBe('{}');
  });

  it('listPublishedBySlugs binds encodePgArray output, not a raw JS array', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const sql = {
      query: vi.fn(async (text: string, params: unknown[] = []) => {
        queries.push({ sql: text, params });
        return { rows: [] };
      }),
    };
    const { listPublishedBySlugs } = await import('./listingsRepo');
    await listPublishedBySlugs(sql as never, ['e2b', 'botpress', 'e2b', '']);
    expect(queries).toHaveLength(1);
    expect(queries[0]!.sql).toContain('$1::text[]');
    expect(queries[0]!.params[0]).toBe(encodePgArray(['e2b', 'botpress'], 'text'));
    expect(Array.isArray(queries[0]!.params[0])).toBe(false);
  });

  it('listByIdsOrdered also binds encodePgArray for ::text[]', async () => {
    const queries: Array<{ params: unknown[] }> = [];
    const sql = {
      query: vi.fn(async (_text: string, params: unknown[] = []) => {
        queries.push({ params });
        return { rows: [] };
      }),
    };
    const { listByIdsOrdered } = await import('./listingsRepo');
    await listByIdsOrdered(sql as never, ['id-a', 'id-b']);
    expect(queries[0]!.params[0]).toBe(encodePgArray(['id-a', 'id-b'], 'text'));
  });
});
