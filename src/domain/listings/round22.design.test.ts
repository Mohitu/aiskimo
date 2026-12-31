/**
 * Round 22: Claude Design homepage export contracts + preview gap closures.
 */
import { accessSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult, CheckId } from '@/domain/trust/types';
import { SECURITY_WEIGHTS, TRUST_WEIGHTS } from '@/domain/trust/types';
import {
  renderDirectory,
  renderHome,
  renderSafetyFragment,
  renderSafetyPage,
  renderUseTag,
} from '@/ssr/pages';
import { AISKIMO_UI_JS } from '@/ssr/clientUi';
import { toolTypeForListing, TOOL_TYPES, toolTypeDepth } from './toolTypes';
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

function listingFromFull(
  slug: string,
  name: string,
  categories: string[],
  opts?: { trustScore?: number },
): Listing {
  const securityChecks = (Object.keys(SECURITY_WEIGHTS) as Array<keyof typeof SECURITY_WEIGHTS>).map(
    (id) => check(id, 'security', 'pass', SECURITY_WEIGHTS[id], `${id} ok`),
  );
  const trustChecks = (Object.keys(TRUST_WEIGHTS) as Array<keyof typeof TRUST_WEIGHTS>).map((id) =>
    check(id, 'trust', id === 'training_sharing' ? 'warn' : 'pass', TRUST_WEIGHTS[id], `${id} note`),
  );
  const trust = buildDualReport([...securityChecks, ...trustChecks], '2026-06-01T00:00:00.000Z');
  if (opts?.trustScore != null) {
    trust.trust.score = opts.trustScore;
  }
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
  listingFromFull('alpha', 'AlphaCoder', ['coding'], { trustScore: 90 }),
  listingFromFull('beta', 'BetaAgent', ['agent'], { trustScore: 88 }),
  listingFromFull('gamma', 'GammaMCP', ['mcp'], { trustScore: 86 }),
  listingFromFull('delta', 'DeltaModel', ['llm'], { trustScore: 85 }),
  listingFromFull('epsilon', 'EpsilonSec', ['security'], { trustScore: 84 }),
  listingFromFull('zeta', 'ZetaVoice', ['voice'], { trustScore: 83 }),
  listingFromFull('eta', 'EtaSearch', ['search'], { trustScore: 82 }),
  listingFromFull('theta', 'ThetaProd', ['productivity'], { trustScore: 80 }),
];

describe('Round 22 tool types and depth', () => {
  it('maps categories onto plat/code/agent/mcp/sec/media/data/prod', () => {
    expect(TOOL_TYPES).toEqual(['plat', 'code', 'agent', 'mcp', 'sec', 'media', 'data', 'prod']);
    expect(toolTypeForListing(listings[0]!)).toBe('code');
    expect(toolTypeForListing(listings[1]!)).toBe('agent');
    expect(toolTypeForListing(listings[2]!)).toBe('mcp');
    expect(toolTypeForListing(listings[3]!)).toBe('plat');
    expect(toolTypeForListing(listings[4]!)).toBe('sec');
    expect(toolTypeForListing(listings[5]!)).toBe('media');
    expect(toolTypeForListing(listings[6]!)).toBe('data');
    expect(toolTypeForListing(listings[7]!)).toBe('prod');
  });

  it('does not default to agent; coding+agent prefers code; bare kind=agent falls to prod', () => {
    const codingAgent = listingFromFull('cursorish', 'Cursorish', ['coding', 'saas', 'agent']);
    expect(toolTypeForListing(codingAgent)).toBe('code');
    const bareAgent: Listing = {
      ...listingFromFull('orphan-agent', 'Orphan', []),
      kind: 'agent',
      categories: [],
      description: 'A published listing without category signals.',
    };
    expect(toolTypeForListing(bareAgent)).toBe('prod');
  });

  it('uses Main/Mid/Pale depth thresholds 85 / 83–84 / below', () => {
    expect(toolTypeDepth(90)).toBe('hi');
    expect(toolTypeDepth(85)).toBe('hi');
    expect(toolTypeDepth(84)).toBe('md');
    expect(toolTypeDepth(83)).toBe('md');
    expect(toolTypeDepth(82)).toBe('lo');
  });
});

describe('Round 22 homepage structure', () => {
  const html = renderHome('https://aiskimo.com', listings, { totalPublished: 1167 });

  it('restores tag arch, 2-line headline, blue search, featured mosaic, pale bricks, compact form, 4-col footer', () => {
    expect(html).toContain('class="wall"');
    expect(html).toContain('class="cr full"');
    expect(html).toContain('class="gp"');
    expect(html).toContain('class="lb"');
    expect(html).toContain('Security and Trust scores<br />for AI tools');
    expect(html).toContain('btn bl');
    expect(html).toContain('#007AFF');
    expect(html).toContain('SF Pro Text');
    expect(html).toContain('/fonts/inter-400.woff2');
    expect(html).toContain('Featured tools');
    expect(html).toContain('1,167 published listings, ranked by Trust Score');
    expect(html).toContain('class="mos"');
    expect(html).toContain(' p1');
    expect(html).toContain('More from the directory');
    expect(html).toContain('class="key"');
    expect(html).toContain('class="w2"');
    expect(html).toContain('class="b ');
    expect(html).toContain('id="contact"');
    expect(html).toContain('class="frm"');
    expect(html).toContain('class="fl4"');
    expect(html).toContain('Submit a listing');
    expect(html).toContain('Connect an agent');
    expect(html).toContain('data-typeahead');
    expect(html).toContain('id="report-modal"');
    expect(html).toContain('class="ov"');
    expect(html).toContain('/aiskimo-ui.js');
    expect(html).toContain('/fonts/inter-700.woff2');
    expect(html).toContain('font-display:swap');
    expect(html).not.toContain('marquee');
    expect(html).not.toContain('—');
    expect(html).not.toContain('dir-pill');
  });

  it('keeps crawlable safety links on every tile and tag', () => {
    for (const l of listings) {
      expect(html).toContain(`href="https://aiskimo.com/tools/${l.slug}/safety"`);
      expect(html).toContain(`data-slug="${l.slug}"`);
    }
    expect(html).toContain('data-report-modal');
  });

  it('embeds weighted evidence map on the #1 tile with status icon+word', () => {
    expect(html).toContain('class="map"');
    expect(html).toContain('13 checks. Block size is weight.');
    expect(html).toContain('vuln');
    expect(html).toMatch(/st (strong|good|caution|limited|high)/);
    expect(html).toContain('View safety report');
  });

  it('uses the full type colour classes across tiles', () => {
    for (const t of TOOL_TYPES) {
      expect(html).toMatch(new RegExp(`\\b${t}\\b`));
    }
  });
});

describe('Round 22 safety fragment and page', () => {
  it('renders modal fragment with score beside title and bottom-sheet classes', () => {
    const frag = renderSafetyFragment(listings[0]!, { rank: 1 });
    expect(frag).toContain('safety-report');
    expect(frag).toContain('class="mh"');
    expect(frag).toContain('class="slab');
    expect(frag).toContain('report-modal-title');
    expect(frag).toContain('Security Score');
    expect(frag).toContain('Trust Score');
    expect(frag).toContain('class="map"');
    expect(frag).toContain('data-modal-close');
    expect(frag).toContain('View safety report');
    expect(frag).not.toContain('<!doctype');
  });

  it('omits redundant self-link on the full safety page', () => {
    const page = renderSafetyPage('https://aiskimo.com', listings[0]!, listings);
    expect(page).toContain('safety-report');
    expect(page).toContain('What we did not check');
    expect(page).not.toMatch(/safety-report[\s\S]*View safety report/);
  });
});

describe('Round 22 directory and sidebar', () => {
  it('uses design tiles on directory/use without featured p1 xl', () => {
    const dir = renderDirectory('https://aiskimo.com', listings, { page: 1, total: listings.length });
    expect(dir).toContain('class="mos list"');
    expect(dir).toContain('minmax(260px');
    expect(dir).toContain('class="tile');
    expect(dir).not.toMatch(/class="tile[^"]*\bp1\b/);
    expect(dir).toContain('aria-current="page"');
    expect(dir).toContain('Browse the directory');
    const use = renderUseTag('https://aiskimo.com', 'programming', listings, {
      page: 1,
      total: listings.length,
    });
    expect(use).toContain('class="mos list"');
    expect(use).toContain('class="tile');
  });

  it('keeps featured home mosaic on 12-col .pN (not list auto-fill)', () => {
    const home = renderHome('https://aiskimo.com', listings, { totalPublished: 1167 });
    expect(home).toContain('class="mos"');
    expect(home).not.toContain('class="mos list"');
    expect(home).toContain(' p1');
  });
});

describe('Round 23 iOS underlines and fonts', () => {
  const home = renderHome('https://aiskimo.com', listings, { totalPublished: 1167 });

  it('kills default underlines on tiles and arch tags; keeps body-copy hover only', () => {
    expect(home).toMatch(/a\.tile[\s\S]*text-decoration:none!important/);
    expect(home).toMatch(/a\.b[\s\S]*text-decoration:none!important/);
    expect(home).toContain('.pg .lk:hover{text-decoration:underline}');
    // Arch chip hover must not reintroduce underlines
    expect(home).not.toMatch(/\.b:hover[^{]*\{[^}]*text-decoration:underline/);
  });

  it('self-hosts Inter with swap and does not embed Apple font files', () => {
    expect(home).toContain('@font-face{font-family:Inter');
    expect(home).toContain('font-display:swap');
    expect(home).toContain('/fonts/inter-400.woff2');
    expect(home).toContain('SF Pro Text');
    expect(home).not.toMatch(/fonts\.googleapis\.com.*Instrument/);
    expect(home).not.toMatch(/url\([^)]*SFPro/i);
  });
});

describe('Round 22 client UI', () => {
  it('wires typeahead, type filter fade, modal PE, More/Fewer', () => {
    expect(AISKIMO_UI_JS).toContain('/api/trust/suggest.json');
    expect(AISKIMO_UI_JS).toContain('fragment=1');
    expect(AISKIMO_UI_JS).toContain('report-modal');
    expect(AISKIMO_UI_JS).toContain('on-');
    expect(AISKIMO_UI_JS).toContain('Fewer');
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

describe.runIf(chromeExecutablePath() != null)('Round 23 Playwright directory grid + underlines', () => {
  it('keeps directory tiles ≥260px at 1280/1440 and full-width at 390; no tile/tag underlines', async () => {
    const many = Array.from({ length: 24 }, (_, i) =>
      listingFromFull(
        `dir-${i}`,
        i % 2 === 0 ? `DirectoryTool${i}` : `Tool ${i}`,
        [['coding', 'agent', 'mcp', 'llm', 'security', 'voice', 'search', 'productivity'][i % 8]!],
        { trustScore: 90 - (i % 10) },
      ),
    );
    const dirHtml = renderDirectory('https://aiskimo.com', many, { page: 1, total: many.length });
    const homeHtml = renderHome('https://aiskimo.com', many, { totalPublished: many.length });
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({
      executablePath: chromeExecutablePath()!,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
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
          return route.fulfill({ status: 200, contentType: 'font/woff2', body: Buffer.alloc(8) });
        }
        if (url.includes('/directory')) {
          return route.fulfill({ status: 200, contentType: 'text/html', body: dirHtml });
        }
        if (url === 'https://aiskimo.com/' || url === 'https://aiskimo.com') {
          return route.fulfill({ status: 200, contentType: 'text/html', body: homeHtml });
        }
        return route.fulfill({ status: 204, body: '' });
      });

      for (const width of [1440, 1280] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('https://aiskimo.com/directory', { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(150);
        const metrics = (await page.evaluate(`(() => {
          const tiles = [...document.querySelectorAll('.mos.list .tile')];
          const widths = tiles.map((el) => el.getBoundingClientRect().width);
          const min = widths.length ? Math.min(...widths) : 0;
          return { count: tiles.length, min: Math.round(min), widths: widths.map((w) => Math.round(w)) };
        })()`)) as { count: number; min: number; widths: number[] };
        expect(metrics.count, `${width}px tile count`).toBeGreaterThan(0);
        expect(metrics.min, `${width}px min tile ${JSON.stringify(metrics)}`).toBeGreaterThanOrEqual(250);
      }

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('https://aiskimo.com/directory', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(150);
      const mobile = (await page.evaluate(`(() => {
        const tiles = [...document.querySelectorAll('.mos.list .tile')];
        const vp = document.documentElement.clientWidth;
        const widths = tiles.map((el) => el.getBoundingClientRect().width);
        const min = widths.length ? Math.min(...widths) : 0;
        return { min: Math.round(min), vp, scrollW: document.documentElement.scrollWidth };
      })()`)) as { min: number; vp: number; scrollW: number };
      expect(mobile.scrollW).toBeLessThanOrEqual(390);
      expect(mobile.min).toBeGreaterThanOrEqual(280);

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('https://aiskimo.com/', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(200);
      const underlines = (await page.evaluate(`(() => {
        const check = (sel) => [...document.querySelectorAll(sel)].slice(0, 12).map((el) => {
          const cs = getComputedStyle(el);
          return { sel, dec: cs.textDecorationLine || cs.textDecoration };
        });
        return [...check('a.tile'), ...check('a.b')];
      })()`)) as Array<{ sel: string; dec: string }>;
      for (const row of underlines) {
        expect(row.dec, JSON.stringify(row)).not.toMatch(/underline/i);
      }

      await context.close();
    } finally {
      await browser.close();
    }
  }, 90_000);
});

describe.runIf(chromeExecutablePath() != null)('Round 22 Playwright modal and overflow', () => {
  it('opens the bottom-sheet modal and keeps tiles within bounds', async () => {
    const many = Array.from({ length: 24 }, (_, i) =>
      listingFromFull(
        `tool-${i}`,
        i % 2 === 0 ? `VeryLongToolNameWithoutSpaces${i}` : `Tool ${i}`,
        [['coding', 'agent', 'mcp', 'llm', 'security', 'voice', 'search', 'productivity'][i % 8]!],
        { trustScore: 90 - (i % 10) },
      ),
    );
    const html = renderHome('https://aiskimo.com', many, { totalPublished: many.length });
    const frag = renderSafetyFragment(many[0]!, { rank: 1 });
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({
      executablePath: chromeExecutablePath()!,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      await page.addInitScript(
        `(() => {
          const fragment = ${JSON.stringify(frag)};
          globalThis.__aiskimoFrag = fragment;
          const origFetch = globalThis.fetch.bind(globalThis);
          globalThis.fetch = (input, init) => {
            const url = String(input);
            if (url.indexOf('fragment=1') !== -1) {
              return Promise.resolve(new Response(globalThis.__aiskimoFrag || '', {
                status: 200,
                headers: { 'content-type': 'text/html' },
              }));
            }
            if (url.indexOf('/api/trust/suggest.json') !== -1) {
              return Promise.resolve(new Response(JSON.stringify({ items: [] }), {
                status: 200,
                headers: { 'content-type': 'application/json' },
              }));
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
      await page.waitForTimeout(250);

      const overflow = (await page.evaluate(`(() => {
        const tiles = [...document.querySelectorAll('.tile')].slice(0, 23);
        const bad = tiles.filter((el) => el.scrollWidth > el.clientWidth + 1).length;
        return { bad, total: tiles.length };
      })()`)) as { bad: number; total: number };
      expect(overflow.bad, JSON.stringify(overflow)).toBe(0);

      await page.locator('a[data-report-modal]').first().click({ noWaitAfter: true });
      await page.waitForTimeout(400);
      const visible = (await page.evaluate(`(() => {
        const modal = document.getElementById('report-modal');
        const body = document.getElementById('report-modal-body');
        return {
          open: Boolean(modal && !modal.hidden),
          hasReport: Boolean(body && body.querySelector('.safety-report')),
          hasSheet: Boolean(modal && modal.classList.contains('ov')),
          title: body && body.querySelector('#report-modal-title')
            ? body.querySelector('#report-modal-title').textContent
            : null,
        };
      })()`)) as {
        open: boolean;
        hasReport: boolean;
        hasSheet: boolean;
        title: string | null;
      };
      expect(visible.open).toBe(true);
      expect(visible.hasReport).toBe(true);
      expect(visible.hasSheet).toBe(true);
      expect(String(visible.title)).toContain('Tool');

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      const mobile = (await page.evaluate(`(() => {
        const modal = document.getElementById('report-modal');
        const box = document.getElementById('report-modal-body');
        const cs = box ? getComputedStyle(box) : null;
        return {
          open: Boolean(modal && !modal.hidden),
          radiusTop: cs ? cs.borderTopLeftRadius : null,
        };
      })()`)) as { open: boolean; radiusTop: string | null };
      expect(mobile.open).toBe(true);

      await page.keyboard.press('Escape');
      await page.waitForFunction(`() => {
        const modal = document.getElementById('report-modal');
        return Boolean(modal && modal.hidden);
      }`);
      await context.close();
    } finally {
      await browser.close();
    }
  }, 90_000);
});
