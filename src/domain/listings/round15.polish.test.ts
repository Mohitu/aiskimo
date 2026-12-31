/**
 * Round 15 polish: trust ranking labels, word-boundary clamps, findings
 * for scanned tiles, and a real mobile More chip expander.
 */
import { describe, expect, it } from 'vitest';
import { buildDualReport, emptyReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import { clipAtWord, renderDirectory, renderHome, renderListing, topFindings } from '@/ssr/pages';
import { AISKIMO_UI_JS } from '@/ssr/clientUi';
import { listingRankScore, sortByTrustScore } from './mosaic';
import type { Listing } from './types';
import { accessSync } from 'node:fs';
import { chromeExecutablePath } from './layout.overflow.test';

function listing(partial: Partial<Listing> & Pick<Listing, 'slug' | 'name'>): Listing {
  return {
    id: partial.slug,
    description: '',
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

function withChecks(slug: string, name: string, trustScore: number, checks: CheckResult[]): Listing {
  const trust = buildDualReport(checks, '2026-06-01T00:00:00.000Z');
  trust.trust.score = trustScore;
  trust.security.score = Math.max(0, trustScore - 4);
  trust.coverage = 85;
  trust.label = 'good';
  trust.labelText = 'Good';
  return listing({
    slug,
    name,
    description: 'A longer description that should wrap cleanly at word boundaries without mid-word cuts.',
    categories: ['coding'],
    trust,
  });
}

const passTransport: CheckResult = {
  id: 'transport_security',
  pillar: 'security',
  status: 'pass',
  summary: 'HTTPS is enforced on the public site.',
  evidence: { reachable: true },
  ...(() => {
    const p = pointsForStatus('pass', 10);
    return { points: p.points, maxPoints: 10, scoringNote: p.scoringNote };
  })(),
};

const warnHeaders: CheckResult = {
  id: 'web_security_config',
  pillar: 'security',
  status: 'warn',
  summary: 'HSTS missing on apex.',
  evidence: {},
  ...(() => {
    const p = pointsForStatus('warn', 12);
    return { points: p.points, maxPoints: 12, scoringNote: p.scoringNote };
  })(),
};

describe('Round 15 clipAtWord', () => {
  it('clips on a word boundary and never mid-token', () => {
    const text = 'Automated security score with evidence for every listing';
    const clipped = clipAtWord(text, 28);
    expect(clipped.endsWith('…')).toBe(true);
    // Must not end mid-word (letter immediately before ellipsis from a truncated token)
    expect(clipped).toBe('Automated security score…');
    expect(clipped.startsWith('Automated security')).toBe(true);
  });

  it('returns short strings unchanged', () => {
    expect(clipAtWord('Short blurb', 80)).toBe('Short blurb');
  });
});

describe('Round 15 topFindings + ranking', () => {
  it('surfaces real check findings for scanned listings', () => {
    const scanned = withChecks('botpress', 'Botpress', 88, [passTransport, warnHeaders]);
    const findings = topFindings(scanned, 3);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0]!.status).toBe('warn');
    expect(findings.some((f) => /header|HSTS|Transport|HTTPS/i.test(`${f.title} ${f.summary}`))).toBe(true);

    const html = renderDirectory('https://aiskimo.com', [scanned], { page: 1, total: 1 });
    expect(html).toContain('mosaic-findings');
    expect(html).not.toContain('No check findings yet');
    expect(html).not.toContain('Not scanned yet.');
    expect(html).toContain('ranked by trust score');
    expect(html).not.toContain('Top by security');
    expect(html).not.toContain('TOP BY SECURITY');
    const home = renderHome('https://aiskimo.com', [scanned], { totalPublished: 1 });
    expect(home).toMatch(/ranked by Trust Score/i);
    expect(home).not.toContain('TOP BY SECURITY');
    expect(home).not.toContain('Top by security');
    const listingPage = renderListing('https://aiskimo.com', scanned, [scanned]);
    expect(listingPage).toContain('TOP BY TRUST');
    expect(listingPage).not.toContain('TOP BY SECURITY');
  });

  it('falls back to scan signals when checks are empty but a scan exists', () => {
    const scannedNoChecks = listing({
      slug: 'e2b',
      name: 'e2b',
      url: 'https://e2b.dev',
      description: 'Cloud sandboxes for AI agents.',
        trust: (() => {
        const base = emptyReport('2026-06-01T00:00:00.000Z');
        return {
          ...base,
          label: 'good' as const,
          labelText: 'Good',
          coverage: 80,
          checks: [],
          security: { ...base.security, score: 72, coverage: 80, band: 'moderate' as const, checks: [] },
          trust: { ...base.trust, score: 70, coverage: 80, band: 'moderate' as const, checks: [] },
        };
      })(),
    });
    const findings = topFindings(scannedNoChecks, 3);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.some((f) => /HTTPS|coverage|security|policy/i.test(`${f.title} ${f.summary}`))).toBe(
      true,
    );
    const html = renderDirectory('https://aiskimo.com', [scannedNoChecks], { page: 1, total: 1 });
    expect(html).toContain('mosaic-findings');
    expect(html).not.toContain('Not scanned yet.');
    expect(html).not.toContain('No check findings yet');
  });

  it('shows empty state only when truly unscanned', () => {
    const blank = listing({
      slug: 'fresh',
      name: 'Fresh',
      description: 'Never scanned.',
      trust: undefined,
    });
    expect(topFindings(blank)).toEqual([]);
    const html = renderDirectory('https://aiskimo.com', [blank], { page: 1, total: 1 });
    expect(html).toContain('Not scanned yet.');
  });

  it('ranks by trust score (not security)', () => {
    const highTrust = withChecks('high-t', 'High Trust', 95, [passTransport]);
    highTrust.trust!.security.score = 40;
    const highSec = withChecks('high-s', 'High Sec', 50, [passTransport]);
    highSec.trust!.security.score = 99;
    expect(listingRankScore(highTrust)).toBe(95);
    expect(sortByTrustScore([highSec, highTrust]).map((l) => l.slug)).toEqual(['high-t', 'high-s']);
  });

  it('ships a real More button with aria-expanded and expand script', () => {
    const html = renderHome('https://aiskimo.com', [withChecks('alpha', 'Alpha', 90, [passTransport])], {
      totalPublished: 1,
    });
    expect(html).toMatch(/<button type="button" class="use-chips-more"[^>]*aria-expanded="false"/);
    expect(html).toContain('aria-controls="use-chips"');
    expect(html).toContain('/aiskimo-ui.js');
    expect(AISKIMO_UI_JS).toContain("classList.toggle('is-expanded')");
    expect(html).toContain('flex-wrap: nowrap');
    expect(html).toContain('white-space: nowrap');
    expect(html).toMatch(/\.mosaic-subscores\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(html).toMatch(/-webkit-line-clamp:\s*[2345]/);
    // Mobile fold: shorter chrome so the first tile peeks in
    expect(html).toMatch(/\.top-inner\s*\{[^}]*height:\s*60px/);
    expect(html).toMatch(/\.hero-search-form\s+\.btn-primary\s*\{[^}]*height:\s*40px/);
  });
});

describe.runIf(() => {
  try {
    const p = chromeExecutablePath();
    if (!p) return false;
    accessSync(p);
    return true;
  } catch {
    return false;
  }
})('Round 15 Playwright More + first-tile fold', () => {
  it('expands chip row and keeps first mosaic tile in the 390×844 fold', async () => {
    const { chromium } = await import('playwright');
    const listings = [
      withChecks('alpha', 'Alpha', 92, [passTransport, warnHeaders]),
      withChecks('beta', 'Beta', 80, [passTransport]),
      withChecks('gamma', 'Gamma', 70, [passTransport]),
    ];
    const html = renderDirectory('https://aiskimo.com', listings, { page: 1, total: listings.length });
    const executablePath = chromeExecutablePath();
    if (!executablePath) return;
    const browser = await chromium.launch({
      executablePath,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (url.includes('fonts.googleapis') || url.includes('fonts.gstatic')) {
          return route.abort();
        }
        if (url.includes('/aiskimo-ui.js')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: AISKIMO_UI_JS,
          });
        }
        if (url === 'https://aiskimo.com/directory' || url.endsWith('/directory')) {
          return route.fulfill({ status: 200, contentType: 'text/html', body: html });
        }
        return route.fulfill({ status: 204, body: '' });
      });
      await page.goto('https://aiskimo.com/directory', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(`() => Boolean(document.querySelector('.use-chips-more'))`);
      const before = (await page.evaluate(`(() => {
        const btn = globalThis.document.querySelector('.use-chips-more');
        const shell = globalThis.document.querySelector('.use-chips-shell');
        const tile = globalThis.document.querySelector('.mosaic-tile');
        const rect = tile ? tile.getBoundingClientRect() : null;
        return {
          expanded: btn ? btn.getAttribute('aria-expanded') : null,
          shellOpen: shell ? shell.classList.contains('is-expanded') : null,
          tileTop: rect ? Math.round(rect.top) : null,
          scrollW: globalThis.document.documentElement.scrollWidth,
        };
      })()`)) as {
        expanded: string | null;
        shellOpen: boolean | null;
        tileTop: number | null;
        scrollW: number;
      };
      expect(before.expanded).toBe('false');
      expect(before.shellOpen).toBe(false);
      expect(before.scrollW).toBeLessThanOrEqual(390);
      expect(before.tileTop).not.toBeNull();
      expect(before.tileTop!).toBeLessThan(844);

      await page.click('.use-chips-more');
      const after = (await page.evaluate(`(() => {
        const btn = globalThis.document.querySelector('.use-chips-more');
        const shell = globalThis.document.querySelector('.use-chips-shell');
        const chips = globalThis.document.querySelector('.use-chips');
        return {
          expanded: btn ? btn.getAttribute('aria-expanded') : null,
          label: btn ? btn.textContent : null,
          shellOpen: shell ? shell.classList.contains('is-expanded') : null,
          wrap: chips ? globalThis.getComputedStyle(chips).flexWrap : null,
          scrollW: globalThis.document.documentElement.scrollWidth,
        };
      })()`)) as {
        expanded: string | null;
        label: string | null;
        shellOpen: boolean | null;
        wrap: string | null;
        scrollW: number;
      };
      expect(after.expanded).toBe('true');
      expect(after.label).toBe('Fewer');
      expect(after.shellOpen).toBe(true);
      expect(after.wrap).toBe('wrap');
      expect(after.scrollW).toBeLessThanOrEqual(390);
      await context.close();
    } finally {
      await browser.close();
    }
  }, 60_000);
});
