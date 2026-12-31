/**
 * Refresh /design/ios-preview/ with real listing data (preview-tools snapshot).
 * Captures home, directory, components sheet, existing modal, and export composites.
 * Modal v2 is intentionally NOT rebuilt here — waiting on owner files.
 */
import {
  accessSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { buildDualReport, pointsForStatus } from '../src/domain/trust/aggregate';
import type { CheckId, CheckResult, CheckStatus } from '../src/domain/trust/types';
import { SECURITY_WEIGHTS, TRUST_WEIGHTS } from '../src/domain/trust/types';
import type { Listing, ListingKind } from '../src/domain/listings/types';
import {
  renderDesignComponentsSheet,
  renderDirectory,
  renderHome,
  renderSafetyFragment,
  renderSafetyPage,
} from '../src/ssr/pages';
import { AISKIMO_UI_JS } from '../src/ssr/clientUi';

const OUT = '/cursor/stores/self/design/ios-preview';
const ART = '/opt/cursor/artifacts';
const SNAPSHOT_CANDIDATES = [
  path.join(OUT, 'preview-tools.json'),
  '/workspace/scripts/fixtures/preview-tools.json',
  '/cursor/stores/self/design/AIskimo-for-Grok/tools.json',
];

type SnapshotTool = {
  rank: number;
  name: string;
  type?: string;
  typeKey?: string;
  trust: number | null;
  security?: number | null;
  coverage?: number | null;
  description: string;
  checks?: Record<string, { status: string; reason?: string }>;
};

const CHECK_MAP: Record<string, CheckId> = {
  vuln: 'known_vulnerabilities',
  auth: 'authentication',
  perm: 'permissions',
  tls: 'transport_security',
  maint: 'maintenance',
  dep: 'dependencies_integrity',
  web: 'web_security_config',
  pub: 'publisher_identity',
  priv: 'privacy_policy',
  data: 'data_retention',
  train: 'training_sharing',
  disc: 'security_disclosure',
  own: 'ownership_transparency',
};

const TYPE_TO_KIND: Record<string, ListingKind> = {
  agent: 'agent',
  mcp: 'mcp_server',
};

const TYPE_TO_CATS: Record<string, string[]> = {
  plat: ['llm', 'saas'],
  code: ['coding', 'saas'],
  agent: ['agent', 'saas'],
  mcp: ['mcp', 'open-source'],
  sec: ['security'],
  media: ['image', 'voice'],
  data: ['data', 'search'],
  prod: ['productivity', 'saas'],
};

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function asStatus(raw: string | undefined): CheckStatus {
  if (raw === 'pass' || raw === 'warn' || raw === 'fail') return raw;
  return 'unknown';
}

function check(
  id: CheckId,
  pillar: 'security' | 'trust',
  status: CheckStatus,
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

function listingFromSnapshot(tool: SnapshotTool, index: number): Listing {
  const typeKey = tool.typeKey ?? 'prod';
  const slug = slugify(tool.name) || `tool-${index}`;
  const securityChecks = (Object.keys(SECURITY_WEIGHTS) as Array<keyof typeof SECURITY_WEIGHTS>).map(
    (id) => {
      const short = Object.entries(CHECK_MAP).find(([, v]) => v === id)?.[0];
      const row = short ? tool.checks?.[short] : undefined;
      return check(
        id,
        'security',
        asStatus(row?.status),
        SECURITY_WEIGHTS[id],
        row?.reason || `${id} evidence`,
      );
    },
  );
  const trustChecks = (Object.keys(TRUST_WEIGHTS) as Array<keyof typeof TRUST_WEIGHTS>).map((id) => {
    const short = Object.entries(CHECK_MAP).find(([, v]) => v === id)?.[0];
    const row = short ? tool.checks?.[short] : undefined;
    return check(id, 'trust', asStatus(row?.status), TRUST_WEIGHTS[id], row?.reason || `${id} evidence`);
  });
  const trust = buildDualReport([...securityChecks, ...trustChecks], '2026-06-01T00:00:00.000Z');
  if (tool.trust != null) trust.trust.score = tool.trust;
  if (tool.security != null) trust.security.score = tool.security;
  if (tool.coverage != null) trust.coverage = tool.coverage;
  return {
    id: slug,
    slug,
    name: tool.name,
    description: (tool.description || `${tool.name} AI tool`).trim(),
    url: `https://${slug}.example`,
    kind: TYPE_TO_KIND[typeKey] ?? 'tool',
    categories: TYPE_TO_CATS[typeKey] ?? ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${slug}.example`,
    trust,
  };
}

function loadListings(): Listing[] {
  const file = SNAPSHOT_CANDIDATES.find((p) => existsSync(p));
  if (!file) throw new Error('preview-tools.json snapshot not found');
  const raw = JSON.parse(readFileSync(file, 'utf8')) as SnapshotTool[];
  if (!Array.isArray(raw) || raw.length < 20) throw new Error(`bad snapshot ${file}`);
  writeFileSync(path.join(OUT, 'preview-tools.json'), JSON.stringify(raw, null, 2));
  const listings = raw.map((t, i) => listingFromSnapshot(t, i));
  const names = listings.map((l) => l.name);
  for (const need of ['Botpress', 'e2b', 'Cursor', 'Claude Code']) {
    if (!names.some((n) => n.toLowerCase() === need.toLowerCase())) {
      console.warn('missing expected name', need);
    }
  }
  if (names.some((n) => /^ToolName\s+\d+$/i.test(n))) {
    throw new Error('snapshot still contains ToolName N fixtures');
  }
  console.log('loaded', listings.length, 'real listings from', file);
  return listings;
}

const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

async function main() {
  let exe: string | null = null;
  for (const p of CHROME) {
    try {
      accessSync(p);
      exe = p;
      break;
    } catch {
      /* continue */
    }
  }
  if (!exe) throw new Error('no chrome');

  mkdirSync(OUT, { recursive: true });
  mkdirSync(ART, { recursive: true });

  const listings = loadListings();
  const botpress = listings.find((l) => l.slug === 'botpress') ?? listings[0]!;
  const homeHtml = renderHome('https://aiskimo.com', listings, { totalPublished: 1167 });
  const dirHtml = renderDirectory('https://aiskimo.com', listings.slice(0, 24), {
    page: 1,
    total: listings.length,
  });
  const componentsHtml = renderDesignComponentsSheet('https://aiskimo.com', listings);
  const safetyHtml = renderSafetyPage('https://aiskimo.com', botpress, listings.slice(0, 8));
  const frag = renderSafetyFragment(botpress, { rank: 1 });

  // Export components reference for side-by-side composites
  const exportComponents = '/cursor/stores/self/design/AIskimo-for-Grok/components-single-file.html';

  const browser = await chromium.launch({
    executablePath: exe,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.addInitScript(
    `(() => {
      globalThis.__aiskimoFrag = ${JSON.stringify(frag)};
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
    if (url.includes('/fonts/')) {
      const name = url.split('/fonts/')[1]!;
      const file = path.join('/workspace/public/fonts', name);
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
    if (url.includes('aiskimo-logo') || (url.endsWith('.png') && url.includes('aiskimo.com'))) {
      const logo = '/workspace/public/aiskimo-logo.png';
      if (existsSync(logo)) {
        return route.fulfill({
          status: 200,
          contentType: 'image/png',
          body: readFileSync(logo),
        });
      }
      return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.alloc(64) });
    }
    if (url.includes('/design/components')) {
      return route.fulfill({ status: 200, contentType: 'text/html', body: componentsHtml });
    }
    if (url.includes(`/tools/${botpress.slug}/safety`) && !url.includes('fragment=')) {
      return route.fulfill({ status: 200, contentType: 'text/html', body: safetyHtml });
    }
    if (url.includes('/directory')) {
      return route.fulfill({ status: 200, contentType: 'text/html', body: dirHtml });
    }
    if (url === 'https://aiskimo.com/' || url === 'https://aiskimo.com') {
      return route.fulfill({ status: 200, contentType: 'text/html', body: homeHtml });
    }
    if (url.startsWith('https://aiskimo.com') || url.startsWith('http://aiskimo.com')) {
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fallback();
  });

  const shots: string[] = [];

  async function shot(name: string, fullPage = false) {
    const dest = path.join(OUT, name);
    await page.screenshot({ path: dest, fullPage });
    copyFileSync(dest, path.join(ART, `ios-preview-${name}`));
    shots.push(name);
  }

  // Home 1440
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('https://aiskimo.com/', { waitUntil: 'networkidle' });
  await page.evaluate('document.fonts.ready');
  await page.waitForTimeout(400);
  await shot('home-1440-fold.png');
  await shot('home-1440-full.png', true);

  // Existing modal (v1) — do not redesign; owner modal-v2 pending
  await page.locator('a[data-report-modal]').first().click({ noWaitAfter: true });
  await page.waitForSelector('#report-modal:not([hidden])');
  await page.waitForTimeout(400);
  await shot('modal-1440.png');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await shot('modal-390.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // Home 390
  await page.goto('https://aiskimo.com/', { waitUntil: 'networkidle' });
  await page.evaluate('document.fonts.ready');
  await page.waitForTimeout(300);
  await shot('home-390-fold.png');

  // Directory 1440 + 390
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('https://aiskimo.com/directory', { waitUntil: 'networkidle' });
  await page.evaluate('document.fonts.ready');
  await page.waitForTimeout(300);
  await shot('directory-1440.png');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  await shot('directory-390.png');

  // Components sheet 1440 + 390
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('https://aiskimo.com/design/components', { waitUntil: 'networkidle' });
  await page.evaluate('document.fonts.ready');
  await page.waitForTimeout(400);
  await shot('components-1440-fold.png');
  await shot('components-1440-full.png', true);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await shot('components-390-fold.png');

  // Botpress safety
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`https://aiskimo.com/tools/${botpress.slug}/safety`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await shot('botpress-safety-1440.png');

  // Side-by-side composites: export components vs ours
  if (existsSync(exportComponents)) {
    const exportPage = await context.newPage();
    await exportPage.setViewportSize({ width: 1440, height: 900 });
    await exportPage.goto(`file://${exportComponents}`, { waitUntil: 'domcontentloaded' });
    await exportPage.waitForTimeout(500);
    const exportShot = path.join(OUT, 'export-components-1440.png');
    await exportPage.screenshot({ path: exportShot, fullPage: false });
    await exportPage.close();

    const ours = path.join(OUT, 'components-1440-fold.png');
    // Build a simple horizontal composite with sharp if available, else canvas via playwright
    const compositePage = await context.newPage();
    const exportB64 = readFileSync(exportShot).toString('base64');
    const oursB64 = readFileSync(ours).toString('base64');
    await compositePage.setViewportSize({ width: 1440, height: 980 });
    await compositePage.setContent(`<!doctype html><html><body style="margin:0;background:#10151C;font-family:Geist,system-ui,sans-serif;color:#fff">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0;height:100vh">
        <figure style="margin:0;display:flex;flex-direction:column;min-width:0">
          <figcaption style="padding:10px 14px;font:600 13px/1.2 system-ui;background:#1E4FC0">Export · components-single-file.html</figcaption>
          <img src="data:image/png;base64,${exportB64}" style="width:100%;height:100%;object-fit:cover;object-position:top;background:#F4F7FA" />
        </figure>
        <figure style="margin:0;display:flex;flex-direction:column;min-width:0">
          <figcaption style="padding:10px 14px;font:600 13px/1.2 system-ui;background:#087F8C">Ours · /design/components</figcaption>
          <img src="data:image/png;base64,${oursB64}" style="width:100%;height:100%;object-fit:cover;object-position:top;background:#F4F7FA" />
        </figure>
      </div>
    </body></html>`);
    await compositePage.waitForTimeout(300);
    const composite = path.join(OUT, 'composite-components-export-vs-ours-1440.png');
    await compositePage.screenshot({ path: composite, fullPage: false });
    copyFileSync(composite, path.join(ART, 'ios-preview-composite-components-export-vs-ours-1440.png'));
    shots.push('composite-components-export-vs-ours-1440.png');
    await compositePage.close();

    // Score-badge strip composite: zoom export badges section vs ours by scrolling to Score badge
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('https://aiskimo.com/design/components', { waitUntil: 'networkidle' });
    await page.evaluate(`() => {
      const el = [...document.querySelectorAll('h2')].find((h) => h.textContent && h.textContent.includes('Score badge'));
      if (el) el.scrollIntoView({ block: 'start' });
    }`);
    await page.waitForTimeout(250);
    await shot('components-score-badge-1440.png');

    const exportBadges = await context.newPage();
    await exportBadges.setViewportSize({ width: 1440, height: 900 });
    await exportBadges.goto(`file://${exportComponents}`, { waitUntil: 'domcontentloaded' });
    await exportBadges.evaluate(`() => {
      const el = [...document.querySelectorAll('h2')].find((h) => h.textContent && h.textContent.includes('Score badge'));
      if (el) el.scrollIntoView({ block: 'start' });
    }`);
    await exportBadges.waitForTimeout(250);
    const exportBadgeShot = path.join(OUT, 'export-score-badge-1440.png');
    await exportBadges.screenshot({ path: exportBadgeShot, fullPage: false });
    await exportBadges.close();

    const badgeComposite = await context.newPage();
    await badgeComposite.setViewportSize({ width: 1440, height: 980 });
    await badgeComposite.setContent(`<!doctype html><html><body style="margin:0;background:#10151C;color:#fff">
      <div style="display:grid;grid-template-columns:1fr 1fr;height:100vh">
        <figure style="margin:0;display:flex;flex-direction:column">
          <figcaption style="padding:10px 14px;font:600 13px system-ui;background:#1E4FC0">Export score badges</figcaption>
          <img src="data:image/png;base64,${readFileSync(exportBadgeShot).toString('base64')}" style="width:100%;height:100%;object-fit:cover;object-position:top" />
        </figure>
        <figure style="margin:0;display:flex;flex-direction:column">
          <figcaption style="padding:10px 14px;font:600 13px system-ui;background:#087F8C">Ours score badges</figcaption>
          <img src="data:image/png;base64,${readFileSync(path.join(OUT, 'components-score-badge-1440.png')).toString('base64')}" style="width:100%;height:100%;object-fit:cover;object-position:top" />
        </figure>
      </div>
    </body></html>`);
    await badgeComposite.waitForTimeout(250);
    const badgeOut = path.join(OUT, 'composite-score-badges-export-vs-ours-1440.png');
    await badgeComposite.screenshot({ path: badgeOut, fullPage: false });
    copyFileSync(badgeOut, path.join(ART, 'ios-preview-composite-score-badges-export-vs-ours-1440.png'));
    shots.push('composite-score-badges-export-vs-ours-1440.png');
    await badgeComposite.close();
  }

  // Copy owner modal-v2 reference into ios-preview for convenience (not implemented yet)
  const modalV2 = '/cursor/stores/self/design/modal-v2-owner.png';
  if (existsSync(modalV2)) {
    copyFileSync(modalV2, path.join(OUT, 'modal-v2-owner-reference.png'));
  }

  await browser.close();
  console.log('wrote', OUT);
  console.log('shots', shots.join(', '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
