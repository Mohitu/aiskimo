/**
 * Side-by-side composites: design v4 pages vs SSR at 1440 and 390.
 * Writes to /cursor/stores/self/design/v4-compare/.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const storeCompare = '/cursor/stores/self/design/v4-compare';
const designDir = '/cursor/stores/self/design/v4';
const designGrok = '/cursor/stores/self/design/v4-grok';
const toolsJson = resolve(designGrok, 'tools.json');
const listingsJson = resolve(designGrok, 'listings.json');

mkdirSync(storeCompare, { recursive: true });
mkdirSync(resolve(root, 'public/design-v4-compare'), { recursive: true });

const {
  renderListing,
  renderUseTag,
  renderMethodology,
  renderSubmit,
  renderConnect,
  renderSearch,
  renderNotFound,
} = await import('../src/ssr/pages.ts');
const { AISKIMO_UI_JS } = await import('../src/ssr/clientUi.ts');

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

function toolToListing(t, longByName = new Map()) {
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
    const evidence =
      status === 'unknown'
        ? { incomplete: true }
        : meta.id === 'maintenance'
          ? { ok: true, pushedAt: '2026-12-29T12:00:00.000Z', source: 'github' }
          : { ok: true };
    checks.push({
      id: meta.id,
      pillar: meta.pillar,
      status: status === 'unknown' ? 'skip' : status,
      summary: reason,
      evidence,
      points: status === 'unknown' ? 0 : points,
      maxPoints,
      scoringNote: '',
    });
  }
  const isBotpress = slug === 'botpress';
  const shortDesc = t.description || t.d || '';
  const longDesc = longByName.get(t.name || t.n) || '';
  const description =
    longDesc.length > shortDesc.length ? longDesc : shortDesc || longDesc;
  const categories = isBotpress ? ['agent', 'coding', 'open-source'] : cat;
  const cov = t.coverage ?? t.cov ?? 80;
  const limited = cov < 60 || t.security == null || t.security === 'n/a';
  return {
    id: slug,
    slug,
    name: t.name || t.n,
    description,
    url: isBotpress ? 'https://botpress.com' : `https://example.com/${slug}`,
    githubUrl: isBotpress ? 'https://github.com/botpress/botpress' : undefined,
    kind: cat[0] === 'mcp' ? 'mcp_server' : cat[0] === 'agent' ? 'agent' : 'tool',
    categories,
    builtWith: [],
    submittedBy: 'preview',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-12-31T00:00:00Z',
    host: isBotpress ? 'botpress.com' : 'example.com',
    trust: {
      label: limited ? 'insufficient_evidence' : 'strong',
      labelText: limited ? 'Limited evidence' : 'Strong',
      checkedAt: '2026-12-31T00:00:00.000Z',
      coverage: cov,
      security: {
        score:
          t.security === 'n/a' || t.security == null
            ? t.sec === 'n/a' || t.sec == null
              ? null
              : Number(t.sec)
            : Number(t.security),
        band: 'strong',
        summary: '',
        points: 0,
        maxPoints: 0,
        coverage: 0,
      },
      trust: {
        score: t.trust ?? t.s,
        band: 'strong',
        summary: '',
        points: 0,
        maxPoints: 0,
        coverage: cov,
      },
      checks,
      limitations: [],
    },
  };
}

const tools = JSON.parse(readFileSync(toolsJson, 'utf8'));
const longByName = new Map();
if (existsSync(listingsJson)) {
  for (const row of JSON.parse(readFileSync(listingsJson, 'utf8'))) {
    if (row?.name && row?.description) longByName.set(row.name, row.description);
  }
}
const listings = tools.map((t) => toolToListing(t, longByName));
const botpress = listings.find((l) => l.slug === 'botpress') || listings[0];
if (!botpress) throw new Error('No listings in tools.json');

const PORT = 8774;
const ORIGIN = `http://127.0.0.1:${PORT}`;

const pages = {
  listing: {
    design: 'listing.html',
    path: `/l/${botpress.slug}`,
    html: () => renderListing(ORIGIN, botpress, listings),
  },
  'use-case': {
    design: 'use-case.html',
    path: '/use/programming',
    html: () =>
      renderUseTag(ORIGIN, 'programming', listings.slice(0, 27), {
        page: 1,
        total: Math.max(listings.length, 27),
      }),
  },
  'how-scoring-works': {
    design: 'how-scoring-works.html',
    path: '/methodology',
    html: () => renderMethodology(ORIGIN),
  },
  submit: {
    design: 'submit.html',
    path: '/submit',
    html: () => renderSubmit(ORIGIN),
  },
  connect: {
    design: 'connect.html',
    path: '/connect',
    html: () => renderConnect(ORIGIN),
  },
  search: {
    design: 'search.html',
    path: '/search?q=memory',
    html: () => renderSearch(ORIGIN, listings, { query: 'memory' }),
  },
  'search-empty': {
    design: 'search.html',
    path: '/search?q=zzzz-no-match',
    html: () => renderSearch(ORIGIN, [], { query: 'zzzz-no-match' }),
    designQuery: '?q=zzzz-no-match',
  },
  '404': {
    design: '404.html',
    path: '/this-page-does-not-exist',
    html: () => renderNotFound(ORIGIN, '/this-page-does-not-exist'),
  },
};

const htmlCache = Object.fromEntries(
  Object.entries(pages).map(([k, v]) => [k, v.html()]),
);

const mime = {
  '.woff2': 'font/woff2',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.html': 'text/html',
  '.webp': 'image/webp',
};

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', ORIGIN);
  for (const [key, meta] of Object.entries(pages)) {
    const p = new URL(meta.path, ORIGIN);
    if (url.pathname === p.pathname && url.search === p.search) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(htmlCache[key]);
      return;
    }
  }
  if (url.pathname === '/aiskimo-ui.js') {
    res.writeHead(200, { 'content-type': 'application/javascript' });
    res.end(AISKIMO_UI_JS);
    return;
  }
  if (url.pathname === '/aiskimo-pages.js') {
    res.writeHead(200, { 'content-type': 'application/javascript' });
    res.end(readFileSync(resolve(root, 'public/aiskimo-pages.js')));
    return;
  }
  if (url.pathname === '/aiskimo-nav.js') {
    res.writeHead(200, { 'content-type': 'application/javascript' });
    res.end(readFileSync(resolve(root, 'public/aiskimo-nav.js')));
    return;
  }
  let file = resolve(root, 'public', url.pathname.slice(1));
  if (url.pathname.startsWith('/fonts/')) file = resolve(root, 'public/fonts', url.pathname.slice(7));
  if (url.pathname === '/aiskimo-logo.png') file = resolve(root, 'public/aiskimo-logo.png');
  if (url.pathname.startsWith('/design-v4/')) {
    file = resolve(designDir, url.pathname.slice('/design-v4/'.length));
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
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
});

async function shot(page, w, h, path) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(600);
  await page.evaluate('document.fonts.ready');
  await page.waitForTimeout(300);
  await page.screenshot({ path, fullPage: false });
}

async function composite(leftPath, rightPath, outName, label) {
  const out = resolve(storeCompare, outName);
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
      '18',
      '(',
      leftPath,
      '-gravity',
      'north',
      '-splice',
      '0x40',
      '-annotate',
      '+16+10',
      `Design v4 — ${label}`,
      ')',
      '(',
      rightPath,
      '-gravity',
      'north',
      '-splice',
      '0x40',
      '-annotate',
      '+16+10',
      `SSR — ${label}`,
      ')',
      '+append',
      '-bordercolor',
      '#0f141c',
      '-border',
      '20',
      out,
    ],
    { encoding: 'utf8' },
  );
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    throw new Error(`convert failed for ${outName}`);
  }
  copyFileSync(out, resolve(root, 'public/design-v4-compare', outName));
  console.log('wrote', out);
}

const sizes = [
  { name: '1440', w: 1440, h: 900 },
  { name: '390', w: 390, h: 844 },
];

const context = await browser.newContext();

for (const [key, meta] of Object.entries(pages)) {
  const designPage = await context.newPage();
  const ssrPage = await context.newPage();
  const designFile = resolve(designDir, meta.design);
  const designUrl = pathToFileURL(designFile).href + (meta.designQuery || '');
  await designPage.goto(designUrl, { waitUntil: 'networkidle' });
  await ssrPage.goto(`${ORIGIN}${meta.path}`, { waitUntil: 'networkidle' });
  for (const s of sizes) {
    const dPath = resolve(storeCompare, `design-${key}-${s.name}.png`);
    const oPath = resolve(storeCompare, `ours-${key}-${s.name}.png`);
    await shot(designPage, s.w, s.h, dPath);
    await shot(ssrPage, s.w, s.h, oPath);
    await composite(dPath, oPath, `composite-${key}-${s.name}.png`, `${key} ${s.name}`);
  }
  writeFileSync(resolve(storeCompare, `${key}.ssr.html`), htmlCache[key]);
  await designPage.close();
  await ssrPage.close();
}

const notes = `# v4 design vs SSR composites

Pages: listing, use-case, how-scoring-works, submit, connect, search, search-empty, 404.
Viewports: 1440×900 and 390×844.

Allowed differences: live data, internal links (/l/, /use/, /directory, /connect), form endpoints, SEO markup (meta, JSON-LD, h1), no em dashes.

Known unmatched:
- Design search.html / use-case.html ship static fixture catalogues; SSR uses live/pooled listings.
- Design Directory CTA points at search.html; we keep /directory.
- Use-case client page jump (design pages.js hardcodes 1,064 tools) vs SSR paginationNav.
- Logo assets unchanged (held for a later commit).
`;
writeFileSync(resolve(storeCompare, 'NOTES.md'), notes);

await browser.close();
server.close();
console.log('done', storeCompare);
