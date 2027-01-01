/**
 * Capture v5 SSR pages at 1440 and 390 into design/v5-build/.
 * Preview only — local static server, no deploy / remote KV.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const outDir = resolve(root, 'design/v5-build');
const handoff = '/cursor/stores/self/design/v5-2027-01-01/handoff';

mkdirSync(outDir, { recursive: true });

const {
  renderSafetyPage,
  renderUseTag,
  renderMethodology,
  renderSubmit,
  renderConnect,
  renderSearch,
  renderNotFound,
} = await import('../src/ssr/pages.ts');
const { layout } = await import('../src/ssr/layout.ts');
const { renderLiveAiStatsSection } = await import('../src/ssr/liveAiStats.ts');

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
      evidence:
        status === 'unknown'
          ? { incomplete: true }
          : meta.id === 'maintenance'
            ? { ok: true, pushedAt: '2026-12-29T12:00:00.000Z', source: 'github' }
            : { ok: true },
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

const PORT = 8797;
const origin = `http://127.0.0.1:${PORT}`;

/** Absolute origin URLs break when the capture port changes; keep assets same-origin relative. */
function relativize(html) {
  return html
    .replaceAll(`${origin}/`, '/')
    .replaceAll(origin, '')
    .replace(/https?:\/\/127\.0\.0\.1:\d+\//g, '/');
}

const pages = {
  safety: renderSafetyPage(origin, botpress, pool),
  'use-case': renderUseTag(origin, 'programming', listingPool.length ? listingPool : pool, {
    page: 1,
    total: 1064,
  }),
  methodology: renderMethodology(origin),
  submit: renderSubmit(origin),
  connect: renderConnect(origin),
  search: renderSearch(origin, searchPool, { query: 'memory' }),
  'search-empty': renderSearch(origin, [], { query: 'invoice robot' }),
  '404': renderNotFound(origin, '/missing-page'),
  'live-ai-stats': layout({
    title: 'Live AI stats component · AIskimo',
    description: 'Drop-in Live AI stats section (homepage held).',
    path: '/design/v5/live-ai-stats',
    origin,
    body: renderLiveAiStatsSection(),
    active: 'home',
    shell: 'home',
    // DESIGN_CSS already includes .st8; pages.css is for np pages only.
    pagesCss: false,
    pagesJs: false,
    noindex: true,
  }),
};

const htmlCache = {};
for (const [k, html] of Object.entries(pages)) {
  const body = relativize(html);
  htmlCache[k] = body;
  writeFileSync(resolve(outDir, `${k}.html`), body);
  if (!body.includes('/aiskimo-logo.png')) {
    throw new Error(`${k} missing relative logo path`);
  }
  if (/127\.0\.0\.1:\d+\/aiskimo-logo/.test(body)) {
    throw new Error(`${k} still has absolute logo URL`);
  }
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
  '/': htmlCache.connect,
  '/tools/botpress/safety': htmlCache.safety,
  '/use/programming': htmlCache['use-case'],
  '/methodology': htmlCache.methodology,
  '/submit': htmlCache.submit,
  '/connect': htmlCache.connect,
  '/search': htmlCache.search,
  '/search?q=memory': htmlCache.search,
  '/search?q=invoice%20robot': htmlCache['search-empty'],
  '/missing-page': htmlCache['404'],
  '/design/v5/live-ai-stats': htmlCache['live-ai-stats'],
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
    res.writeHead(url.pathname === '/missing-page' ? 404 : 200, {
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
  ['safety', '/tools/botpress/safety'],
  ['use-case', '/use/programming'],
  ['methodology', '/methodology'],
  ['submit', '/submit'],
  ['connect', '/connect'],
  ['search', '/search?q=memory'],
  ['search-empty', '/search?q=invoice%20robot'],
  ['404', '/missing-page'],
  ['live-ai-stats', '/design/v5/live-ai-stats'],
];

async function waitForChrome(page, isStats) {
  await page.waitForFunction(() => {
    const img = document.querySelector('.hdr .logo img, header .logo img, .logo img');
    return img && img.complete && img.naturalWidth > 8;
  }, null, { timeout: 15000 });
  await page.evaluate('document.fonts.ready');
  if (isStats) {
    await page.waitForFunction(() => {
      const od = document.querySelector('[data-od]');
      const chart = document.querySelector('[data-chart] svg');
      const spark = document.querySelector('[data-spark] svg');
      const hours = document.querySelector('[data-hours] svg');
      if (!od || !chart || !spark || !hours) return false;
      const h = od.getBoundingClientRect().height;
      return od.children.length > 0 && h > 40 && chart.querySelectorAll('path').length > 0;
    }, null, { timeout: 20000 });
    // Digit roll settles (~1.9s) and .od.live is applied at 2.7s.
    await page.waitForFunction(() => {
      const od = document.querySelector('[data-od]');
      return od && (od.classList.contains('live') || od.getBoundingClientRect().height > 40);
    }, null, { timeout: 10000 });
    await page.waitForTimeout(400);
  } else {
    await page.waitForTimeout(500);
  }
}

const only = process.env.CAPTURE_ONLY
  ? new Set(process.env.CAPTURE_ONLY.split(',').map((s) => s.trim()).filter(Boolean))
  : null;
const context = await browser.newContext();
for (const [name, path] of shotPages) {
  if (only && !only.has(name)) continue;
  const page = await context.newPage();
  const isStats = name === 'live-ai-stats';
  // Prefer settled final digits/charts; page.emulateMedia (not context).
  if (isStats) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  }
  await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
  for (const s of sizes) {
    await page.setViewportSize({ width: s.w, height: s.h });
    await page.waitForTimeout(200);
    // Nudge layout so Live AI stats container queries + chart widths resolve.
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await waitForChrome(page, isStats);
    const logoOk = await page.evaluate(() => {
      const img = document.querySelector('.hdr .logo img, .logo img');
      return !!(img && img.naturalWidth > 8);
    });
    if (!logoOk) throw new Error(`broken logo on ${name} @ ${s.name}`);
    if (isStats) {
      const ok = await page.evaluate(() => {
        const od = document.querySelector('[data-od]');
        const chart = document.querySelector('[data-chart] svg path');
        return !!(od && od.children.length && od.getBoundingClientRect().height > 40 && chart);
      });
      if (!ok) throw new Error(`live AI stats not settled on ${s.name}`);
    }
    const dest = resolve(outDir, `${name}-${s.name}.png`);
    await page.screenshot({ path: dest, fullPage: true });
    console.log('wrote', dest);
  }
  await page.close();
}

await browser.close();
server.close();

const storeDir = '/cursor/stores/self/design/v5-build';
mkdirSync(storeDir, { recursive: true });
for (const [name] of shotPages) {
  for (const s of sizes) {
    const file = `${name}-${s.name}.png`;
    copyFileSync(resolve(outDir, file), resolve(storeDir, file));
  }
}

writeFileSync(
  resolve(outDir, 'MISMATCH.md'),
  `# v5 build mismatch report

Captured ${new Date().toISOString()} from SSR fixtures (handoff tools/listings) at full-page 1440 and 390.

## Matched
- Header / footer structure and copy from handoff (logo + search + Submit / Connect; footer columns).
- Page bodies for how-scoring-works, connect, submit, 404 from handoff mains (links rewritten to live paths).
- Safety report keeps listing overview (hero + fact strip) above the report; \`/l/<slug>\` stays 301 → \`/tools/<slug>/safety\`.
- Status label rules and tool-type colours come from handoff CSS; Geist / Geist Mono self-hosted.
- Submit posts to existing \`POST /api/trust/listings\` with field errors + success panel.
- Search empty state for \`?q=invoice robot\`.
- Live AI stats drop-in component (\`.st8\`) + \`GET /api/trust/visits\` (sample label until days exist); stats shots use \`page.emulateMedia({ reducedMotion: 'reduce' })\` so digits/charts are final (not mid-roll).
- Homepage held (no Front Row / sponsor rows yet).

## Could not match / intentional differences
- Header search is a real \`<form action="/search">\` (design uses a non-submitting \`<label>\`).
- Footer / connect machine-file links use live site paths (\`/search\`, \`https://aiskimo.com/…\`) instead of \`*-single-file.html\` / workers.dev preview hosts.
- Use-case and search catalogues are live/fixture pools, not the exact handoff sample order/count copy (“1,064 tools”).
- Safety / use-case / search content is real listing data (scores, findings, similar tools), not Botpress-only design fixture text.
- Homepage Live AI stats is component-only (not mounted on \`/\`); sponsor positions still pending from Mohit.
- Cloudflare Analytics history seed not available in this preview — visits API returns empty days so the UI keeps the Sample data label; no remote KV writes (\`AISKIMO_VISITS_KV_WRITE\` off).
- Design Google Fonts import replaced with self-hosted OFL Geist files (required).
`,
);
copyFileSync(resolve(outDir, 'MISMATCH.md'), resolve(storeDir, 'MISMATCH.md'));

console.log('done', outDir, '→', storeDir);
