/**
 * Side-by-side composites: design v3 safety-report.html vs SSR /tools/<slug>/safety.
 * Outputs to /cursor/stores/self/design/v3-compare/ and public/design-v3-compare/.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const storeCompare = '/cursor/stores/self/design/v3-compare';
const designSafety = '/cursor/stores/self/design/v3/safety-report.html';
const designDir = '/cursor/stores/self/design/v3';
const toolsJson = '/cursor/stores/self/design/v3-grok/tools.json';

mkdirSync(storeCompare, { recursive: true });
mkdirSync(resolve(root, 'public/design-v3-compare'), { recursive: true });

const { renderSafetyPage, renderHome } = await import('../src/ssr/pages.ts');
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

/** Evidence + copy from design safety-report.html for Botpress visual parity. */
const BOTPRESS_ENRICH = {
  vuln: {
    summary: 'No published GitHub security advisories were returned.',
    evidence: { advisories: 0 },
    points: 25,
  },
  auth: {
    summary: 'The page appears to require or offer account sign-in.',
    evidence: { matched: 'sign in, log in, sso' },
    points: 20,
  },
  perm: {
    summary: 'The README could not be read, so permission claims were not assessed.',
    evidence: { repository: 'botpress/botpress', incomplete: true },
    points: 0,
  },
  tls: {
    summary: 'Reached over HTTPS, and HTTP redirects to HTTPS.',
    evidence: {
      address: 'https://github.com/botpress/botpress',
      response: 200,
      reachable: true,
      httpRedirectsToHttps: true,
    },
    points: 10,
  },
  maint: {
    summary: 'Last push was 1 day before the check.',
    evidence: { source: 'GitHub', lastPush: '29 Dec 2026', archived: false },
    points: 10,
  },
  dep: {
    summary: 'Lockfile present, and at least one GitHub release.',
    evidence: { repository: 'botpress/botpress', lockfile: 'pnpm-lock.yaml', hasRelease: true },
    points: 10,
  },
  web: {
    summary: '5 of 6 security headers found, including HSTS.',
    evidence: {
      found:
        'strict-transport-security, content-security-policy, x-content-type-options, x-frame-options, referrer-policy',
      missing: 'permissions-policy',
    },
    points: 5,
  },
  pub: {
    summary: 'Publisher and identity signals found.',
    evidence: { signals: 'about, team, contact, github-link' },
    points: 20,
  },
  train: {
    summary: 'The privacy page never mentions model training, so this is unknown.',
    evidence: {
      mentionsTraining: false,
      optOutFound: true,
      thirdPartyHosts: 'github.githubassets.com',
      incomplete: true,
    },
    points: 0,
  },
  data: {
    summary: 'Only 2/3 of collection, retention and deletion are explained.',
    attention: 'The privacy policy does not say how long data is kept.',
    evidence: {
      href: 'https://docs.github.com/site-policy/privacy-policies/github-privacy-statement',
      hasCollection: true,
      hasRetention: false,
      hasDeletion: true,
    },
    points: 10,
  },
  priv: {
    summary: 'Privacy policy link or page found.',
    evidence: {
      href: 'https://docs.github.com/site-policy/privacy-policies/github-privacy-statement',
      probedUrl: 'https://github.com/privacy',
      linkOnHomepage: true,
    },
    points: 15,
  },
  disc: {
    summary: 'security.txt found, with contact and disclosure details.',
    evidence: {
      file: '/.well-known/security.txt',
      response: 200,
      contactListed: 'https://hackerone.com/github',
      disclosureProcess: true,
    },
    points: 15,
  },
  own: {
    summary: 'Changelog, legal page, public repo and established domain found.',
    evidence: {
      signals: 'changelog, about-or-legal, public-repo, established-domain',
      domainAgeDays: 7022,
    },
    points: 10,
  },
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

function toolToListing(t, enrich = false) {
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
    const en = enrich && BOTPRESS_ENRICH[k] ? BOTPRESS_ENRICH[k] : null;
    const status = st === 'pass' || st === 'warn' || st === 'fail' ? st : 'unknown';
    const maxPoints = meta.max;
    const points =
      en?.points ??
      (status === 'pass' ? maxPoints : status === 'warn' ? Math.round(maxPoints / 2) : 0);
    checks.push({
      id: meta.id,
      pillar: meta.pillar,
      status: status === 'unknown' ? 'skip' : status,
      summary: en?.summary || reason,
      evidence: en?.evidence || (status === 'unknown' ? { incomplete: true } : { ok: true }),
      points: status === 'unknown' ? 0 : points,
      maxPoints,
      scoringNote: '',
    });
  }
  const isBotpress = slug === 'botpress';
  return {
    id: slug,
    slug,
    name: t.name || t.n,
    description: t.description || t.d || '',
    url: isBotpress ? 'https://botpress.com' : `https://example.com/${slug}`,
    githubUrl: isBotpress ? 'https://github.com/botpress/botpress' : undefined,
    kind: cat[0] === 'mcp' ? 'mcp_server' : cat[0] === 'agent' ? 'agent' : 'tool',
    categories: cat,
    builtWith: [],
    submittedBy: 'preview',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-12-31T00:00:00Z',
    host: isBotpress ? 'botpress.com' : 'example.com',
    trust: {
      label: (t.coverage ?? t.cov ?? 100) < 60 ? 'limited_evidence' : 'strong',
      labelText: (t.coverage ?? t.cov ?? 100) < 60 ? 'Limited evidence' : 'Strong',
      checkedAt: '2026-12-31T00:00:00.000Z',
      coverage: t.coverage ?? t.cov ?? undefined,
      security: {
        score: t.security === 'n/a' || t.security == null ? (t.sec === 'n/a' || t.sec == null ? null : Number(t.sec)) : Number(t.security),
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
        coverage: t.coverage ?? t.cov ?? 0,
      },
      checks,
      limitations: [],
    },
  };
}

const tools = JSON.parse(readFileSync(toolsJson, 'utf8'));
const listings = tools.map((t) => toolToListing(t, t.name === 'Botpress'));
const botpress = listings.find((l) => l.slug === 'botpress');
if (!botpress) throw new Error('Botpress missing from tools.json');

// Attention widget prefers a shorter design sentence for Botpress
const dataCheck = botpress.trust.checks.find((c) => c.id === 'data_retention');
if (dataCheck && BOTPRESS_ENRICH.data.attention) {
  // Keep detail summary; store attention copy on a side channel via summary override for widget only
  // Renderer uses summary for both — set summary to attention for widget visual match in composites,
  // detail panel uses same text. Design uses different strings; note as mismatch unless we split.
  dataCheck.summary = BOTPRESS_ENRICH.data.summary;
}

const PORT = 8767;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const safetyHtml = renderSafetyPage(ORIGIN, botpress, listings);
const homeHtml = renderHome(ORIGIN, listings, { totalPublished: 1167 });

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
    res.end(homeHtml);
    return;
  }
  if (url.pathname === `/tools/${botpress.slug}/safety`) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(safetyHtml);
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
  if (url.pathname.startsWith('/design-v3/')) {
    file = resolve(designDir, url.pathname.slice('/design-v3/'.length));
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
  ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => existsSync(p)) ||
  undefined;
const browser = await chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
});

async function shot(page, w, h, path) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(500);
  await page.evaluate('document.fonts.ready');
  await page.waitForTimeout(300);
  await page.screenshot({ path, fullPage: false });
}

const context = await browser.newContext();
const designPage = await context.newPage();
const ssrPage = await context.newPage();

const designUrl = pathToFileURL(designSafety).href;
await designPage.goto(designUrl, { waitUntil: 'networkidle' });
await ssrPage.goto(`${ORIGIN}/tools/${botpress.slug}/safety`, { waitUntil: 'networkidle' });

const sizes = [
  { name: '1440', w: 1440, h: 900 },
  { name: '390', w: 390, h: 844 },
];

for (const s of sizes) {
  await shot(designPage, s.w, s.h, resolve(storeCompare, `design-safety-${s.name}.png`));
  await shot(ssrPage, s.w, s.h, resolve(storeCompare, `ours-safety-${s.name}.png`));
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
      '20',
      '(',
      leftPath,
      '-gravity',
      'north',
      '-splice',
      '0x40',
      '-annotate',
      '+20+12',
      `Design v3 — ${label}`,
      ')',
      '(',
      rightPath,
      '-gravity',
      'north',
      '-splice',
      '0x40',
      '-annotate',
      '+20+12',
      `SSR safety — ${label}`,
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
  copyFileSync(out, resolve(root, 'public/design-v3-compare', outName));
  console.log('wrote', out);
}

await composite(
  resolve(storeCompare, 'design-safety-1440.png'),
  resolve(storeCompare, 'ours-safety-1440.png'),
  'composite-safety-1440.png',
  'safety 1440',
);
await composite(
  resolve(storeCompare, 'design-safety-390.png'),
  resolve(storeCompare, 'ours-safety-390.png'),
  'composite-safety-390.png',
  'safety 390',
);

writeFileSync(resolve(storeCompare, 'botpress-safety.ssr.html'), safetyHtml);

await browser.close();
server.close();
console.log('done', storeCompare);
