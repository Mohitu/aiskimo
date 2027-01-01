import { accessSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { Listing } from '@/domain/listings/types';
import {
  renderAlternatives,
  renderCategoryPermissionsPage,
  renderHome,
  renderPermissionTagPage,
  renderSearch,
  renderUseTag,
} from '@/ssr/pages';

function listing(slug: string, name: string, categories: string[]): Listing {
  const trust = emptyReport('2026-12-31T12:00:00.000Z');
  trust.label = 'strong';
  trust.labelText = 'Strong';
  trust.coverage = 80;
  trust.security.score = 90;
  trust.trust.score = 88;
  trust.checks = [
    {
      id: 'permissions',
      pillar: 'security',
      status: 'pass',
      summary: 'Shell and filesystem access are documented.',
      evidence: { risky: ['shell'], toolNames: ['run_shell'] },
      points: 20,
      maxPoints: 20,
      scoringNote: '',
    },
  ];
  return {
    id: slug,
    slug,
    name,
    description: `${name} fixture for pages.js console coverage.`,
    url: `https://example.com/${slug}`,
    kind: categories.includes('mcp') ? 'mcp_server' : 'tool',
    categories,
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    host: 'example.com',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
    trust,
  };
}

const CHROME_CANDIDATES = [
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

describe.runIf(chromeExecutablePath() != null)('aiskimo-pages.js console quiet', () => {
  it('loads with zero page errors across homepage, use, alternatives, permissions, and search', async () => {
    const e2b = listing('e2b', 'e2b', ['agent', 'coding']);
    const mcp = listing('tallow-mcp', 'Tallow MCP', ['mcp']);
    const pool = [e2b, mcp, listing('botpress', 'Botpress', ['agent'])];
    const pagesJs = readFileSync(resolve(process.cwd(), 'public/aiskimo-pages.js'), 'utf8');
    const uiJs = readFileSync(resolve(process.cwd(), 'public/aiskimo-ui.js'), 'utf8');
    const routes: Array<{ path: string; html: string }> = [
      { path: '/', html: renderHome('https://aiskimo.com', pool, { totalPublished: pool.length }) },
      {
        path: '/use/programming',
        html: renderUseTag('https://aiskimo.com', 'programming', pool, {
          page: 1,
          total: pool.length,
        }),
      },
      {
        path: '/alternatives/e2b',
        html: renderAlternatives('https://aiskimo.com', e2b, pool),
      },
      {
        path: '/category/mcp/permissions',
        html: renderCategoryPermissionsPage('https://aiskimo.com', 'mcp', pool),
      },
      {
        path: '/permissions/shell',
        html: renderPermissionTagPage('https://aiskimo.com', 'shell', pool),
      },
      {
        path: '/search?q=memory',
        html: renderSearch('https://aiskimo.com', pool, { query: 'memory' }),
      },
    ];

    const { chromium } = await import('playwright');
    const browser = await chromium.launch({
      executablePath: chromeExecutablePath()!,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      for (const route of routes) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        const errors: string[] = [];
        page.on('pageerror', (err) => errors.push(String(err)));
        page.on('console', (msg) => {
          if (msg.type() === 'error') errors.push(msg.text());
        });
        await page.route('**/*', async (r) => {
          const reqUrl = new URL(r.request().url());
          const pathOnly = reqUrl.pathname + reqUrl.search;
          if (reqUrl.pathname === '/aiskimo-pages.js') {
            return r.fulfill({
              status: 200,
              contentType: 'application/javascript',
              body: pagesJs,
            });
          }
          if (reqUrl.pathname === '/aiskimo-ui.js' || reqUrl.pathname === '/aiskimo-nav.js') {
            return r.fulfill({
              status: 200,
              contentType: 'application/javascript',
              body: reqUrl.pathname === '/aiskimo-nav.js'
                ? readFileSync(resolve(process.cwd(), 'public/aiskimo-nav.js'), 'utf8')
                : uiJs,
            });
          }
          if (reqUrl.pathname === '/api/trust/visits') {
            return r.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                total: 0,
                days: [],
                hours: [],
                bots: { 7: [], 30: [] },
                checks: {
                  7: { pass: 0, caution: 0, block: 0, unknown: 0 },
                  30: { pass: 0, caution: 0, block: 0, unknown: 0 },
                },
              }),
            });
          }
          if (
            reqUrl.pathname.startsWith('/fonts/') ||
            reqUrl.pathname.endsWith('.png') ||
            reqUrl.pathname.endsWith('.woff2')
          ) {
            return r.fulfill({ status: 204, body: '' });
          }
          if (pathOnly === route.path) {
            return r.fulfill({ status: 200, contentType: 'text/html', body: route.html });
          }
          return r.fulfill({ status: 204, body: '' });
        });
        await page.goto(`https://aiskimo.com${route.path}`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(250);
        expect(errors, `console errors on ${route.path}`).toEqual([]);
        await page.close();
      }
    } finally {
      await browser.close();
    }
  });
});
