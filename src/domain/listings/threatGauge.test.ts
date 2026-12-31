import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { Listing } from './types';
import { createMemoryCacheKv } from './cacheKv';
import {
  buildThreatGaugeSnapshot,
  gaugeDayPath,
  loadThreatGaugeSnapshot,
  parseGaugeDayPath,
  storeThreatGaugeSnapshot,
} from './threatGauge';
import { renderThreatGaugePage } from '@/ssr/pages';

function listing(partial: Partial<Listing> & Pick<Listing, 'slug' | 'name'>): Listing {
  return {
    id: partial.slug,
    description: 'Gauge test listing with enough characters for validation paths.',
    url: `https://${partial.slug}.example`,
    kind: 'tool',
    categories: ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    host: `${partial.slug}.example`,
    ...partial,
  };
}

describe('threat gauge', () => {
  it('builds hourly snapshot fields and stores day archive keys', async () => {
    const now = new Date('2026-12-31T15:05:00.000Z');
    const caution = emptyReport(now.toISOString());
    caution.label = 'caution';
    caution.labelText = 'Caution';
    caution.coverage = 70;
    caution.lastChangedAt = now.toISOString();
    caution.trust.score = 55;
    caution.security.score = 60;
    caution.checks = [
      {
        id: 'known_vulnerabilities',
        pillar: 'security',
        status: 'warn',
        summary: '1 high advisory on linked repo.',
        evidence: { high: ['GHSA-test'], highestSeverity: 'high' },
        points: 10,
        maxPoints: 25,
        scoringNote: 'warn',
      },
    ];

    const snap = buildThreatGaugeSnapshot(
      [
        listing({ slug: 'fresh', name: 'Fresh', createdAt: now.toISOString() }),
        listing({ slug: 'careful', name: 'Careful', trust: caution }),
      ],
      { now, publicCves: [{ id: 'CVE-2026-1', summary: 'AI tool issue', url: 'https://nvd.nist.gov' }] },
    );
    expect(snap.dayKey).toBe('2026-12-31');
    expect(snap.newTools.some((r) => r.slug === 'fresh')).toBe(true);
    expect(snap.newlyCaution.some((r) => r.slug === 'careful')).toBe(true);
    expect(snap.advisories[0]?.severity).toBe('high');
    expect(snap.publicCves).toHaveLength(1);

    const kv = createMemoryCacheKv();
    await storeThreatGaugeSnapshot(kv, snap);
    expect(await loadThreatGaugeSnapshot(kv)).not.toBeNull();
    expect(await loadThreatGaugeSnapshot(kv, '2026-12-31')).not.toBeNull();
    expect(parseGaugeDayPath('/gauge/2026-12-31')).toBe('2026-12-31');
    expect(gaugeDayPath('2026-12-31')).toBe('/gauge/2026-12-31');

    const html = renderThreatGaugePage('https://aiskimo.com', snap);
    expect(html).toContain('AI threat gauge');
    expect(html).toContain('Newly Caution');
    expect(html).toContain('CVE-2026-1');
    expect(html).toContain('rel="canonical" href="https://aiskimo.com/threat-gauge"');
    expect(html).not.toContain('rel="canonical" href="https://aiskimo.com/gauge/');

    const archive = renderThreatGaugePage('https://aiskimo.com', snap, { dayKey: snap.dayKey });
    expect(archive).toContain('noindex');
  });
});
