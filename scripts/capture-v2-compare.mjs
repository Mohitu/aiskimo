/**
 * Side-by-side composites: design v2 homepage.html vs SSR home.
 * Outputs to /cursor/stores/self/design/v2-compare/
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const storeCompare = '/cursor/stores/self/design/v2-compare';
const designHome = '/cursor/stores/self/design/v2/homepage.html';
const designDir = '/cursor/stores/self/design/v2';

mkdirSync(storeCompare, { recursive: true });
mkdirSync(resolve(root, 'public/design-v2-compare'), { recursive: true });

// Dynamic imports of compiled TS via vitest-style: use tsx
const { renderHome } = await import('../src/ssr/pages.ts');
const { AISKIMO_UI_JS } = await import('../src/ssr/clientUi.ts');

const fixturePath = resolve(root, 'scripts/fixtures/preview-tools.json');
const raw = JSON.parse(readFileSync(fixturePath, 'utf8'));
const listings = (Array.isArray(raw) ? raw : raw.listings || raw.items || []).map((row, i) => {
  // Fixture may already be Listing-shaped or a slim tool record
  if (row.slug && row.trust) return row;
  const slug = row.slug || `tool-${i}`;
  const score = row.s ?? row.trustScore ?? row.trust?.trust?.score ?? 80;
  return {
    id: slug,
    slug,
    name: row.n || row.name || slug,
    description: row.d || row.description || '',
    url: row.url || `https://example.com/${slug}`,
    kind: 'tool',
    categories: row.categories || [row.ty || 'prod'],
    builtWith: [],
    submittedBy: 'preview',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-12-31T00:00:00Z',
    host: 'example.com',
    trust: row.trust || {
      label: 'limited_evidence',
      checkedAt: '2026-12-31T00:00:00.000Z',
      coverage: row.cov ?? 45,
      security: { score: row.sec === 'n/a' || row.sec == null ? null : row.sec, band: 'unscored', summary: '', points: 0, maxPoints: 0, coverage: 0 },
      trust: { score, band: 'strong', summary: '', points: 0, maxPoints: 0, coverage: row.cov ?? 45 },
      checks: [],
      limitations: [],
    },
  };
});

// Prefer mapping TOOLS-like fixtures if present
function fromV2Script() {
  const js = readFileSync(resolve(designDir, 'script.js'), 'utf8');
  const m = js.match(/const TOOLS=(\{[\s\S]*?\});/);
  if (!m) return null;
  // eslint-disable-next-line no-new-func
  const TOOLS = Function(`"use strict"; return (${m[1]})`)();
  return Object.entries(TOOLS).map(([id, t], i) => {
    const slug = String(t.n).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || id;
    const checks = [];
    if (t.c) {
      const map = {
        vuln: 'known_vulnerabilities',
        auth: 'authentication',
        perm: 'permissions',
        tls: 'transport_security',
        maint: 'maintenance',
        dep: 'dependencies_integrity',
        web: 'web_security_config',
        pub: 'publisher_identity',
        train: 'training_sharing',
        data: 'data_retention',
        priv: 'privacy_policy',
        disc: 'security_disclosure',
        own: 'ownership_transparency',
      };
      for (const [k, [st, summary]] of Object.entries(t.c)) {
        const idc = map[k];
        if (!idc) continue;
        const pillar = ['vuln', 'auth', 'perm', 'tls', 'maint', 'dep', 'web'].includes(k) ? 'security' : 'trust';
        checks.push({
          id: idc,
          pillar,
          status: st === 'pass' || st === 'warn' || st === 'fail' ? st : 'unknown',
          summary,
          evidence: st === 'unknown' ? { incomplete: true } : { ok: true },
          points: 0,
          maxPoints: 10,
          scoringNote: '',
        });
      }
    }
    const cat =
      t.ty === 'code'
        ? ['coding']
        : t.ty === 'agent'
          ? ['agent']
          : t.ty === 'mcp'
            ? ['mcp']
            : t.ty === 'sec'
              ? ['security']
              : t.ty === 'media'
                ? ['voice']
                : t.ty === 'data'
                  ? ['search']
                  : t.ty === 'plat'
                    ? ['llm']
                    : ['productivity'];
    return {
      id: slug,
      slug,
      name: t.n,
      description: t.d || '',
      url: `https://example.com/${slug}`,
      kind: cat[0] === 'mcp' ? 'mcp_server' : cat[0] === 'agent' ? 'agent' : 'tool',
      categories: cat,
      builtWith: [],
      submittedBy: 'preview',
      status: 'published',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-12-31T00:00:00Z',
      host: 'example.com',
      trust: {
        label: (t.cov ?? 100) < 60 ? 'limited_evidence' : 'strong',
        checkedAt: '2026-12-31T00:00:00.000Z',
        coverage: t.cov ?? undefined,
        security: {
          score: t.sec === 'n/a' || t.sec == null ? null : Number(t.sec),
          band: 'unscored',
          summary: '',
          points: 0,
          maxPoints: 0,
          coverage: 0,
        },
        trust: {
          score: t.s,
          band: 'strong',
          summary: '',
          points: 0,
          maxPoints: 0,
          coverage: t.cov ?? 0,
        },
        checks,
        limitations: [],
      },
    };
  });
}

const v2Listings = fromV2Script() || listings;
const PORT = 8766;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ssrHtml = renderHome(ORIGIN, v2Listings, { totalPublished: 1167 });

// Static file server for fonts + aiskimo-ui + logo
const mime = {
  '.woff2': 'font/woff2',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.html': 'text/html',
};
const server = createServer((req, res) => {
  const url = new URL(req.url || '/', ORIGIN);
  if (url.pathname === '/' || url.pathname === '') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(ssrHtml);
    return;
  }
  if (url.pathname === '/aiskimo-ui.js') {
    res.writeHead(200, { 'content-type': 'application/javascript' });
    res.end(AISKIMO_UI_JS);
    return;
  }
  let file = resolve(root, 'public', url.pathname.slice(1));
  if (url.pathname.startsWith('/fonts/')) file = resolve(root, 'public/fonts', url.pathname.slice(7));
  if (url.pathname === '/aiskimo-logo.png') file = resolve(root, 'public/aiskimo-logo.png');
  if (!existsSync(file)) {
    res.writeHead(404);
    res.end('missing');
    return;
  }
  const ext = file.slice(file.lastIndexOf('.'));
  res.writeHead(200, { 'content-type': mime[ext] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const chrome =
  ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => existsSync(p)) ||
  undefined;
const browser = await chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
});

async function shot(page, w, h, path) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(400);
  await page.evaluate('document.fonts.ready');
  await page.waitForTimeout(200);
  await page.screenshot({ path, fullPage: false });
}

const context = await browser.newContext();
const designPage = await context.newPage();
const ssrPage = await context.newPage();

const designUrl = pathToFileURL(designHome).href;
await designPage.goto(designUrl, { waitUntil: 'networkidle' });
await ssrPage.goto(`${ORIGIN}/`, { waitUntil: 'networkidle' });

const sizes = [
  { name: '1440', w: 1440, h: 900 },
  { name: '390', w: 390, h: 844 },
];

for (const s of sizes) {
  const dPath = resolve(storeCompare, `design-home-${s.name}.png`);
  const oPath = resolve(storeCompare, `ours-home-${s.name}.png`);
  await shot(designPage, s.w, s.h, dPath);
  await shot(ssrPage, s.w, s.h, oPath);
}

// Modal composites
async function openModal(page) {
  // Prefer a visible featured-tile open control; fall back to mobile .lb brick.
  const candidates = [
    'article.tile .open[data-open]',
    '.lb [data-open]',
    'button.open[data-open]',
    '[data-open]',
  ];
  for (const sel of candidates) {
    const loc = page.locator(sel).first();
    if ((await loc.count()) === 0) continue;
    if (await loc.isVisible()) {
      await loc.click();
      await page.waitForTimeout(500);
      return;
    }
  }
  // Force-click first open control even if off-screen (desktop wall at 390).
  await page.locator('[data-open]').first().click({ force: true });
  await page.waitForTimeout(500);
}

for (const s of sizes) {
  await designPage.setViewportSize({ width: s.w, height: s.h });
  await ssrPage.setViewportSize({ width: s.w, height: s.h });
  await designPage.goto(designUrl, { waitUntil: 'networkidle' });
  await ssrPage.goto(`${ORIGIN}/`, { waitUntil: 'networkidle' });
  await openModal(designPage);
  await openModal(ssrPage);
  await designPage.screenshot({
    path: resolve(storeCompare, `design-modal-${s.name}.png`),
    fullPage: false,
  });
  await ssrPage.screenshot({
    path: resolve(storeCompare, `ours-modal-${s.name}.png`),
    fullPage: false,
  });
  // close
  await designPage.keyboard.press('Escape');
  await ssrPage.keyboard.press('Escape');
}

async function composite(leftPath, rightPath, outName, label) {
  const out = resolve(storeCompare, outName);
  // Caption strip + side-by-side via ImageMagick
  const r = spawnSync(
    'convert',
    [
      '-background',
      '#0f141c',
      '-fill',
      '#e8eef8',
      '-font',
      'DejaVu-Sans-Bold',
      '-pointsize',
      '20',
      '(',
      leftPath,
      '-gravity',
      'north',
      '-splice',
      '0x40',
      '-annotate',
      '+20+12',
      `Design v2 — ${label}`,
      ')',
      '(',
      rightPath,
      '-gravity',
      'north',
      '-splice',
      '0x40',
      '-annotate',
      '+20+12',
      `SSR home — ${label}`,
      ')',
      '+append',
      '-bordercolor',
      '#0f141c',
      '-border',
      '24',
      out,
    ],
    { encoding: 'utf8' },
  );
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    throw new Error(`convert failed for ${outName}`);
  }
  copyFileSync(out, resolve(root, 'public/design-v2-compare', outName));
  console.log('wrote', out);
}

await composite(
  resolve(storeCompare, 'design-home-1440.png'),
  resolve(storeCompare, 'ours-home-1440.png'),
  'composite-home-1440.png',
  '1440',
);
await composite(
  resolve(storeCompare, 'design-home-390.png'),
  resolve(storeCompare, 'ours-home-390.png'),
  'composite-home-390.png',
  '390',
);
await composite(
  resolve(storeCompare, 'design-modal-1440.png'),
  resolve(storeCompare, 'ours-modal-1440.png'),
  'composite-modal-1440.png',
  'modal 1440',
);
await composite(
  resolve(storeCompare, 'design-modal-390.png'),
  resolve(storeCompare, 'ours-modal-390.png'),
  'composite-modal-390.png',
  'modal 390',
);

await browser.close();
server.close();
console.log('done', storeCompare);
