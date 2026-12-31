/**
 * Round 13: mobile overflow guards.
 *
 * Primary assertions are JSDOM-free CSS/HTML checks that always run in CI.
 * When Chromium is available (local / this agent image), Playwright also
 * renders /, /directory, and /use/gaming at 390×844 and asserts
 * documentElement.scrollWidth ≤ 390 and maincol fits the viewport.
 */

import { accessSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import { renderDirectory, renderHome, renderUseTag } from '@/ssr/pages';
import type { Listing } from './types';

function scoredListing(
  slug: string,
  name: string,
  score: number,
  description: string,
  categories: string[],
): Listing {
  const checks: CheckResult[] = [
    {
      id: 'transport_security',
      pillar: 'security',
      status: 'pass',
      summary: 'ok',
      evidence: { reachable: true },
      ...(() => {
        const p = pointsForStatus('pass', 10);
        return { points: p.points, maxPoints: 10, scoringNote: p.scoringNote };
      })(),
    },
  ];
  const trust = buildDualReport(checks, '2026-06-01T00:00:00.000Z');
  trust.security.score = score;
  trust.security.coverage = 90;
  trust.security.band = score >= 80 ? 'strong' : score >= 65 ? 'moderate' : 'weak';
  trust.coverage = 90;
  trust.label = 'good';
  trust.labelText = 'Good';
  return {
    id: slug,
    slug,
    name,
    description,
    url: `https://${slug}.example`,
    kind: 'tool',
    categories,
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${slug}.example`,
    trust,
  };
}

const listings = [
  scoredListing('alpha', 'AlphaCoderExtraLongNameWithoutBreaks', 92, 'Top security coding assistant for developers.', [
    'coding',
  ]),
  scoredListing('beta', 'Beta', 71, 'Writing helper for essays and blogs.', ['llm']),
  scoredListing('gamma', 'Gamma Game Studio', 55, 'NPC dialogue for gaming studios with Unity and Unreal.', ['llm']),
  scoredListing('delta', 'Delta', 40, '', ['productivity']),
  scoredListing('epsilon', 'Epsilon', 35, '   ', ['saas']),
  scoredListing('zeta', 'Zeta', 30, 'Research paper summarizer.', ['llm']),
];

const CHROME_CANDIDATES = [
  '/usr/local/bin/google-chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

/** First Chrome/Chromium binary that exists on this machine, or null. */
export function chromeExecutablePath(): string | null {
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

function chromeAvailable(): boolean {
  return chromeExecutablePath() != null;
}

describe('Round 13 mobile overflow CSS contract', () => {
  const html = renderDirectory('https://aiskimo.com', listings, { page: 1, total: listings.length });

  it('ships a 2-col mobile mosaic with minmax(0,1fr) and span clamps', () => {
    expect(html).toMatch(/@media \(max-width:\s*760px\)/);
    expect(html).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(html).toContain('align-items: stretch');
    expect(html).toContain('overflow-wrap: anywhere');
    expect(html).toMatch(/\.mosaic-tile\s*\{[^}]*min-width:\s*0/);
    expect(html).toContain('flex-direction: column');
    // Stacked search at full width on mobile
    expect(html).toMatch(
      /\.hero-search-form\s*\{[^}]*flex-direction:\s*column[^}]*width:\s*100%/,
    );
  });

  it('marks empty-description tiles compact and expands a row-fill last tile', () => {
    expect(html).toContain('is-compact');
    expect(html).toMatch(/cols-\d+/);
    // Delta / Epsilon have empty descriptions → compact path (no mosaic-body required)
    expect(html).toContain('Delta');
    expect(html).toContain('Epsilon');
  });

  it('desktop shell fills the viewport width (no 1400px cap)', () => {
    expect(html).toContain('max-width: none');
    expect(html).toContain('grid-template-columns: 168px minmax(0,1fr)');
  });
});

describe.runIf(chromeAvailable())('Round 13 Playwright 390px overflow', () => {
  it('keeps scrollWidth ≤ 390 on home, directory, and use/gaming', async () => {
    const { chromium } = await import('playwright');
    const pages: Array<{ name: string; html: string }> = [
      { name: 'home', html: renderHome('https://aiskimo.com', listings, { totalPublished: listings.length }) },
      {
        name: 'directory',
        html: renderDirectory('https://aiskimo.com', listings, { page: 1, total: listings.length }),
      },
      {
        name: 'use-gaming',
        html: renderUseTag(
          'https://aiskimo.com',
          'gaming',
          listings.filter((l) => /gaming|NPC|Unity|Unreal|game/i.test(`${l.name} ${l.description}`)),
          { page: 1, total: 1, noindex: true },
        ),
      },
    ];

    const executablePath = chromeExecutablePath();
    if (!executablePath) return;
    const browser = await chromium.launch({
      executablePath,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      for (const entry of pages) {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        await page.setContent(entry.html, { waitUntil: 'load' });
        // String evaluate so worker `tsc` (no DOM lib) does not see `document`.
        const metrics = (await page.evaluate(`(() => {
          const doc = globalThis.document;
          const main = doc.querySelector('.maincol');
          const mosaic = doc.querySelector('.mosaic');
          const shell = doc.querySelector('.shell');
          return {
            docScroll: doc.documentElement.scrollWidth,
            bodyScroll: doc.body.scrollWidth,
            mainW: main ? Math.round(main.getBoundingClientRect().width) : null,
            mosaicW: mosaic ? Math.round(mosaic.getBoundingClientRect().width) : null,
            shellW: shell ? Math.round(shell.getBoundingClientRect().width) : null,
            mosaicCols: mosaic ? globalThis.getComputedStyle(mosaic).gridTemplateColumns : null,
            shellAlign: shell ? globalThis.getComputedStyle(shell).alignItems : null,
          };
        })()`)) as {
          docScroll: number;
          bodyScroll: number;
          mainW: number | null;
          mosaicW: number | null;
          shellW: number | null;
          mosaicCols: string | null;
          shellAlign: string | null;
        };
        expect(metrics.docScroll, `${entry.name} documentElement.scrollWidth`).toBeLessThanOrEqual(390);
        expect(metrics.bodyScroll, `${entry.name} body.scrollWidth`).toBeLessThanOrEqual(390);
        expect(metrics.mainW, `${entry.name} maincol width`).toBeLessThanOrEqual(390);
        expect(metrics.mosaicW, `${entry.name} mosaic width`).toBeLessThanOrEqual(390);
        expect(metrics.shellAlign).toBe('stretch');
        // Two equal fr tracks — each must be well under half the viewport.
        const tracks = (metrics.mosaicCols || '').split(/\s+/).filter(Boolean);
        expect(tracks.length).toBe(2);
        for (const t of tracks) {
          const px = parseFloat(t);
          expect(px, `${entry.name} track ${t}`).toBeLessThanOrEqual(200);
        }
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }, 60_000);
});
