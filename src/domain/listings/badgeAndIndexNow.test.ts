import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import { qualifiesForScoreBadge } from '@/domain/trust/types';
import type { DualTrustReport } from '@/domain/trust/types';
import {
  badgeEmbedSnippet,
  renderListing,
  renderListingBadgeSvg,
  renderNotRatedBadgeSvg,
} from '@/ssr/pages';
import { isCanonicalAiskimoHost } from './hostRedirects';
import {
  INDEXNOW_KEY,
  indexNowPayload,
  isIndexNowKeyPath,
  scaleUrlsForIndexNow,
  submitIndexNowUrls,
} from './indexNow';
import { isWorkerStaticAssetPath } from './workerStaticPaths';
import type { Listing } from './types';

function listing(partial: Partial<Listing> & Pick<Listing, 'slug' | 'name'>): Listing {
  return {
    id: partial.slug,
    description: 'A listing used in badge tests for AIskimo.',
    url: `https://${partial.slug}.example`,
    kind: 'tool',
    categories: ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${partial.slug}.example`,
    ...partial,
  };
}

function report(
  label: DualTrustReport['label'],
  trustScore: number | null,
  extra?: Partial<DualTrustReport>,
): DualTrustReport {
  const base = emptyReport('2026-12-31T00:00:00.000Z');
  return {
    ...base,
    label,
    labelText:
      label === 'strong'
        ? 'Strong'
        : label === 'good'
          ? 'Good'
          : label === 'caution'
            ? 'Caution'
            : label === 'insufficient_evidence'
              ? 'Limited evidence'
              : label === 'high_concern'
                ? 'High concern'
                : 'Not checked',
    coverage: 80,
    stale: false,
    trust: { ...base.trust, score: trustScore, coverage: 80 },
    security: { ...base.security, score: trustScore, coverage: 80 },
    ...extra,
  };
}

describe('score badge eligibility', () => {
  it('rates Strong, Good, and Caution when Trust is numeric', () => {
    expect(qualifiesForScoreBadge(report('strong', 88))).toBe(true);
    expect(qualifiesForScoreBadge(report('good', 70))).toBe(true);
    expect(qualifiesForScoreBadge(report('caution', 55))).toBe(true);
  });

  it('does not rate limited evidence, high concern, missing score, or stale scans', () => {
    expect(qualifiesForScoreBadge(report('insufficient_evidence', 90))).toBe(false);
    expect(qualifiesForScoreBadge(report('high_concern', 40))).toBe(false);
    expect(qualifiesForScoreBadge(report('not_checked', null))).toBe(false);
    expect(qualifiesForScoreBadge(report('strong', null))).toBe(false);
    expect(qualifiesForScoreBadge(report('good', 72, { stale: true }))).toBe(false);
  });
});

describe('badge SVG', () => {
  it('shows label and Trust score and links back to the listing', () => {
    const row = listing({
      slug: 'botpress',
      name: 'Botpress',
      trust: report('strong', 88),
    });
    const svg = renderListingBadgeSvg(row, 'https://aiskimo.com');
    expect(svg).toContain('Strong');
    expect(svg).toContain('Trust 88');
    expect(svg).toContain('https://aiskimo.com/tools/botpress/safety');
    expect(svg).not.toContain('Not rated');
  });

  it('returns a Not rated badge for ineligible and missing slugs', () => {
    const limited = listing({
      slug: 'thin',
      name: 'Thin',
      trust: report('insufficient_evidence', 90),
    });
    expect(renderListingBadgeSvg(limited)).toContain('Not rated');
    expect(renderListingBadgeSvg(null)).toContain('Not rated');
    expect(renderNotRatedBadgeSvg()).toContain('Not rated');
  });

  it('exposes an embed snippet that links the badge back to the listing', () => {
    const snippet = badgeEmbedSnippet('https://aiskimo.com', 'botpress', 'Botpress');
    expect(snippet).toContain('href="https://aiskimo.com/tools/botpress/safety"');
    expect(snippet).toContain('src="https://aiskimo.com/badge/botpress.svg"');
    const html = renderListing(
      'https://aiskimo.com',
      listing({ slug: 'botpress', name: 'Botpress', trust: report('strong', 88) }),
      [],
    );
    expect(html).toContain('/badge/botpress.svg');
    expect(html).toContain('/tools/botpress/safety');
  });
});

describe('IndexNow and host allowlist', () => {
  it('serves the committed 32-hex key path and builds a keyLocation payload', () => {
    expect(INDEXNOW_KEY).toMatch(/^[0-9a-f]{32}$/);
    expect(isIndexNowKeyPath(`/${INDEXNOW_KEY}.txt`)).toBe(true);
    expect(isWorkerStaticAssetPath(`/${INDEXNOW_KEY}.txt`)).toBe(false);
    const payload = indexNowPayload({ urls: ['https://aiskimo.com/tools/botpress/safety'] });
    expect(payload.keyLocation).toBe(`https://aiskimo.com/${INDEXNOW_KEY}.txt`);
    expect(payload.host).toBe('aiskimo.com');
  });

  it('treats only aiskimo.com and www.aiskimo.com as canonical hosts', () => {
    expect(isCanonicalAiskimoHost('aiskimo.com')).toBe(true);
    expect(isCanonicalAiskimoHost('www.aiskimo.com')).toBe(true);
    expect(isCanonicalAiskimoHost('127.0.0.1')).toBe(false);
    expect(isCanonicalAiskimoHost('localhost')).toBe(false);
  });

  it('builds scale IndexNow URL lists without truncating to 200', async () => {
    const empty = scaleUrlsForIndexNow('https://aiskimo.com', [], ['saas']);
    expect(empty).toContain('https://aiskimo.com/threat-gauge');
    expect(empty).not.toContain('https://aiskimo.com/gauge');

    const urls = scaleUrlsForIndexNow('https://aiskimo.com', [], ['saas'], {
      gaugeDays: ['2026-12-31'],
    });
    expect(urls).toContain('https://aiskimo.com/threat-gauge');
    expect(urls).toContain('https://aiskimo.com/gauge');
    expect(urls).toContain('https://aiskimo.com/gauge/2026-12-31');
    const calls: Array<{ url: string; body: string }> = [];
    const result = await submitIndexNowUrls({
      urls: ['https://aiskimo.com/compare/a-vs-b'],
      fetchImpl: async (input, init) => {
        calls.push({ url: String(input), body: String(init?.body || '') });
        return new Response('', { status: 202 });
      },
    });
    expect(result.ok).toBe(true);
    expect(result.status).toBe(202);
    expect(calls[0]?.url).toContain('api.indexnow.org');
    expect(calls[0]?.body).toContain('compare/a-vs-b');
  });
});
