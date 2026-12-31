import { accessSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import type { Listing } from './types';
import { AISKIMO_UI_JS } from '@/ssr/clientUi';
import { renderDirectory, renderHome, renderUseTag } from '@/ssr/pages';
import { assignMosaicRanks, sortByTrustScore } from './mosaic';
import { DIRECTORY_PAGE_SIZE } from './pagination';
import { listingUseTags } from './useTags';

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

function scoredListing(slug: string, name: string, score: number, description: string, categories: string[]): Listing {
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

describe('Round 11 mosaic layout SSR', () => {
  const listings = [
    scoredListing('alpha', 'Alpha', 92, 'Top security coding assistant for developers.', ['coding']),
    scoredListing('beta', 'Beta', 71, 'Writing helper for essays and blogs.', ['llm']),
    scoredListing('gamma', 'Gamma', 55, 'NPC dialogue for gaming studios.', ['llm']),
    scoredListing('delta', 'Delta', 40, 'Generic productivity notes.', ['productivity']),
  ];

  it('orders tiles by trust score and keeps every listing reachable via <a href>', () => {
    const html = renderDirectory('https://aiskimo.com', listings, { page: 1, total: listings.length });
    expect(html).toMatch(/class="mos(\s|")/);
    expect(html).toContain('class="mos list"');
    expect(html.indexOf('Alpha')).toBeLessThan(html.indexOf('Beta'));
    expect(html.indexOf('Beta')).toBeLessThan(html.indexOf('Gamma'));
    expect(html).toContain('class="ov"');
    expect(html).toContain('class="fold"');
    for (const l of listings) {
      expect(html).toContain(`href="https://aiskimo.com/tools/${l.slug}/safety"`);
      expect(html).toContain(`data-open="${l.slug}"`);
    }
    const ranked = assignMosaicRanks(sortByTrustScore(listings), 0, 'list');
    expect(ranked[0].slug).toBe('alpha');
    expect(ranked[0].rank).toBe(1);
    expect(ranked.every((t) => t.mosaicSize !== 'large')).toBe(true);
    expect(html).toContain('class="use"');
    expect(html).toContain('class="more"');
    expect(html).toContain('class="sf"');
    expect(html).not.toContain('class="rrail"');
    expect(html).toMatch(/class="more"[^>]*aria-expanded="false"/);
    // Directory list tiles are all medium: same size and same content model.
    expect(html).toMatch(/class="tile me /);
    expect(html).not.toMatch(/class="tile sm\b/);
    expect(html).not.toMatch(/class="tile[^"]*\bxl\b/);
    expect(html).toContain('class="nums"');
    expect(html).toContain('class="st ');
    expect(html).toContain('class="slab"');
    expect(html).toContain('class="cov"');
    expect(html).toContain('<dt>Security</dt>');
    expect(html).toContain('<dt>Trust</dt>');
  });

  it('empty-description directory tiles stay medium and still show chips', () => {
    const empty = scoredListing('blank', 'Blank Tool', 22, '', ['coding']);
    const html = renderDirectory('https://aiskimo.com', [...listings, empty], {
      page: 1,
      total: listings.length + 1,
    });
    expect(html).toContain('Blank Tool');
    expect(html).toMatch(/Blank Tool[\s\S]*?class="tile me /);
    expect(html).toMatch(/Blank Tool[\s\S]*?Coding tools/);
    expect(html).toMatch(/Blank Tool[\s\S]*?Programming/);
    expect(html).not.toMatch(/class="tile sm\b/);
  });

  it('home featured mosaic links to directory and exposes crawlable search', () => {
    const html = renderHome('https://aiskimo.com', listings, { totalPublished: listings.length });
    expect(html).toContain('action="/search"');
    expect(html).toContain('href="/directory"');
    expect(html).toContain('href="/use/gaming"');
    expect(html).toMatch(/class="tile /);
    expect(html).toContain('class="mos"');
    expect(html).not.toContain('class="rrail"');
    expect(html).toContain('repeat(12,minmax(0,1fr))');
    expect(html).toContain('Featured tools');
    expect(html).toContain('class="pg"');
    expect(html).toContain('class="wall"');
  });

  it('use/gaming follows noindex when fewer than 3 scanned tagged listings', () => {
    const gaming = listings.filter((l) => listingUseTags(l).includes('gaming'));
    expect(gaming.length).toBeGreaterThan(0);
    const thin = renderUseTag('https://aiskimo.com', 'gaming', gaming, {
      page: 1,
      total: gaming.length,
      noindex: true,
    });
    expect(thin).toContain('noindex');
    expect(thin).toContain('AI tools for gaming');
    expect(thin).toContain(`href="https://aiskimo.com/tools/${gaming[0].slug}/safety"`);

    const richPool = [1, 2, 3].map((i) =>
      scoredListing(`game-${i}`, `Game ${i}`, 80 - i, 'AI for gaming quests.', ['llm']),
    );
    const rich = renderUseTag('https://aiskimo.com', 'gaming', richPool, {
      page: 1,
      total: richPool.length,
      noindex: false,
    });
    expect(rich).not.toContain('noindex,follow');
  });
});

describe.runIf(chromeExecutablePath() != null)('Directory list tiles fully populated', () => {
  it('fills every card on directory pages 1–3 at 1440 and 390', async () => {
    const cats = ['coding', 'llm', 'agent', 'mcp', 'security', 'productivity', 'saas', 'voice'];
    const pool = Array.from({ length: DIRECTORY_PAGE_SIZE * 2 + 40 }, (_, i) =>
      scoredListing(
        `dir-tile-${i}`,
        `Directory Tool ${i}`,
        95 - (i % 40),
        `Public evidence trail for directory tile ${i}.`,
        [cats[i % cats.length]!],
      ),
    );
    const pages = [1, 2, 3].map((page) => {
      const start = (page - 1) * DIRECTORY_PAGE_SIZE;
      const slice = pool.slice(start, start + DIRECTORY_PAGE_SIZE);
      return {
        page,
        path: page === 1 ? '/directory' : `/directory/page/${page}`,
        html: renderDirectory('https://aiskimo.com', slice, {
          page,
          total: pool.length,
        }),
        count: slice.length,
      };
    });
    expect(pages[0]!.count).toBe(DIRECTORY_PAGE_SIZE);
    expect(pages[1]!.count).toBe(DIRECTORY_PAGE_SIZE);
    expect(pages[2]!.count).toBe(40);

    const { chromium } = await import('playwright');
    const browser = await chromium.launch({
      executablePath: chromeExecutablePath()!,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (url.includes('/aiskimo-ui.js')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: AISKIMO_UI_JS,
          });
        }
        if (url.includes('/fonts/')) {
          const name = url.split('/fonts/')[1]!;
          try {
            return route.fulfill({
              status: 200,
              contentType: 'font/woff2',
              body: readFileSync(resolve(process.cwd(), 'public/fonts', name)),
            });
          } catch {
            return route.fulfill({ status: 404, body: '' });
          }
        }
        let pathname = '/';
        try {
          pathname = new URL(url).pathname.replace(/\/$/, '') || '/';
        } catch {
          /* ignore */
        }
        const hit = pages.find((p) => {
          const want = p.path.replace(/\/$/, '') || '/';
          return pathname === want;
        });
        if (hit) {
          return route.fulfill({ status: 200, contentType: 'text/html', body: hit.html });
        }
        return route.fulfill({ status: 204, body: '' });
      });

      for (const width of [1440, 390] as const) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 900,
        });
        for (const entry of pages) {
          await page.goto(`https://aiskimo.com${entry.path}`, { waitUntil: 'domcontentloaded' });
          await page.waitForTimeout(120);
          const report = (await page.evaluate(`(() => {
            const tiles = [...document.querySelectorAll('.mos.list .tile')];
            const issues = [];
            for (const tile of tiles) {
              const cls = tile.className;
              const rank = tile.querySelector('.rk')?.textContent?.trim() || '?';
              if (!/\\bme\\b/.test(cls) || /\\bsm\\b/.test(cls)) {
                issues.push(rank + ' not medium: ' + cls);
                continue;
              }
              const need = [
                ['.slab', 'Trust ring'],
                ['.slab > b', 'Trust number'],
                ['.ds', 'description'],
                ['.cov', 'evidence bar'],
                ['.nums', 'score row'],
                ['.nums dt', 'Security/Trust labels'],
                ['.chips', 'chips'],
                ['.st', 'status label'],
                ['a.open[data-open]', 'modal open'],
              ];
              for (const [sel, label] of need) {
                if (!tile.querySelector(sel)) issues.push(rank + ' missing ' + label);
              }
              const dts = [...tile.querySelectorAll('.nums dt')].map((el) => el.textContent);
              if (!dts.includes('Security') || !dts.includes('Trust')) {
                issues.push(rank + ' incomplete nums: ' + dts.join(','));
              }
            }
            return { count: tiles.length, issues };
          })()`)) as { count: number; issues: string[] };
          expect(report.count, `${entry.path}@${width} tile count`).toBe(entry.count);
          expect(report.issues, `${entry.path}@${width} ${JSON.stringify(report.issues)}`).toEqual([]);
        }
      }
      await context.close();
    } finally {
      await browser.close();
    }
  }, 120_000);
});
