/**
 * SEO gates: robots noindex vs sitemap consistency, listing/alternatives,
 * compare caps, gauge archives, IndexNow persistence.
 */
import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  countScalePages,
  isCategoryPermissionsIndexable,
  isCompareIndexable,
  isIsSafeIndexable,
  isPermissionTagIndexable,
  scaleSitemapByType,
  scaleSitemapEntries,
} from './scalePages';
import {
  isAlternativesIndexable,
  isListingIndexable,
  isSafetyIndexable,
} from './seoIndexability';
import { listingSitemapEntries, sitemapByType } from './sitemap';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildThreatGaugeSnapshot,
  isGaugeArchiveIndexable,
  isGaugeDayComplete,
} from './threatGauge';
import { createMemoryCacheKv } from './cacheKv';
import { indexNowDiff, isIndexNowEnabled, syncIndexNowQueue } from './indexNow';
import { renderIsSafePage, renderListing, renderThreatGaugePage } from '@/ssr/pages';

function listing(
  slug: string,
  trust?: DualTrustReport,
  categories: string[] = ['mcp'],
  extra: Partial<Listing> = {},
): Listing {
  return {
    id: slug,
    slug,
    name: slug,
    description: `Description for ${slug} long enough for catalogue import tests here.`,
    url: `https://${slug}.example`,
    kind: 'mcp_server',
    categories,
    builtWith: ['mcp'],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${slug}.example`,
    trust,
    ...extra,
  };
}

function scored(
  label: DualTrustReport['label'],
  score: number,
  permStatus: 'pass' | 'warn' | 'fail' = 'warn',
): DualTrustReport {
  const base = emptyReport('2026-12-30T00:00:00.000Z');
  return {
    ...base,
    label,
    labelText: label === 'strong' ? 'Strong' : label === 'good' ? 'Good' : 'Caution',
    coverage: 80,
    stale: false,
    trust: { ...base.trust, score, coverage: 80 },
    security: { ...base.security, score, coverage: 80 },
    checks: [
      {
        id: 'permissions',
        pillar: 'security',
        status: permStatus,
        summary: permStatus === 'pass' ? 'Clean permissions.' : 'Declares shell.',
        evidence:
          permStatus === 'pass'
            ? { risky: [] }
            : { risky: ['shell'], toolNames: ['shell'] },
        points: 10,
        maxPoints: 20,
        scoringNote: permStatus,
      },
      {
        id: 'transport_security',
        pillar: 'security',
        status: 'pass',
        summary: 'HTTPS',
        evidence: {},
        points: 10,
        maxPoints: 10,
        scoringNote: 'pass',
      },
      {
        id: 'privacy_policy',
        pillar: 'trust',
        status: 'pass',
        summary: 'Policy found',
        evidence: {},
        points: 15,
        maxPoints: 15,
        scoringNote: 'pass',
      },
    ],
  };
}

describe('listing and alternatives gates', () => {
  it('noindexes unscanned listings and keeps them out of the sitemap', () => {
    const thin = listing('thin');
    const rich = listing('rich', scored('good', 70));
    expect(isListingIndexable(thin)).toBe(false);
    expect(isListingIndexable(rich)).toBe(true);
    expect(isSafetyIndexable(thin)).toBe(false);

    const html = renderListing('https://aiskimo.com', thin, [thin, rich]);
    expect(html).toContain('noindex');
    const richHtml = renderListing('https://aiskimo.com', rich, [thin, rich]);
    expect(richHtml).toContain('/category/mcp/permissions');
    expect(richHtml).toContain('/permissions/shell');

    const locs = listingSitemapEntries('https://aiskimo.com', [thin, rich], ['mcp']).map(
      (u) => u.loc,
    );
    expect(locs).not.toContain('https://aiskimo.com/tools/thin/safety');
    expect(locs).toContain('https://aiskimo.com/tools/rich/safety');
    expect(locs).not.toContain('https://aiskimo.com/alternatives/thin');
  });

  it('indexes Limited evidence /l pages with known checks, but keeps safety/alts noindex', () => {
    const limited = listing('limited', scored('insufficient_evidence', 40));
    limited.trust = {
      ...limited.trust!,
      coverage: 40,
      security: { ...limited.trust!.security, coverage: 40, score: null },
      trust: { ...limited.trust!.trust, coverage: 40, score: null },
    };
    const zero = listing('zero', scored('insufficient_evidence', 0));
    zero.trust = {
      ...zero.trust!,
      coverage: 0,
      checks: [],
      security: { ...zero.trust!.security, coverage: 0, score: null },
      trust: { ...zero.trust!.trust, coverage: 0, score: null },
    };
    const peers = [1, 2, 3, 4].map((i) => listing(`peer-${i}`, scored('good', 60 + i)));

    expect(isListingIndexable(limited)).toBe(true);
    expect(isSafetyIndexable(limited)).toBe(false);
    expect(isAlternativesIndexable(limited, [limited, ...peers])).toBe(false);
    expect(isListingIndexable(zero)).toBe(false);

    const html = renderListing('https://aiskimo.com', limited, [limited, ...peers]);
    expect(html).not.toContain('name="robots" content="noindex');
    const locs = listingSitemapEntries(
      'https://aiskimo.com',
      [limited, zero, ...peers],
      ['mcp'],
    ).map((u) => u.loc);
    expect(locs).toContain('https://aiskimo.com/tools/limited/safety');
    expect(locs).not.toContain('https://aiskimo.com/tools/zero/safety');
    expect(locs).not.toContain('https://aiskimo.com/l/limited');
    expect(locs).not.toContain('https://aiskimo.com/alternatives/limited');
  });

  it('requires the alternatives subject itself to be scanned', () => {
    const subject = listing('subject');
    const peers = [1, 2, 3, 4].map((i) => listing(`peer-${i}`, scored('good', 60 + i)));
    expect(isAlternativesIndexable(subject, [subject, ...peers])).toBe(false);
    const scanned = listing('subject', scored('good', 72));
    expect(isAlternativesIndexable(scanned, [scanned, ...peers])).toBe(true);
  });
});

describe('scale page gates vs sitemap', () => {
  it('keeps is-safe noindex and out of sitemap; compare only when check diffs exist', () => {
    const a = listing('alpha', scored('strong', 88, 'pass'));
    const b = listing('beta', scored('good', 70, 'warn'));
    expect(isIsSafeIndexable(a)).toBe(false);
    expect(isCompareIndexable(a, b)).toBe(true);

    const isSafeHtml = renderIsSafePage('https://aiskimo.com', a, [a, b]);
    expect(isSafeHtml).toContain('noindex');
    expect(isSafeHtml).toContain('/tools/alpha/safety');
    expect(isSafeHtml).toContain('/compare/alpha-vs-beta');

    const scale = scaleSitemapEntries('https://aiskimo.com', [a, b], ['mcp']);
    expect(scale.every((u) => !u.loc.includes('/is-'))).toBe(true);
    expect(scale.some((u) => u.loc.includes('/compare/'))).toBe(true);

    const byType = scaleSitemapByType('https://aiskimo.com', [a, b], ['mcp']);
    expect(byType.isSafe).toHaveLength(0);
    expect(byType.compare.length).toBeGreaterThan(0);

    const parts = sitemapByType('https://aiskimo.com', [a, b], ['mcp']);
    expect(parts.compare.length).toBe(byType.compare.length);
    expect(parts['is-safe']).toHaveLength(0);
    expect(parts.resources.every((u) => !u.loc.endsWith('/gauge'))).toBe(true);
  });

  it('counts only scanned known-evidence listings for permission hubs', () => {
    const unknowns = Array.from({ length: 6 }, (_, i) => listing(`u${i}`));
    expect(isCategoryPermissionsIndexable('mcp', unknowns)).toBe(false);

    const known = Array.from({ length: 6 }, (_, i) =>
      listing(`k${i}`, scored('good', 60 + i)),
    );
    expect(isCategoryPermissionsIndexable('mcp', known)).toBe(true);
    expect(isPermissionTagIndexable('shell', known)).toBe(true);

    const counts = countScalePages(known, ['mcp']);
    expect(counts.isSafe).toBe(0);
    expect(counts.categoryPermissions).toBeGreaterThan(0);
  });
});

describe('threat gauge gates', () => {
  it('gives /threat-gauge its own canonical and noindexes incomplete archives', () => {
    const snap = buildThreatGaugeSnapshot([listing('a', scored('caution', 50))], {
      now: new Date('2026-12-31T15:00:00.000Z'),
    });
    const live = renderThreatGaugePage('https://aiskimo.com', snap);
    expect(live).toContain('rel="canonical" href="https://aiskimo.com/threat-gauge"');
    expect(live).toContain('<h1>AI threat gauge</h1>');
    expect(live).not.toContain('rel="canonical" href="https://aiskimo.com/gauge/');

    expect(isGaugeDayComplete(snap.dayKey, new Date('2026-12-31T15:00:00.000Z'))).toBe(false);
    expect(isGaugeArchiveIndexable(snap, new Date('2026-12-31T15:00:00.000Z'))).toBe(false);

    const archive = renderThreatGaugePage('https://aiskimo.com', snap, {
      dayKey: snap.dayKey,
      now: new Date('2026-12-31T15:00:00.000Z'),
    });
    expect(archive).toContain('noindex');
  });

  it('indexes completed days with meaningful changes', () => {
    const now = new Date('2027-01-02T12:00:00.000Z');
    const snap = buildThreatGaugeSnapshot(
      [
        listing('fresh', scored('caution', 50), ['mcp'], {
          createdAt: '2027-01-01T18:00:00.000Z',
        }),
      ],
      { now: new Date('2027-01-01T20:00:00.000Z') },
    );
    expect(snap.dayKey).toBe('2027-01-01');
    expect(isGaugeArchiveIndexable(snap, now)).toBe(true);
  });

  it('does not index a completed day that only repeats standing advisories', () => {
    const now = new Date('2027-01-02T12:00:00.000Z');
    const caution = scored('caution', 50);
    caution.checks = [
      ...(caution.checks || []),
      {
        id: 'known_vulnerabilities',
        pillar: 'security',
        status: 'warn',
        summary: 'Standing advisory',
        evidence: { high: ['GHSA-x'], highestSeverity: 'high' },
        points: 5,
        maxPoints: 25,
        scoringNote: 'warn',
      },
    ];
    const snap = buildThreatGaugeSnapshot(
      [listing('old', caution, ['mcp'], { createdAt: '2026-01-01T00:00:00.000Z' })],
      { now: new Date('2027-01-01T20:00:00.000Z') },
    );
    expect(snap.advisories.length).toBeGreaterThan(0);
    expect(snap.newToolsTotal ?? snap.newTools.length).toBe(0);
    expect(isGaugeArchiveIndexable(snap, now)).toBe(false);
  });
});

describe('robots and sitemap consistency', () => {
  it('robots references the sitemap index and sitemap omits noindex listing URLs', () => {
    const robots = readFileSync(resolve('public/robots.txt'), 'utf8');
    expect(robots).toMatch(/Sitemap:\s*https:\/\/aiskimo\.com\/sitemap\.xml/);
    expect(robots).toMatch(/Allow:\s*\//);

    const thin = listing('thin');
    const rich = listing('rich', scored('good', 70));
    const locs = listingSitemapEntries('https://aiskimo.com', [thin, rich], ['mcp']).map(
      (u) => u.loc,
    );
    expect(locs).toContain('https://aiskimo.com/tools/rich/safety');
    expect(locs).not.toContain('https://aiskimo.com/tools/thin/safety');
    expect(locs).not.toContain('https://aiskimo.com/is-rich-safe');
    // Child sitemap split lists only indexable compare/permission URLs.
    const parts = sitemapByType('https://aiskimo.com', [thin, rich], ['mcp']);
    expect(parts.listings.every((u) => !u.loc.includes('/tools/thin'))).toBe(true);
    expect(parts['is-safe']).toHaveLength(0);

    const richHtml = renderListing('https://aiskimo.com', rich, [thin, rich]);
    const thinHtml = renderListing('https://aiskimo.com', thin, [thin, rich]);
    const sitemapHas = (slug: string) => locs.includes(`https://aiskimo.com/tools/${slug}/safety`);
    expect(thinHtml.includes('noindex')).toBe(!sitemapHas('thin'));
    expect(richHtml.includes('name="robots" content="noindex')).toBe(!sitemapHas('rich'));
  });
});

describe('IndexNow persistence and production guard', () => {
  it('stays disabled outside production unless explicitly enabled', () => {
    expect(isIndexNowEnabled({ origin: 'https://preview.example' })).toBe(false);
    expect(isIndexNowEnabled({ origin: 'https://aiskimo.com' })).toBe(true);
    expect(
      isIndexNowEnabled({ origin: 'https://preview.example', envFlag: '1' }),
    ).toBe(true);
    expect(isIndexNowEnabled({ origin: 'https://aiskimo.com', envFlag: '0' })).toBe(false);
  });

  it('submits only new/changed/removed URLs once and persists state', async () => {
    const kv = createMemoryCacheKv();
    const desired = [
      { loc: 'https://aiskimo.com/threat-gauge', hash: 'h1' },
      { loc: 'https://aiskimo.com/compare/a-vs-b', hash: '' },
    ];
    const first = await syncIndexNowQueue({
      kv,
      desired,
      origin: 'https://aiskimo.com',
      fetchImpl: async () => new Response('', { status: 202 }),
    });
    expect(first.enabled).toBe(true);
    expect(first.submitted).toBe(2);

    const second = await syncIndexNowQueue({
      kv,
      desired,
      origin: 'https://aiskimo.com',
      fetchImpl: async () => {
        throw new Error('should not be called');
      },
    });
    expect(second.submitted).toBe(0);

    const { toSubmit } = indexNowDiff(
      [{ loc: 'https://aiskimo.com/threat-gauge', hash: 'h2' }],
      { updatedAt: '', urls: { 'https://aiskimo.com/threat-gauge': { hash: 'h1', sentAt: 'x' } } },
    );
    expect(toSubmit).toContain('https://aiskimo.com/threat-gauge');
  });

  it('does not mark failed submissions as sent and retries with backoff', async () => {
    const kv = createMemoryCacheKv();
    let calls = 0;
    const failed = await syncIndexNowQueue({
      kv,
      desired: [{ loc: 'https://aiskimo.com/tools/new/safety', hash: 'a' }],
      origin: 'https://aiskimo.com',
      maxRetries: 2,
      retryBaseMs: 1,
      fetchImpl: async () => {
        calls += 1;
        return new Response('nope', { status: 500 });
      },
    });
    expect(failed.ok).toBe(false);
    expect(failed.failed).toBe(1);
    expect(calls).toBe(3); // initial + 2 retries
    const retry = await syncIndexNowQueue({
      kv,
      desired: [{ loc: 'https://aiskimo.com/tools/new/safety', hash: 'a' }],
      origin: 'https://aiskimo.com',
      fetchImpl: async () => new Response('', { status: 202 }),
    });
    expect(retry.submitted).toBe(1);
  });

  it('partial gauge sync does not treat the rest of the queue as removed', async () => {
    const kv = createMemoryCacheKv();
    await syncIndexNowQueue({
      kv,
      desired: [
        { loc: 'https://aiskimo.com/tools/rich/safety', hash: 'a' },
        { loc: 'https://aiskimo.com/threat-gauge', hash: 'h1' },
      ],
      origin: 'https://aiskimo.com',
      fetchImpl: async () => new Response('', { status: 202 }),
    });
    const partial = await syncIndexNowQueue({
      kv,
      desired: [{ loc: 'https://aiskimo.com/threat-gauge', hash: 'h2' }],
      origin: 'https://aiskimo.com',
      removeMissing: false,
      fetchImpl: async () => new Response('', { status: 202 }),
    });
    expect(partial.submitted).toBe(1);
    expect(partial.removed).toBe(0);
    const again = await syncIndexNowQueue({
      kv,
      desired: [
        { loc: 'https://aiskimo.com/tools/rich/safety', hash: 'a' },
        { loc: 'https://aiskimo.com/threat-gauge', hash: 'h2' },
      ],
      origin: 'https://aiskimo.com',
      fetchImpl: async () => {
        throw new Error('should not resubmit unchanged listing');
      },
    });
    expect(again.submitted).toBe(0);
  });
});
