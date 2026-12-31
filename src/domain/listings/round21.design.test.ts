/**
 * Round 21: homepage / tile / report visual redesign contracts.
 */
import { accessSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult, CheckId } from '@/domain/trust/types';
import {
  SECURITY_WEIGHTS,
  TRUST_WEIGHTS,
} from '@/domain/trust/types';
import {
  renderDirectory,
  renderHome,
  renderSafetyFragment,
  renderSafetyPage,
  renderUseTag,
} from '@/ssr/pages';
import { AISKIMO_UI_JS } from '@/ssr/clientUi';
import { toolTypeForListing, TOOL_TYPES } from './toolTypes';
import type { Listing } from './types';

function check(
  id: CheckId,
  pillar: 'security' | 'trust',
  status: CheckResult['status'],
  maxPoints: number,
  summary: string,
): CheckResult {
  const p = pointsForStatus(status === 'skip' || status === 'unknown' ? 'unknown' : status, maxPoints);
  return {
    id,
    pillar,
    status,
    summary,
    evidence: status === 'unknown' ? { incomplete: true } : { ok: true },
    points: p.points,
    maxPoints,
    scoringNote: p.scoringNote,
  };
}

function listingFromFull(slug: string, name: string, categories: string[]): Listing {
  const securityChecks = (Object.keys(SECURITY_WEIGHTS) as Array<keyof typeof SECURITY_WEIGHTS>).map(
    (id) => check(id, 'security', 'pass', SECURITY_WEIGHTS[id], `${id} ok`),
  );
  const trustChecks = (Object.keys(TRUST_WEIGHTS) as Array<keyof typeof TRUST_WEIGHTS>).map((id) =>
    check(id, 'trust', id === 'training_sharing' ? 'warn' : 'pass', TRUST_WEIGHTS[id], `${id} note`),
  );
  const trust = buildDualReport([...securityChecks, ...trustChecks], '2026-06-01T00:00:00.000Z');
  return {
    id: slug,
    slug,
    name,
    description: `${name} is an AI tool with a public evidence trail for security and trust.`,
    url: `https://${slug}.example`,
    kind: categories.includes('mcp') ? 'mcp_server' : categories.includes('agent') ? 'agent' : 'tool',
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
  listingFromFull('alpha', 'AlphaCoder', ['coding']),
  listingFromFull('beta', 'BetaAgent', ['agent']),
  listingFromFull('gamma', 'GammaMCP', ['mcp']),
  listingFromFull('delta', 'DeltaModel', ['llm']),
  listingFromFull('epsilon', 'EpsilonSec', ['security']),
  listingFromFull('zeta', 'ZetaVoice', ['voice']),
  listingFromFull('eta', 'EtaSearch', ['search']),
  listingFromFull('theta', 'ThetaProd', ['productivity']),
];

describe('Round 21 design tokens and tool types', () => {
  it('maps categories onto the 8 tool types without cyan/mint', () => {
    expect(TOOL_TYPES).toHaveLength(8);
    expect(toolTypeForListing(listings[0]!)).toBe('coding');
    expect(toolTypeForListing(listings[1]!)).toBe('agents');
    expect(toolTypeForListing(listings[2]!)).toBe('mcp');
    expect(toolTypeForListing(listings[3]!)).toBe('models');
    expect(toolTypeForListing(listings[4]!)).toBe('security');
    expect(toolTypeForListing(listings[5]!)).toBe('media');
    expect(toolTypeForListing(listings[6]!)).toBe('search');
    expect(toolTypeForListing(listings[7]!)).toBe('productivity');
  });

  it('ships Instrument Sans + JetBrains Mono and Round 21 palette on home', () => {
    const html = renderHome('https://aiskimo.com', listings, { totalPublished: 1167 });
    expect(html).toContain('Instrument+Sans');
    expect(html).toContain('JetBrains+Mono');
    expect(html).toContain('display=swap');
    expect(html).toContain('#F4F7FA');
    expect(html).toContain('#2F6BE8');
    expect(html).toContain('#0E1B3D');
    expect(html).not.toMatch(/#[0-9a-fA-F]*[Cc][Yy]|mint/i);
  });
});

describe('Round 21 homepage structure', () => {
  const html = renderHome('https://aiskimo.com', listings, { totalPublished: 1167 });

  it('renders hero, featured, more, review, and footer without a marquee', () => {
    expect(html).toContain('TRUST INDEX · AI×CYBER');
    expect(html).toContain('Security and Trust scores');
    expect(html).toContain('Featured tools');
    expect(html).toContain('1,167 published listings, ranked by Trust Score');
    expect(html).toContain('More from the directory');
    expect(html).toContain('Request a deeper security review');
    expect(html).toContain('Tool URL');
    expect(html).toContain('Connect an agent');
    expect(html).toContain('Submit a listing');
    expect(html).toContain('data-typeahead');
    expect(html).toContain('type-filters');
    expect(html).toContain('dir-pill');
    expect(html).toContain('report-modal');
    expect(html).toContain('/aiskimo-ui.js');
    expect(html).not.toContain('marquee');
    expect(html).not.toContain('—');
  });

  it('keeps crawlable safety links on every tile and pill', () => {
    for (const l of listings) {
      expect(html).toContain(`href="https://aiskimo.com/tools/${l.slug}/safety"`);
      expect(html).toContain(`data-report-modal`);
      expect(html).toContain(`data-slug="${l.slug}"`);
    }
  });

  it('embeds evidence map on the #1 large tile', () => {
    expect(html).toContain('class="emap"');
    expect(html).toContain('13 checks. Block size is weight.');
    expect(html).toContain('trust-block');
    expect(html).toContain('View safety report →');
  });
});

describe('Round 21 safety fragment and page', () => {
  it('renders fragment with scores, map, findings, and foot', () => {
    const frag = renderSafetyFragment(listings[0]!, { rank: 1 });
    expect(frag).toContain('safety-report');
    expect(frag).toContain('TRUST');
    expect(frag).toContain('Security Score');
    expect(frag).toContain('Trust Score');
    expect(frag).toContain('Evidence');
    expect(frag).toContain('Security checks');
    expect(frag).toContain('Trust checks');
    expect(frag).toContain('Last checked');
    expect(frag).toContain('View safety report');
    expect(frag).not.toContain('<!doctype');
  });

  it('restyles the full safety page around the same report shell', () => {
    const page = renderSafetyPage('https://aiskimo.com', listings[0]!, listings);
    expect(page).toContain('safety-report');
    expect(page).toContain('class="emap"');
    expect(page).toContain('What we did not check');
  });
});

describe('Round 21 list mosaics', () => {
  it('uses medium/small tiles on directory and use pages (no large)', () => {
    const dir = renderDirectory('https://aiskimo.com', listings, { page: 1, total: listings.length });
    expect(dir).toContain('mosaic-tile');
    expect(dir).not.toMatch(/mosaic-tile size-large/);
    expect(dir).toMatch(/size-(wide|small)/);
    expect(dir).toContain('data-report-modal');
    const use = renderUseTag('https://aiskimo.com', 'programming', listings, {
      page: 1,
      total: listings.length,
    });
    expect(use).not.toMatch(/mosaic-tile size-large/);
  });
});

describe('Round 21 client UI script', () => {
  it('includes typeahead, type filter, and modal focus trap', () => {
    expect(AISKIMO_UI_JS).toContain('/api/trust/suggest.json');
    expect(AISKIMO_UI_JS).toContain('fragment=1');
    expect(AISKIMO_UI_JS).toContain('report-modal');
    expect(AISKIMO_UI_JS).toContain('Escape');
    expect(AISKIMO_UI_JS).toContain('Tab');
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

describe.runIf(chromeExecutablePath() != null)('Round 21 modal Playwright', () => {
  it('opens the report modal from a tile without leaving the page', async () => {
    const html = renderHome('https://aiskimo.com', listings, { totalPublished: listings.length });
    const frag = renderSafetyFragment(listings[0]!, { rank: 1 });
    expect(frag).toContain('class="safety-report"');
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({
      executablePath: chromeExecutablePath()!,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await context.newPage();
      await page.addInitScript(
        `(() => {
          const fragment = ${JSON.stringify(frag)};
          globalThis.__aiskimoFrag = fragment;
          const origFetch = globalThis.fetch.bind(globalThis);
          globalThis.fetch = (input, init) => {
            const url = String(input);
            if (url.indexOf('fragment=1') !== -1) {
              return Promise.resolve(
                new Response(globalThis.__aiskimoFrag || '', {
                  status: 200,
                  headers: { 'content-type': 'text/html' },
                }),
              );
            }
            if (url.indexOf('/api/trust/suggest.json') !== -1) {
              return Promise.resolve(
                new Response(JSON.stringify({ items: [] }), {
                  status: 200,
                  headers: { 'content-type': 'application/json' },
                }),
              );
            }
            return origFetch(input, init);
          };
        })()`,
      );
      await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (url.includes('/aiskimo-ui.js')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: AISKIMO_UI_JS,
          });
        }
        if (url === 'https://aiskimo.com/' || url === 'https://aiskimo.com') {
          return route.fulfill({ status: 200, contentType: 'text/html', body: html });
        }
        return route.fulfill({ status: 204, body: '' });
      });
      await page.goto('https://aiskimo.com/', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(300);
      await page.locator('a[data-report-modal]').first().click({ noWaitAfter: true });
      await page.waitForTimeout(500);
      const visible = (await page.evaluate(`(() => {
        const modal = document.getElementById('report-modal');
        const body = document.getElementById('report-modal-body');
        return {
          open: Boolean(modal && !modal.hidden),
          hasReport: Boolean(body && body.querySelector('.safety-report')),
          title: body && body.querySelector('#report-modal-title')
            ? body.querySelector('#report-modal-title').textContent
            : null,
          snippet: body && body.innerHTML ? body.innerHTML.slice(0, 220) : '',
        };
      })()`)) as {
        open: boolean;
        hasReport: boolean;
        title: string | null;
        snippet: string;
      };
      expect(visible.open, JSON.stringify(visible)).toBe(true);
      expect(visible.snippet).toContain('safety-report');
      expect(visible.hasReport).toBe(true);
      expect(String(visible.title)).toContain('AlphaCoder');
      await page.keyboard.press('Escape');
      await page.waitForFunction(`() => {
        const modal = document.getElementById('report-modal');
        return Boolean(modal && modal.hidden);
      }`);
      await context.close();
    } finally {
      await browser.close();
    }
  }, 60_000);
});
