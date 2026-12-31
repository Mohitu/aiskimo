import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import { createMemoryCacheKv } from './cacheKv';
import {
  buildAndStoreScaleHubs,
  clearScaleHubMemo,
  loadScaleHubHtml,
} from './scaleHubCache';
import { categoryPermissionsPath } from './scalePages';

function listing(slug: string, trust?: DualTrustReport): Listing {
  return {
    id: slug,
    slug,
    name: slug,
    description: 'A realistic tool description long enough for SEO gates and catalogue pages here.',
    url: `https://example.com/${slug}`,
    kind: 'mcp_server',
    categories: ['mcp'],
    builtWith: ['mcp'],
    submittedBy: 'seed',
    status: 'published',
    host: 'example.com',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    trust,
  };
}

function withPermissions(n: number): Listing[] {
  return Array.from({ length: n }, (_, i) => {
    const base = emptyReport('2026-12-31T00:00:00.000Z');
    const trust: DualTrustReport = {
      ...base,
      label: 'good',
      labelText: 'Good',
      coverage: 80,
      stale: false,
      trust: { ...base.trust, score: 70, coverage: 80 },
      security: { ...base.security, score: 70, coverage: 80 },
      checks: [
        {
          id: 'permissions',
          pillar: 'security',
          status: 'warn',
          summary: 'MCP manifest declares shell tool.',
          evidence: { risky: ['shell'], toolNames: ['shell_exec'] },
          points: 10,
          maxPoints: 20,
          scoringNote: 'warn',
        },
      ],
    };
    return listing(`perm-${i}`, trust);
  });
}

describe('scaleHubCache', () => {
  it('stores and serves category permissions HTML without a catalogue load', async () => {
    clearScaleHubMemo();
    const kv = createMemoryCacheKv();
    const pool = withPermissions(8);
    const built = await buildAndStoreScaleHubs(kv, 'https://aiskimo.com', pool);
    expect(built.puts).toBe(1);
    expect(built.paths).toBeGreaterThan(0);
    const path = categoryPermissionsPath('mcp', 1);
    const html = await loadScaleHubHtml(kv, path);
    expect(html).toBeTruthy();
    expect(html).toContain('permissions');
    expect(html).toContain('rel="canonical"');
  });
});
