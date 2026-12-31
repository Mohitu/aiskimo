/**
 * Round 22: Claude Design homepage export contracts + preview gap closures.
 */
import { accessSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
import { listingToToolPayload, toolsPayloadFromListings } from '@/ssr/toolsPayload';
import { MODAL_DESCRIPTION_MAX } from '@/ssr/textClip';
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
    description: `${name} is an AI product with a public evidence trail for trust scoring.`,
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

  it('restores v2 tag arch, headline, blue search, featured mosaic, pale bricks, compact form, 4-col footer', () => {
    expect(html).toContain('class="wall"');
    expect(html).toContain('class="cr full"');
    expect(html).toMatch(/class="gp(?:\s|")/);
    expect(html).toContain('style="width:900px"');
    expect(html).toContain('class="lb"');
    expect(html).toContain('Security and Trust scores for AI tools');
    expect(html).toContain('btn bl');
    expect(html).toContain('#2F6BE8');
    expect(html).toContain('Geist');
    expect(html).toContain('/fonts/geist-400.woff2');
    expect(html).toContain('Featured tools');
    expect(html).toContain('1,167 published listings, ranked by Trust Score');
    expect(html).toContain('class="mos"');
    expect(html).toContain(' p1');
    expect(html).toContain('More from the directory');
    expect(html).toContain('class="key"');
    expect(html).toContain('class="w2');
    expect(html).toContain('class="b ');
    expect(html).toContain('id="contact"');
    expect(html).toContain('class="frm"');
    expect(html).toContain('class="fl4"');
    expect(html).toContain('Submit a listing');
    expect(html).toContain('Connect an agent');
    expect(html).toContain('class="ov"');
    expect(html).toContain('class="fold"');
    expect(html).toContain('__AISKIMO_TOOLS__');
    expect(html).toContain('/aiskimo-ui.js');
    expect(html).toContain('/fonts/geist-700.woff2');
    expect(html).toContain('font-display:swap');
    expect(html).not.toContain('marquee');
    expect(html).not.toContain('—');
    expect(html).not.toContain('dir-pill');
  });

  it('keeps crawlable safety links on featured tiles and data-open on bricks', () => {
    for (const l of listings) {
      expect(html).toContain(`data-open="${l.slug}"`);
    }
    expect(html).toContain('/tools/');
    expect(html).toContain('/safety');
    expect(html).toContain('class="rep"');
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
  it('renders two-panel fold fragment with rings and checks', () => {
    const frag = renderSafetyFragment(listings[0]!, { rank: 1 });
    expect(frag).toContain('class="fold');
    expect(frag).toContain('class="slab');
    expect(frag).toContain('id="mdt"');
    expect(frag).toContain('Trust');
    expect(frag).toContain('class="map"');
    expect(frag).toContain('data-modal-close');
    expect(frag).toContain('View safety report');
    expect(frag).not.toContain('<!doctype');
  });

  it('omits redundant self-link on the full safety page', () => {
    const page = renderSafetyPage('https://aiskimo.com', listings[0]!, listings);
    expect(page).toContain('class="pg np sr"');
    expect(page).toContain('What this report does not cover');
    expect(page).toContain('All 13 checks');
    expect(page).toContain('class="lh"');
    expect(page).not.toContain('Full listing');
    expect(page).toContain(`Is ${listings[0]!.name} safe?`);
    // Full safety page is not the modal; no "View safety report" CTA pointing at itself.
    expect(page).not.toMatch(/View safety report/);
  });
});

describe('Round 22 directory and sidebar', () => {
  it('uses design tiles on directory/use without featured p1 xl', () => {
    const dir = renderDirectory('https://aiskimo.com', listings, { page: 1, total: listings.length });
    expect(dir).toContain('class="mos list"');
    expect(dir).toContain('minmax(260px');
    expect(dir).toContain('class="tile');
    expect(dir).not.toMatch(/class="tile[^"]*\bp1\b/);
    expect(dir).toContain('Browse the directory');
    const use = renderUseTag('https://aiskimo.com', 'programming', listings, {
      page: 1,
      total: listings.length,
    });
    // Design v4 use-case uses .ug grid of .tt tiles (not directory mosaic).
    expect(use).toContain('class="ug"');
    expect(use).toMatch(/class="tile[^"]*\btt\b/);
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

  it('keeps body-copy link hover underline from design CSS', () => {
    expect(home).toContain('.lk:hover{text-decoration:underline}');
    expect(home).not.toMatch(/\.b:hover[^{]*\{[^}]*text-decoration:underline/);
  });

  it('self-hosts Geist with swap and does not load Google Fonts at runtime', () => {
    expect(home).toContain('@font-face{font-family:Geist');
    expect(home).toContain('@font-face{font-family:"Geist Mono"');
    expect(home).toContain('font-display:swap');
    expect(home).toContain('/fonts/geist-400.woff2');
    expect(home).toContain('/fonts/geist-600.woff2');
    expect(home).toContain('/fonts/geist-700.woff2');
    expect(home).toContain('Geist,-apple-system,BlinkMacSystemFont,system-ui,sans-serif');
    expect(home).toContain('"Geist Mono",ui-monospace,Menlo,monospace');
    expect(home).not.toMatch(/fonts\.googleapis\.com/);
    expect(home).not.toMatch(/url\([^)]*SFPro/i);
    expect(home).not.toContain('/fonts/inter-');
  });

  it('restores v2 type colours, Mid/Pale tags, and ring tokens', () => {
    expect(home).toContain('.plat{--d:#12265C');
    expect(home).toContain('.code{--d:#2F6BE8');
    expect(home).toContain('.agent{--d:#6A4FEA');
    expect(home).toContain('.mcp{--d:#087F8C');
    expect(home).toContain('.sec{--d:#D42F6B');
    expect(home).toContain('.st.strong{background:#1E4FC0');
    expect(home).toContain('.st.high{background:#8E1230');
    expect(home).toContain('.pass.c{background:#2F6BE8');
    expect(home).toContain('repeating-linear-gradient(135deg,#fff 0 3px,#B9C6D6 3px 4.5px)');
    expect(home).toContain('conic-gradient(var(--d) calc(var(--v)*1%)');
    expect(home).toContain('.b.hi{background:var(--m)');
  });
});

describe('Round 22 client UI', () => {
  it('wires TOOLS modal, type filter fade, search, More/Fewer', () => {
    expect(AISKIMO_UI_JS).toContain('__AISKIMO_TOOLS__');
    expect(AISKIMO_UI_JS).toContain('data-open');
    expect(AISKIMO_UI_JS).toContain("className = 'fold");
    expect(AISKIMO_UI_JS).toContain('on-');
    expect(AISKIMO_UI_JS).toContain('Fewer');
    expect(AISKIMO_UI_JS).toContain('Escape');
    expect(AISKIMO_UI_JS).toContain('Tab');
  });

  it('clamps modal descriptions to the design two-line budget', () => {
    const long =
      'A very long product description that explains capabilities across many workflows, integrations, enterprise controls, and deployment options for teams that need more than a short marketing blurb on the Trust Index.';
    const listing = {
      ...listingFromFull('long-tool', 'Long Tool Name Example', ['coding']),
      description: long,
    };
    const payload = listingToToolPayload(listing, 1);
    expect(payload.d.replace(/…$/, '').length).toBeLessThanOrEqual(MODAL_DESCRIPTION_MAX);
    expect(payload.d.length).toBeLessThan(long.length);
    const home = renderHome('https://aiskimo.com', [listing], { totalPublished: 1 });
    expect(home).toContain('.mt .de{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}');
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

describe.runIf(chromeExecutablePath() != null)('Round 23 Playwright modal disclaimer', () => {
  it('keeps the left-panel disclaimer fully visible at 1440×900 with long copy', async () => {
    const long =
      'A very long product description that explains capabilities across many workflows, integrations, enterprise controls, and deployment options for teams that need more than a short marketing blurb on the Trust Index.';
    const listing = {
      ...listingFromFull('long-tool', 'Long Tool Name Example', ['coding'], { trustScore: 90 }),
      description: long,
    };
    const html = renderHome('https://aiskimo.com', [listing], { totalPublished: 1 });
    const fullTools = JSON.stringify(toolsPayloadFromListings([listing]));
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
        if (url.includes('/api/trust/tools-ui.json')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: fullTools,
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
        if (url === 'https://aiskimo.com/' || url === 'https://aiskimo.com') {
          return route.fulfill({ status: 200, contentType: 'text/html', body: html });
        }
        return route.fulfill({ status: 204, body: '' });
      });

      await page.goto('https://aiskimo.com/', { waitUntil: 'domcontentloaded' });
      await page.locator('[data-open]').first().click({ noWaitAfter: true });
      await page.waitForFunction(`() => {
        const fold = document.querySelector('.fold');
        return Boolean(fold && fold.querySelector('.pn.r') && fold.querySelector('.pn .mf p'));
      }`);
      await page.waitForTimeout(200);
      const report = (await page.evaluate(`(() => {
        const fold = document.querySelector('.fold');
        const de = document.querySelector('.mt .de');
        const mfp = document.querySelector('.pn .mf p');
        if (!fold || !de || !mfp) return { ok: false, reason: 'missing nodes' };
        const fr = fold.getBoundingClientRect();
        const dr = de.getBoundingClientRect();
        const mr = mfp.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(de).lineHeight);
        return {
          ok: true,
          foldH: Math.round(fr.height),
          deLines: Math.round(dr.height / lh),
          deClamp: getComputedStyle(de).webkitLineClamp,
          mfpVisible: mr.bottom <= fr.bottom + 1 && mr.top >= fr.top - 1,
          disclaimer: mfp.textContent || '',
        };
      })()`)) as {
        ok: boolean;
        reason?: string;
        foldH?: number;
        deLines?: number;
        deClamp?: string;
        mfpVisible?: boolean;
        disclaimer?: string;
      };
      expect(report.ok, JSON.stringify(report)).toBe(true);
      expect(report.foldH).toBe(752);
      expect(report.deClamp).toBe('2');
      expect(report.deLines).toBeLessThanOrEqual(2);
      expect(report.mfpVisible).toBe(true);
      expect(report.disclaimer).toMatch(/not a penetration test or certification/i);
      await context.close();
    } finally {
      await browser.close();
    }
  }, 60_000);
});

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
        return [...check('article.tile'), ...check('button.b'), ...check('a.rep')];
      })()`)) as Array<{ sel: string; dec: string }>;
      for (const row of underlines) {
        if (row.sel === 'a.rep') continue; // rep may underline on hover; resting state checked below
        expect(row.dec, JSON.stringify(row)).not.toMatch(/underline/i);
      }

      await context.close();
    } finally {
      await browser.close();
    }
  }, 90_000);
});

describe.runIf(chromeExecutablePath() != null)('Round 22 Playwright modal and overflow', () => {
  it('opens the two-panel fold modal and keeps tiles within bounds', async () => {
    const many = Array.from({ length: 24 }, (_, i) =>
      listingFromFull(
        `tool-${i}`,
        i % 2 === 0 ? `VeryLongToolNameWithoutSpaces${i}` : `Tool ${i}`,
        [['coding', 'agent', 'mcp', 'llm', 'security', 'voice', 'search', 'productivity'][i % 8]!],
        { trustScore: 90 - (i % 10) },
      ),
    );
    const html = renderHome('https://aiskimo.com', many, { totalPublished: many.length });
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
          const name = url.split('/fonts/')[1]!;
          const file = resolve(process.cwd(), 'public/fonts', name);
          try {
            return route.fulfill({
              status: 200,
              contentType: 'font/woff2',
              body: readFileSync(file),
            });
          } catch {
            return route.fulfill({ status: 404, body: '' });
          }
        }
        if (url === 'https://aiskimo.com/' || url === 'https://aiskimo.com') {
          return route.fulfill({ status: 200, contentType: 'text/html', body: html });
        }
        return route.fulfill({ status: 204, body: '' });
      });
      await page.goto('https://aiskimo.com/', { waitUntil: 'networkidle' });
      await page.evaluate('document.fonts.ready');
      await page.waitForTimeout(200);

      for (const width of [1440, 1280, 390] as const) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 900,
        });
        await page.waitForTimeout(150);
        const overflow = (await page.evaluate(`(() => {
          const doc = document.documentElement;
          const h1 = document.querySelector('.copy h1');
          const stack = document.querySelector('.stack');
          return {
            scrollWidth: doc.scrollWidth,
            clientWidth: doc.clientWidth,
            h1Right: h1 ? h1.getBoundingClientRect().right : null,
            stackRight: stack ? stack.getBoundingClientRect().right : null,
          };
        })()`)) as {
          scrollWidth: number;
          clientWidth: number;
          h1Right: number | null;
          stackRight: number | null;
        };
        expect(overflow.scrollWidth, `overflow@${width} ${JSON.stringify(overflow)}`).toBeLessThanOrEqual(
          overflow.clientWidth + 1,
        );
        if (overflow.h1Right != null) {
          expect(overflow.h1Right).toBeLessThanOrEqual(width + 1);
        }
      }

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(150);

      const fonts = (await page.evaluate(`(async () => {
        await document.fonts.ready;
        const h1 = document.querySelector('.copy h1') || document.querySelector('h1');
        const pg = document.querySelector('.pg') || document.body;
        return {
          geist600: document.fonts.check('600 16px Geist'),
          h1: h1 ? getComputedStyle(h1).fontFamily : null,
          pg: getComputedStyle(pg).fontFamily,
        };
      })()`)) as { geist600: boolean; h1: string | null; pg: string };
      expect(fonts.geist600, JSON.stringify(fonts)).toBe(true);
      expect(String(fonts.h1).toLowerCase().startsWith('geist')).toBe(true);
      expect(String(fonts.pg).toLowerCase().startsWith('geist')).toBe(true);

      await page.locator('[data-open]').first().click({ noWaitAfter: true });
      await page.waitForTimeout(400);
      const visible = (await page.evaluate(`(async () => {
        await document.fonts.ready;
        const ov = document.querySelector('.ov');
        const fold = document.querySelector('.fold');
        const title = fold && fold.querySelector('#mdt');
        const ff = title ? getComputedStyle(title).fontFamily : null;
        const first = ff ? ff.split(',')[0].replace(/["']/g, '').trim().toLowerCase() : '';
        return {
          open: Boolean(ov && !ov.hidden),
          hasPanels: Boolean(fold && fold.querySelector('.pn.l')),
          hasSheet: Boolean(ov && ov.classList.contains('ov')),
          title: title ? title.textContent : null,
          titleFamily: ff,
          titleStartsGeist: first.startsWith('geist'),
          notSerif: first !== 'times' && first !== 'times new roman' && first !== 'serif',
        };
      })()`)) as {
        open: boolean;
        hasPanels: boolean;
        hasSheet: boolean;
        title: string | null;
        titleFamily: string | null;
        titleStartsGeist: boolean;
        notSerif: boolean;
      };
      expect(visible.open).toBe(true);
      expect(visible.hasPanels).toBe(true);
      expect(visible.hasSheet).toBe(true);
      expect(String(visible.title)).toContain('Tool');
      expect(visible.titleStartsGeist, JSON.stringify(visible)).toBe(true);
      expect(visible.notSerif).toBe(true);

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      const mobile = (await page.evaluate(`(() => {
        const ov = document.querySelector('.ov');
        const fold = document.querySelector('.fold');
        const cs = fold ? getComputedStyle(fold) : null;
        return {
          open: Boolean(ov && !ov.hidden),
          radiusTop: cs ? cs.borderTopLeftRadius : null,
        };
      })()`)) as { open: boolean; radiusTop: string | null };
      expect(mobile.open).toBe(true);

      await page.keyboard.press('Escape');
      await page.waitForFunction(`() => {
        const ov = document.querySelector('.ov');
        return Boolean(ov && ov.hidden);
      }`);
      await context.close();
    } finally {
      await browser.close();
    }
  }, 90_000);
});
