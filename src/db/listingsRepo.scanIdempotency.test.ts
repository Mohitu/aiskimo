import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import { TRUST_CHECK_VERSION } from '@/domain/trust/types';
import type { Listing } from '@/domain/listings/types';
import { deterministicScanId } from './crypto';
import { storeScan } from './listingsRepo';
import type { Sql } from './sql';

const report = {
  ...emptyReport('2026-06-15T12:00:00.000Z'),
  label: 'caution',
  labelText: 'Caution',
  coverage: 80,
  version: TRUST_CHECK_VERSION,
  security: { ...emptyReport().security, score: 60, points: 6, maxPoints: 10 },
  trust: { ...emptyReport().trust, score: 55, points: 5, maxPoints: 10 },
  checks: [
    {
      id: 'transport_security',
      pillar: 'security',
      status: 'pass',
      summary: 'https',
      evidence: {},
      points: 5,
      maxPoints: 5,
      scoringNote: '',
    },
  ],
} as DualTrustReport;

const listing: Listing = {
  id: 'lst_dup',
  slug: 'dup-tool',
  name: 'Dup Tool',
  description: 'Used to verify overlapping rescans do not create duplicate scan rows.',
  url: 'https://example.com/dup',
  kind: 'tool',
  categories: ['saas'],
  builtWith: [],
  submittedBy: 'seed',
  status: 'published',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-06-15T00:00:00Z',
  host: 'example.com',
};

function createRecordingSql() {
  const inserts: string[] = [];
  const updates: string[] = [];
  const deletes: string[] = [];
  const scanIds: string[] = [];

  const sql: Sql = {
    async query(text: string, params: unknown[] = []) {
      const t = text.replace(/\s+/g, ' ').trim();
      if (t.startsWith('INSERT INTO trust_scans')) {
        inserts.push(t);
        scanIds.push(String(params[0]));
        expect(t).toContain('ON CONFLICT (id) DO UPDATE');
      } else if (t.startsWith('INSERT INTO trust_check_results')) {
        inserts.push(t);
      } else if (t.startsWith('UPDATE listings')) {
        updates.push(t);
      } else if (t.startsWith('DELETE FROM trust_check_results')) {
        deletes.push(t);
      }
      return { rows: [], rowCount: 0 };
    },
    async transaction(fn) {
      return fn(sql);
    },
  };

  return { sql, inserts, updates, deletes, scanIds };
}

describe('storeScan idempotency (Round 10c)', () => {
  it('uses a deterministic scan id per listing+version+UTC day', async () => {
    const a = await deterministicScanId('lst_dup', TRUST_CHECK_VERSION, '2026-06-15T12:00:00.000Z');
    const b = await deterministicScanId('lst_dup', TRUST_CHECK_VERSION, '2026-06-15T23:59:00.000Z');
    const c = await deterministicScanId('lst_dup', TRUST_CHECK_VERSION, '2026-06-16T01:00:00.000Z');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.startsWith('chk_')).toBe(true);
  });

  it('upserts the same scan id when storeScan is called twice in one day', async () => {
    const rec = createRecordingSql();
    const id1 = await storeScan(rec.sql, listing, report);
    const id2 = await storeScan(rec.sql, listing, {
      ...report,
      checkedAt: '2026-06-15T18:00:00.000Z',
      security: { ...report.security, score: 61 },
    });

    expect(id1).toBe(id2);
    expect(rec.scanIds).toEqual([id1, id2]);
    expect(rec.inserts.filter((s) => s.includes('INSERT INTO trust_scans')).length).toBe(2);
    expect(rec.deletes.length).toBe(2); // refresh check rows on each upsert
    expect(rec.updates.every((u) => u.includes('latest_scan_id'))).toBe(true);
  });
});
