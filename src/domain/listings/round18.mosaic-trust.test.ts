/**
 * Round 18: CSS-only mosaic (no JS spans), Trust v0.5 soft WARN / serious FAIL,
 * 429 evidence redaction, short /use titles.
 */
import { accessSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  TRUST_INCOMPLETE_CAP,
  buildDualReport,
  hasSeriousFail,
  isSeriousFail,
  pointsForStatus,
} from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import { TRUST_CHECK_VERSION, labelText } from '@/domain/trust/types';
import {
  renderDirectory,
  renderHome,
  renderListing,
  renderMethodology,
  renderSafetyPage,
  renderUseTag,
} from '@/ssr/pages';
import { assignMosaicRanks, mosaicLayoutForRank } from './mosaic';
import { useTagTitle } from './useTags';
import type { Listing } from './types';

function check(
  id: CheckResult['id'],
  pillar: CheckResult['pillar'],
  status: CheckResult['status'],
  maxPoints: number,
  summary?: string,
  evidence: Record<string, unknown> = {},
): CheckResult {
  const { points, scoringNote } = pointsForStatus(status, maxPoints);
  return {
    id,
    pillar,
    status,
    summary: summary ?? status,
    evidence,
    points: status === 'skip' || status === 'unknown' ? 0 : points,
    maxPoints,
    scoringNote,
  };
}

const fullSecurityPass: CheckResult[] = [
  check('transport_security', 'security', 'pass', 10),
  check('authentication', 'security', 'pass', 20),
  check('permissions', 'security', 'pass', 20),
  check('known_vulnerabilities', 'security', 'pass', 25),
  check('dependencies_integrity', 'security', 'pass', 10),
  check('maintenance', 'security', 'pass', 10),
  check('web_security_config', 'security', 'pass', 5),
];

const fullTrustPass: CheckResult[] = [
  check('publisher_identity', 'trust', 'pass', 20),
  check('privacy_policy', 'trust', 'pass', 15),
  check('data_retention', 'trust', 'pass', 20),
  check('training_sharing', 'trust', 'pass', 20),
  check('security_disclosure', 'trust', 'pass', 15),
  check('ownership_transparency', 'trust', 'pass', 10),
];

function listingFromChecks(slug: string, checks: CheckResult[]): Listing {
  const trust = buildDualReport(checks, '2026-06-01T00:00:00.000Z');
  return {
    id: slug,
    slug,
    name: slug,
    description: 'Tool description long enough for mosaic tiles and clipping tests on AIskimo.',
    url: `https://${slug}.example`,
    kind: 'tool',
    categories: ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${slug}.example`,
    trust,
  };
}

describe('Round 18 Trust v0.5', () => {
  it('publishes methodology v0.5 soft-WARN / serious-FAIL rules', () => {
    expect(TRUST_CHECK_VERSION).toBe('0.5.0');
    const html = renderMethodology('https://aiskimo.com', 'changelog');
    expect(html).toContain('v0.5.0');
    expect(html).toContain('serious FAIL');
    expect(labelText('insufficient_evidence')).toBe('Limited evidence');
  });

  it('does not label High concern for missing privacy, disclosure, or headers', () => {
    // Stored scans may still say FAIL; v0.5 coerces these soft gaps to WARN.
    const soft = buildDualReport([
      ...fullSecurityPass.map((c) =>
        c.id === 'web_security_config'
          ? check('web_security_config', 'security', 'fail', 5, 'No common security headers observed.')
          : c,
      ),
      check('publisher_identity', 'trust', 'pass', 20),
      check('privacy_policy', 'trust', 'fail', 15, 'No privacy policy link or common path found.'),
      check('data_retention', 'trust', 'pass', 20),
      check('training_sharing', 'trust', 'pass', 20),
      check('security_disclosure', 'trust', 'fail', 15, 'No security.txt or obvious disclosure contact found.'),
      check('ownership_transparency', 'trust', 'pass', 10),
    ]);
    expect(soft.checks.filter((c) => c.status === 'fail')).toHaveLength(0);
    expect(soft.label).not.toBe('high_concern');
    expect(soft.trust.score).toBeGreaterThan(0);
    expect(hasSeriousFail(soft.checks)).toBe(false);
  });

  it('requires a serious FAIL for High concern (no HTTPS)', () => {
    const badTls = buildDualReport([
      check('transport_security', 'security', 'fail', 10, 'Site is not served over HTTPS.'),
      ...fullSecurityPass.filter((c) => c.id !== 'transport_security'),
      ...fullTrustPass,
    ]);
    expect(isSeriousFail(badTls.checks.find((c) => c.id === 'transport_security')!)).toBe(true);
    expect(badTls.label).toBe('high_concern');
  });

  it('treats critical advisories as serious FAIL and high-only as non-serious', () => {
    const critical = check(
      'known_vulnerabilities',
      'security',
      'fail',
      25,
      '1 critical advisory',
      { critical: true, items: [{ id: 'GHSA-1', severity: 'critical' }] },
    );
    expect(isSeriousFail(critical)).toBe(true);
    const highOnly = check(
      'known_vulnerabilities',
      'security',
      'warn',
      25,
      '1 high advisory',
      { items: [{ id: 'GHSA-2', severity: 'high' }] },
    );
    expect(isSeriousFail(highOnly)).toBe(false);
  });

  it('projects a sane distribution on fixtures shaped like the 1,165-listing mix', () => {
    // Approximate the R17 overcorrection mix: many soft gaps, few serious fails.
    const fixtures: CheckResult[][] = [];
    for (let i = 0; i < 500; i++) {
      fixtures.push([
        ...fullSecurityPass.map((c) =>
          c.id === 'web_security_config'
            ? check('web_security_config', 'security', 'warn', 5, 'No common security headers observed.')
            : c,
        ),
        check('publisher_identity', 'trust', 'pass', 20),
        check('privacy_policy', 'trust', i % 3 === 0 ? 'warn' : 'pass', 15, 'privacy'),
        check('data_retention', 'trust', 'pass', 20),
        check('training_sharing', 'trust', 'pass', 20),
        check(
          'security_disclosure',
          'trust',
          i % 2 === 0 ? 'warn' : 'pass',
          15,
          'No security.txt or obvious disclosure contact found.',
        ),
        check('ownership_transparency', 'trust', 'pass', 10),
      ]);
    }
    for (let i = 0; i < 50; i++) {
      fixtures.push([
        check('transport_security', 'security', 'fail', 10, 'Site is not served over HTTPS.'),
        ...fullSecurityPass.filter((c) => c.id !== 'transport_security'),
        ...fullTrustPass,
      ]);
    }
    // Keep Trust-100 rare (≤3% of the projected mix).
    for (let i = 0; i < 20; i++) {
      fixtures.push([...fullSecurityPass, ...fullTrustPass]);
    }
    // Incomplete 429 coverage cases
    for (let i = 0; i < 200; i++) {
      fixtures.push([
        ...fullSecurityPass.filter((c) => c.id !== 'known_vulnerabilities'),
        check('known_vulnerabilities', 'security', 'unknown', 25, 'Advisories check not completed.', {
          incomplete: true,
          status: 429,
        }),
        ...fullTrustPass,
      ]);
    }

    const reports = fixtures.map((checks) => buildDualReport(checks));
    const high = reports.filter((r) => r.label === 'high_concern').length;
    const trust100 = reports.filter((r) => r.trust.score === 100).length;
    const trust0 = reports.filter((r) => r.trust.score === 0).length;
    const topTier = reports.filter((r) => {
      const t = r.trust.score;
      return t != null && t >= 85 && t <= 95;
    }).length;

    expect(high / reports.length).toBeLessThanOrEqual(0.15);
    expect(trust100 / reports.length).toBeLessThanOrEqual(0.03);
    expect(trust0).toBe(0);
    expect(topTier).toBeGreaterThan(0);

    // 429 incompletes never drop below the soft-cap band without a serious FAIL.
    for (const r of reports) {
      if (r.checks.some((c) => c.evidence?.status === 429)) {
        expect(r.label).not.toBe('high_concern');
        if (r.trust.score != null) {
          expect(r.trust.score).toBeLessThanOrEqual(TRUST_INCOMPLETE_CAP);
          expect(r.trust.score).toBeGreaterThan(50);
        }
      }
    }
  });
});

describe('Round 18 mosaic CSS-only', () => {
  it('ships fixed size classes and no ResizeObserver masonry script', () => {
    const html = renderDirectory('https://aiskimo.com', [], { page: 1, total: 0 });
    expect(html).toContain('grid-template-columns: repeat(4, minmax(0, 1fr))');
    expect(html).toContain('grid-auto-rows: 168px');
    expect(html).toContain('grid-auto-flow: dense');
    expect(html).toContain('.mosaic-tile.size-large');
    expect(html).toContain('.mosaic-tile.size-wide');
    expect(html).toContain('.mosaic-tile.size-tall');
    expect(html).toContain('.mosaic-tile.size-small');
    expect(html).not.toContain('ResizeObserver');
    expect(html).not.toContain('gridRowEnd');
    expect(html).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });

  it('assigns large/wide/tall/small sizes deterministically', () => {
    expect(mosaicLayoutForRank(1, 0)).toMatchObject({ size: 'large', cols: 2, rows: 2 });
    expect(mosaicLayoutForRank(2, 1)).toMatchObject({ size: 'wide', cols: 2, rows: 1 });
    // Round 21 featured pattern: ranks 2–3 are medium (wide); tall is hole-fill only.
    expect(mosaicLayoutForRank(3, 2)).toMatchObject({ size: 'wide', cols: 2, rows: 1 });
    const listings = Array.from({ length: 12 }, (_, i) =>
      listingFromChecks(`t${i}`, [...fullSecurityPass, ...fullTrustPass]),
    );
    const ranked = assignMosaicRanks(listings);
    expect(ranked.every((r) => ['large', 'wide', 'tall', 'small'].includes(r.mosaicSize))).toBe(true);
  });

  it('uses short /use titles and omits page 1', () => {
    expect(useTagTitle('gaming')).toBe('AI tools for gaming');
    const p1 = renderUseTag('https://aiskimo.com', 'gaming', [], { page: 1, total: 0, noindex: true });
    expect(p1).toMatch(/<title>AI tools for gaming \| AIskimo<\/title>/);
    expect(p1).not.toMatch(/<title>[^<]*page 1/);
    const p2 = renderUseTag('https://aiskimo.com', 'gaming', [], { page: 2, total: 200, noindex: true });
    expect(p2).toMatch(/page 2 \| AIskimo/);
  });

  it('redacts raw 429 evidence on detail and safety pages', () => {
    const listing = listingFromChecks('alterlab-mcp', [
      ...fullSecurityPass.filter((c) => c.id !== 'known_vulnerabilities'),
      check('known_vulnerabilities', 'security', 'unknown', 25, 'GitHub API returned 429', {
        incomplete: true,
        status: 429,
      }),
      ...fullTrustPass,
    ]);
    const detail = renderListing('https://aiskimo.com', listing, [listing]);
    const safety = renderSafetyPage('https://aiskimo.com', listing, [listing]);
    for (const html of [detail, safety]) {
      expect(html).toContain('Check not completed (rate limited); will retry');
      expect(html).not.toMatch(/>\s*429\s*</);
      expect(html).not.toContain('status 429');
      expect(html).not.toContain('GitHub API returned 429');
    }
  });
});

const CHROME_CANDIDATES = [
  '/usr/local/bin/google-chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

function chromeExecutablePath(): string | null {
  for (const p of CHROME_CANDIDATES) {
    try {
      accessSync(p);
      return p;
    } catch {
      /* continue */
    }
  }
  return null;
}

describe.runIf(chromeExecutablePath() != null)('Round 18 mosaic overlap Playwright', () => {
  it('has zero intersecting tile rects at 1440px and 390px', async () => {
    const listings24 = Array.from({ length: 24 }, (_, i) =>
      listingFromChecks(`tool-${i}`, [...fullSecurityPass, ...fullTrustPass]),
    );
    const listings100 = Array.from({ length: 100 }, (_, i) =>
      listingFromChecks(`dir-${i}`, [...fullSecurityPass, ...fullTrustPass]),
    );
    const pages = [
      { name: 'home-1440', w: 1440, h: 900, html: renderHome('https://aiskimo.com', listings24, { totalPublished: 24 }) },
      {
        name: 'dir-1440',
        w: 1440,
        h: 900,
        html: renderDirectory('https://aiskimo.com', listings100, { page: 1, total: 100 }),
      },
      { name: 'home-390', w: 390, h: 844, html: renderHome('https://aiskimo.com', listings24, { totalPublished: 24 }) },
      {
        name: 'dir-390',
        w: 390,
        h: 844,
        html: renderDirectory('https://aiskimo.com', listings100, { page: 1, total: 100 }),
      },
    ];

    const { chromium } = await import('playwright');
    const browser = await chromium.launch({
      executablePath: chromeExecutablePath()!,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      for (const entry of pages) {
        const context = await browser.newContext({ viewport: { width: entry.w, height: entry.h } });
        const page = await context.newPage();
        // Layout comes from inlined SSR CSS. Skip remote fonts so CI does not wait on Google Fonts.
        await page.route('**/*', (route) => {
          const url = route.request().url();
          if (url.startsWith('data:') || url.startsWith('about:')) return route.continue();
          return route.abort();
        });
        await page.setContent(entry.html, { waitUntil: 'domcontentloaded' });
        const result = (await page.evaluate(`(() => {
          const tiles = Array.from(document.querySelectorAll('.mosaic-tile'));
          const rects = tiles.map((t) => {
            const r = t.getBoundingClientRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
          });
          let overlaps = 0;
          for (let i = 0; i < rects.length; i++) {
            for (let j = i + 1; j < rects.length; j++) {
              const a = rects[i], b = rects[j];
              const overlap = !(a.right <= b.x + 0.5 || b.right <= a.x + 0.5 || a.bottom <= b.y + 0.5 || b.bottom <= a.y + 0.5);
              if (overlap) overlaps += 1;
            }
          }
          const mosaic = document.querySelector('.mosaic');
          let uncovered = 1;
          if (mosaic && rects.length) {
            const mr = mosaic.getBoundingClientRect();
            const area = Math.max(1, mr.width * mr.height);
            let covered = 0;
            for (const r of rects) covered += r.w * r.h;
            uncovered = Math.max(0, 1 - covered / area);
          }
          return {
            overlaps,
            uncovered,
            scrollWidth: document.documentElement.scrollWidth,
            tileCount: tiles.length,
          };
        })()`)) as { overlaps: number; uncovered: number; scrollWidth: number; tileCount: number };
        expect(result.tileCount, entry.name).toBeGreaterThan(0);
        expect(result.overlaps, `${entry.name} overlaps`).toBe(0);
        if (entry.w === 390) {
          expect(result.scrollWidth, entry.name).toBeLessThanOrEqual(390);
        } else {
          // Zero overlaps beat coverage; desktop mosaic should stay under 8% blank.
          expect(result.uncovered, `${entry.name} uncovered`).toBeLessThanOrEqual(0.08);
        }
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }, 30_000);
});
