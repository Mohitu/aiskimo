import { describe, expect, it } from 'vitest';
import { submitListing, setDefaultDnsLookup } from './listingsRepo';
import type { Sql } from './sql';
import type { ListingSubmission } from '@/domain/listings/types';

function mockSql(existing?: Record<string, unknown>): Sql {
  return {
    async query<T = Record<string, unknown>>(text: string) {
      if (text.includes('FROM listings WHERE url')) {
        return { rows: (existing ? [existing] : []) as T[], rowCount: existing ? 1 : 0 };
      }
      if (text.includes('submit_rate_limits')) {
        return { rows: [] as T[], rowCount: 0 };
      }
      if (text.includes('FROM listings')) {
        return { rows: [] as T[], rowCount: 0 };
      }
      return { rows: [] as T[], rowCount: 0 };
    },
  };
}

const baseInput: ListingSubmission = {
  name: 'Dup Tool',
  description: 'A listing used to verify duplicate submission responses stay generic.',
  url: 'https://example.com/dup-tool',
  kind: 'tool',
  categories: ['saas'],
  builtWith: [],
  submittedBy: 'human',
};

function existingRow(status: string): Record<string, unknown> {
  return {
    id: 'lst_secret',
    slug: 'secret-pending',
    name: 'Should Not Leak',
    description: 'private pending description',
    url: 'https://example.com/dup-tool',
    kind: 'tool',
    categories: '{saas}',
    github_url: null,
    mcp_endpoint: null,
    logo_url: null,
    built_with: '{}',
    submitted_by: 'human',
    status,
    host: 'example.com',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    security_score: null,
    trust_score: null,
    last_checked_at: null,
    latest_scan_id: null,
    coverage: null,
    combined_label: null,
    stale: false,
  };
}

describe('submitListing duplicate privacy', () => {
  it('returns a generic pending message with no listing fields', async () => {
    setDefaultDnsLookup(async () => ['93.184.216.34']);
    const result = await submitListing(mockSql(existingRow('pending')), baseInput, {
      ip: '203.0.113.9',
      runChecks: false,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(409);
    const err = result.error as Record<string, unknown>;
    expect(err.code).toBe('duplicate');
    expect(String(err.message).toLowerCase()).toMatch(/already submitted|pending review/);
    expect(err).not.toHaveProperty('listing');
    expect(JSON.stringify(err)).not.toContain('Should Not Leak');
    expect(JSON.stringify(err)).not.toContain('secret-pending');
    expect(JSON.stringify(err)).not.toContain('private pending');
  });

  it('returns already listed for a published duplicate, with no listing fields', async () => {
    setDefaultDnsLookup(async () => ['93.184.216.34']);
    const result = await submitListing(mockSql(existingRow('published')), baseInput, {
      ip: '203.0.113.9',
      runChecks: false,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const err = result.error as Record<string, unknown>;
    expect(err.message).toBe('already listed');
    expect(err).not.toHaveProperty('listing');
    expect(JSON.stringify(err)).not.toContain('Should Not Leak');
  });
});
