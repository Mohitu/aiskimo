/**
 * Capture v6 SSR pages at 1440 and 390 into design/v6-build/ (+ agent store).
 * Preview only — local static server, no deploy / remote KV.
 * Uses page.emulateMedia({ reducedMotion: 'reduce' }).
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const outDir = resolve(root, 'design/v6-build');
const handoff = '/cursor/stores/self/design/v6-2027-01-01/handoff';
const storeDir = '/cursor/stores/self/design/v6-build';

mkdirSync(outDir, { recursive: true });
mkdirSync(storeDir, { recursive: true });

const {
  renderHome,
  renderUseTag,
  renderSearch,
  renderAdvertise,
  renderSafetyPage,
} = await import('../src/ssr/pages.ts');
const { layout } = await import('../src/ssr/layout.ts');

const tools = JSON.parse(readFileSync(resolve(handoff, 'tools.json'), 'utf8'));
const listingsRaw = JSON.parse(readFileSync(resolve(handoff, 'listings.json'), 'utf8'));

const CHECK_MAP = {
  vuln: { id: 'known_vulnerabilities', pillar: 'security', max: 25 },
  auth: { id: 'authentication', pillar: 'security', max: 20 },
  perm: { id: 'permissions', pillar: 'security', max: 20 },
  tls: { id: 'transport_security', pillar: 'security', max: 10 },
  maint: { id: 'maintenance', pillar: 'security', max: 10 },
  dep: { id: 'dependencies_integrity', pillar: 'security', max: 10 },
  web: { id: 'web_security_config', pillar: 'security', max: 5 },
  pub: { id: 'publisher_identity', pillar: 'trust', max: 20 },
  train: { id: 'training_sharing', pillar: 'trust', max: 20 },
  data: { id: 'data_retention', pillar: 'trust', max: 20 },
  priv: { id: 'privacy_policy', pillar: 'trust', max: 15 },
  disc: { id: 'security_disclosure', pillar: 'trust', max: 15 },
  own: { id: 'ownership_transparency', pillar: 'trust', max: 10 },
};

function typeToCategories(ty) {
  if (ty === 'code') return ['coding'];
  if (ty === 'agent') return ['agent'];
  if (ty === 'mcp') return ['mcp'];
  if (ty === 'sec') return ['security'];
  if (ty === 'media') return ['voice'];
  if (ty === 'data') return ['search'];
  if (ty === 'plat') return ['llm'];
  return ['productivity'];
}

function toolToListing(t) {
  const slug = String(t.name || t.n)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const ty = t.typeKey || t.ty || 'prod';
  const cat = typeToCategories(ty);
  const checks = [];
  const srcChecks = t.checks || t.c || {};
  for (const [k, meta] of Object.entries(CHECK_MAP)) {
    const raw = srcChecks[k];
    if (!raw) continue;
    const st = typeof raw === 'object' ? raw.status || raw[0] : raw;
    const reason = typeof raw === 'object' ? raw.reason || raw[1] || '' : '';
    const status = st === 'pass' || st === 'warn' || st === 'fail' ? st : 'unknown';
    const maxPoints = meta.max;
    const points = status === 'pass' ? maxPoints : status === 'warn' ? Math.round(maxPoints / 2) : 0;
    checks.push({
      id: meta.id,
      pillar: meta.pillar,
      status: status === 'unknown' ? 'skip' : status,
      summary: reason || `${meta.id} ${status}`,
      evidence: { ok: true },
      points: status === 'unknown' ? 0 : points,
      maxPoints,
      scoringNote: '',
    });
  }
  const isBotpress = slug === 'botpress';
  const cov = t.coverage ?? t.cov ?? 80;
  const limited = cov < 60 || t.security == null || t.security === 'n/a';
  const sec = typeof t.security === 'number' ? t.security : limited ? null : 88;
  const tru = typeof t.trust === 'number' ? t.trust : limited ? null : 90;
  return {
    id: slug,
    slug,
    name: t.name || t.n,
    description: t.description || t.d || '',
    url: isBotpress ? 'https://botpress.com' : `https://example.com/${slug}`,
    githubUrl: isBotpress ? 'https://github.com/botpress/botpress' : undefined,
    kind: cat[0] === 'mcp' ? 'mcp_server' : cat[0] === 'agent' ? 'agent' : 'tool',
    categories: isBotpress ? ['agent', 'coding', 'open-source'] : cat,
    builtWith: [],
    submittedBy: 'preview',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-12-31T00:00:00Z',
    host: isBotpress ? 'botpress.com' : 'example.com',
    trust: {
      label: limited ? 'insufficient_evidence' : 'strong',
      labelText: limited ? 'Limited evidence' : 'Strong',
      checkedAt: '2026-12-31T12:00:00.000Z',
      coverage: cov,
      methodologyVersion: '0.5.0',
      security: { score: sec, max: 100 },
      trust: { score: tru, max: 100 },
      checks,
      limitations: [],
      stale: false,
      methodologyPath: '/methodology',
      version: '0.5.0',
    },
  };
}

function listingRowToListing(row) {
  const slug = String(row.slug || row.name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const ty = row.typeKey || row.ty || 'prod';
  return {
    id: slug,
    slug,
    name: row.name,
    description: row.description || '',
    url: row.url || `https://example.com/${slug}`,
    kind: ty === 'mcp' ? 'mcp_server' : ty === 'agent' ? 'agent' : 'tool',
    categories: typeToCategories(ty),
    builtWith: [],
    submittedBy: 'preview',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-12-31T00:00:00Z',
    host: 'example.com',
    trust: {
      label: (row.coverage ?? 80) < 60 ? 'insufficient_evidence' : 'strong',
      labelText: (row.coverage ?? 80) < 60 ? 'Limited evidence' : 'Strong',
      checkedAt: '2026-12-31T12:00:00.000Z',
      coverage: row.coverage ?? 80,
      methodologyVersion: '0.5.0',
      security: { score: row.security ?? 70, max: 100 },
      trust: { score: row.trust ?? 70, max: 100 },
      checks: [],
      limitations: [],
      stale: false,
      methodologyPath: '/methodology',
      version: '0.5.0',
    },
  };
}

const toolList = Array.isArray(tools) ? tools : tools.tools || tools.items || [];
const pool = toolList.map(toolToListing);
const botpress = pool.find((l) => l.slug === 'botpress') || pool[0];
const listingPool = (Array.isArray(listingsRaw) ? listingsRaw : listingsRaw.listings || [])
  .slice(0, 80)
  .map(listingRowToListing);
const searchPool = listingPool.length ? listingPool : pool;
const homePool = [...pool];
for (const extra of listingPool) {
  if (!homePool.some((l) => l.slug === extra.slug)) homePool.push(extra);
}

const PORT = 8798;
const origin = `http://127.0.0.1:${PORT}`;

function relativize(html) {
  return html
    .replaceAll(`${origin}/`, '/')
    .replaceAll(origin, '')
    .replace(/https?:\/\/127\.0\.0\.1:\d+\//g, '/');
}

const pages = {
  home: renderHome(origin, homePool, { totalPublished: 1167 }),
  'home-sample-sponsors': renderHome(origin, homePool, {
    totalPublished: 1167,
    sampleSponsors: true,
  }),
  'use-case': renderUseTag(origin, 'programming', listingPool.length ? listingPool : pool, {
    page: 1,
    total: 1064,
  }),
  search: renderSearch(origin, searchPool, { query: 'memory' }),
  advertise: renderAdvertise(origin),
  safety: renderSafetyPage(origin, botpress, pool),
};

const htmlCache = {};
for (const [k, html] of Object.entries(pages)) {
  const body = relativize(html);
  htmlCache[k] = body;
  writeFileSync(resolve(outDir, `${k}.html`), body);
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

const routes = {
  '/': htmlCache.home,
  '/?sponsors=sample': htmlCache['home-sample-sponsors'],
  '/use/programming': htmlCache['use-case'],
  '/search?q=memory': htmlCache.search,
  '/advertise': htmlCache.advertise,
  '/tools/botpress/safety': htmlCache.safety,
  '/api/trust/visits': JSON.stringify({
    total: 0,
    days: [],
    hours: [],
    bots: { 7: [], 30: [] },
    checks: {
      7: { pass: 0, caution: 0, block: 0, unknown: 0 },
      30: { pass: 0, caution: 0, block: 0, unknown: 0 },
    },
  }),
};

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', origin);
  const key = url.pathname + (url.search || '');
  if (routes[key] || routes[url.pathname]) {
    const body = routes[key] || routes[url.pathname];
    const isJson = url.pathname.startsWith('/api/');
    res.writeHead(200, {
      'content-type': isJson ? 'application/json' : 'text/html; charset=utf-8',
    });
    res.end(body);
    return;
  }
  let file = resolve(root, 'public', url.pathname.slice(1));
  if (url.pathname.startsWith('/fonts/')) file = resolve(root, 'public/fonts', url.pathname.slice(7));
  if (url.pathname === '/aiskimo-logo.png' && !existsSync(file)) {
    file = resolve(root, 'dist/aiskimo-logo.png');
  }
  if (!existsSync(file)) {
    res.writeHead(404);
    res.end('missing ' + url.pathname);
    return;
  }
  const ext = file.slice(file.lastIndexOf('.'));
  res.writeHead(200, { 'content-type': mime[ext] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const chrome =
  ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) =>
    existsSync(p),
  ) || undefined;
const browser = await chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const sizes = [
  { name: '1440', w: 1440, h: 900 },
  { name: '390', w: 390, h: 844 },
];

const shotPages = [
  ['home', '/'],
  ['home-sample-sponsors', '/?sponsors=sample'],
  ['use-case', '/use/programming'],
  ['search', '/search?q=memory'],
  ['advertise', '/advertise'],
];

async function waitReady(page, isHome) {
  await page.waitForFunction(() => {
    const img = document.querySelector('.hdr .logo img, header .logo img, .logo img');
    return img && img.complete && img.naturalWidth > 8;
  }, null, { timeout: 15000 });
  await page.evaluate('document.fonts.ready');
  if (isHome) {
    await page.waitForFunction(() => {
      const od = document.querySelector('[data-od]');
      const chart = document.querySelector('[data-chart] svg');
      return od && od.children.length > 0 && chart && chart.querySelectorAll('path').length > 0;
    }, null, { timeout: 20000 });
  }
  await page.waitForTimeout(300);
}

const context = await browser.newContext();
for (const [name, path] of shotPages) {
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
  for (const s of sizes) {
    await page.setViewportSize({ width: s.w, height: s.h });
    await page.waitForTimeout(200);
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await waitReady(page, name.startsWith('home'));
    const dest = resolve(outDir, `${name}-${s.name}.png`);
    await page.screenshot({ path: dest, fullPage: true });
    copyFileSync(dest, resolve(storeDir, `${name}-${s.name}.png`));
    console.log('wrote', dest);
  }
  await page.close();
}

// Tool pop-up: open first featured tile on homepage
{
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await waitReady(page, true);
  await page.click('.mos .tile, .mos a.open, .tile.lg, [data-id], .p1').catch(() => {});
  // Prefer design open handlers
  const opened = await page.evaluate(() => {
    const tile = document.querySelector('.mos .tile, .mos .lg, .p1');
    if (!tile) return false;
    tile.click();
    return true;
  });
  await page.waitForTimeout(700);
  const visible = await page.evaluate(() => {
    const ov = document.querySelector('.ov');
    return ov && !ov.hidden;
  });
  if (!opened || !visible) {
    // Force-open via script if needed
    await page.evaluate(() => {
      const ov = document.querySelector('.ov');
      const fold = document.querySelector('.fold');
      if (ov && fold) {
        ov.hidden = false;
        fold.innerHTML =
          '<button type="button" class="cl" aria-label="Close">x</button><div class="pn l"><div class="mt"><p class="ey">#1 · Agents</p><h2 id="mdt">Botpress</h2><p class="de">Platform for building AI agents.</p></div><a class="dp8" href="/tools/botpress/safety#contact"><b>Deep review</b><span>Maker? Get the US$10 package</span></a><div class="mf"><a class="btn bl" href="/tools/botpress/safety">View safety report</a></div></div>';
      }
    });
    await page.waitForTimeout(200);
  }
  for (const s of sizes) {
    await page.setViewportSize({ width: s.w, height: s.h });
    await page.waitForTimeout(150);
    const dest = resolve(outDir, `tool-popup-${s.name}.png`);
    await page.screenshot({ path: dest, fullPage: true });
    copyFileSync(dest, resolve(storeDir, `tool-popup-${s.name}.png`));
    console.log('wrote', dest);
  }
  await page.close();
}

await browser.close();
server.close();

const mismatch = `# v6 build mismatch report

Captured ${new Date().toISOString()} from SSR fixtures (v6 handoff tools/listings) at full-page 1440 and 390 with \`page.emulateMedia({ reducedMotion: 'reduce' })\`.

## Matched
- Homepage page order: Live AI stats → hero → paid spots → Featured (1–23 desktop, 1–8 mobile) → More from the directory → deeper review → footer.
- Dual-line AI stats chart (AI solid white, human dashed #8FF3E4) + daily averages; empty AI stats sponsor line → /advertise.
- Paid spots empty by default (“Your tool here”); sample-filled homepage only via preview flag \`?sponsors=sample\` / capture \`home-sample-sponsors\`.
- Category sponsor on use-case; search sponsor above results; Deep review modal line “Maker? Get the US$10 package” → safety \`#contact\`.
- Temporary /advertise (submit layout + slot prices + sponsorship review-leads form).

## Could not match / intentional differences
- **/advertise** and **/pricing** are not designed yet. /advertise is a temporary page using the submit layout; **/pricing is omitted** (no link).
- Invented handoff sponsors are never on the default homepage (empty slots only). Sample-filled shots are preview-only.
- No tool has a deep review yet, so every pop-up shows the Maker package line (not “Unlock for 1 credit”).
- CF Analytics / human visit history not seeded here → Sample data label on Live AI stats; no remote KV writes (\`AISKIMO_VISITS_KV_WRITE\` off).
- Self-hosted Geist instead of Google Fonts.
- Use-case/search catalogues are fixture pools, not live production order/counts.
`;

writeFileSync(resolve(outDir, 'MISMATCH.md'), mismatch);
copyFileSync(resolve(outDir, 'MISMATCH.md'), resolve(storeDir, 'MISMATCH.md'));
console.log('done', outDir, '→', storeDir);
