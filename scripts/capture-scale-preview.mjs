/**
 * Capture scale-page screenshots at 1440 and 390 into design/scale-preview.
 * Prefers a read-only production listings snapshot (aiskimo.com), falls back to
 * local DB / preview-tools, then screenshots via Playwright with live asset origin.
 *
 *   node scripts/capture-scale-preview.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDirs = [
  '/cursor/stores/self/design/scale-preview',
  '/opt/cursor/artifacts/scale-preview',
];
const htmlDir = path.join(os.tmpdir(), 'aiskimo-scale-preview-html');
const prodSnapshotPath = '/tmp/aiskimo-listings.json';
const origin = 'https://aiskimo.com';

async function loadTs(rel) {
  const abs = path.join(root, rel);
  try {
    return await import(pathToFileURL(abs).href);
  } catch {
    require('tsx/cjs/api').register();
    return require(abs);
  }
}

function asListing(raw) {
  return {
    id: raw.id || `prod-${raw.slug}`,
    slug: raw.slug,
    name: raw.name,
    description: raw.description || '',
    url: raw.url,
    kind: raw.kind || 'saas',
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    githubUrl: raw.githubUrl || undefined,
    builtWith: Array.isArray(raw.builtWith) ? raw.builtWith : [],
    submittedBy: raw.submittedBy || 'production',
    status: raw.status || 'published',
    host: raw.host || undefined,
    createdAt: raw.createdAt || '2026-01-01T00:00:00.000Z',
    updatedAt: raw.updatedAt || raw.trust?.checkedAt || '2026-01-01T00:00:00.000Z',
    trust: raw.trust || null,
  };
}

async function loadProductionListings() {
  if (!fs.existsSync(prodSnapshotPath) || fs.statSync(prodSnapshotPath).size < 1000) {
    const res = await fetch(`${origin}/api/trust/listings.json`);
    if (!res.ok) throw new Error(`listings.json HTTP ${res.status}`);
    const json = await res.json();
    fs.writeFileSync(prodSnapshotPath, JSON.stringify(json));
  }
  const json = JSON.parse(fs.readFileSync(prodSnapshotPath, 'utf8'));
  const rows = Array.isArray(json.listings) ? json.listings : [];
  return rows.map(asListing).filter((l) => l.slug && l.status === 'published');
}

async function loadDbListings() {
  const { createPgSql } = await loadTs('src/db/pgClient.ts');
  const repo = await loadTs('src/db/listingsRepo.ts');
  const sql = createPgSql();
  try {
    return await repo.listPublished(sql, 5000);
  } catch {
    return [];
  } finally {
    await sql.end().catch(() => undefined);
  }
}

function runImportDryRun() {
  const logPath = '/tmp/import-dry-run-capture.log';
  if (fs.existsSync('/tmp/import-dry-run.log')) {
    const existing = fs.readFileSync('/tmp/import-dry-run.log', 'utf8');
    if (/Deduped to \d+|Prepared \d+ validated/.test(existing) || /EXIT:/.test(existing)) {
      return parseDryRunLog(existing);
    }
  }
  const r = spawnSync(
    'npx',
    ['tsx', 'scripts/import-listings.ts', '--dry-run', '--limit', '5000'],
    { cwd: root, encoding: 'utf8', timeout: 180_000, env: process.env },
  );
  const text = `${r.stdout || ''}\n${r.stderr || ''}`;
  fs.writeFileSync(logPath, text);
  return parseDryRunLog(text);
}

function parseDryRunLog(text) {
  const mcp = Number((text.match(/mcp-registry raw=(\d+)/) || [])[1] || 0);
  const github = Number((text.match(/github-topic raw=(\d+)/) || [])[1] || 0);
  const deduped = Number(
    (text.match(/Deduped to (\d+)/) || text.match(/Prepared (\d+) validated/) || [])[1] || 0,
  );
  const samples = [...text.matchAll(/^\s+- \[([^\]]+)\] (.+?) → (\S+)/gm)].map((m) => ({
    sourceId: m[1],
    name: m[2],
    url: m[3],
  }));
  return { mcpRaw: mcp, githubRaw: github, deduped, samples: samples.slice(0, 12), ok: deduped > 0 };
}

function githubKey(url) {
  if (!url) return '';
  return String(url)
    .toLowerCase()
    .replace(/\/+$/, '')
    .replace(/^https?:\/\/(www\.)?github\.com\//, '');
}

function estimateNewFromDryRun(prod, dryRun) {
  // Dry-run log only prints first 30; re-run is expensive. Prefer source counts
  // and overlap estimate from sample + known prod github/urls when available.
  const prodGithub = new Set(
    prod.map((l) => githubKey(l.githubUrl)).filter(Boolean),
  );
  const prodUrls = new Set(prod.map((l) => String(l.url || '').toLowerCase().replace(/\/+$/, '')));
  let sampleOverlap = 0;
  for (const s of dryRun.samples || []) {
    const g = githubKey(s.url.includes('github.com') ? s.url : '');
    const u = String(s.url || '').toLowerCase().replace(/\/+$/, '');
    if ((g && prodGithub.has(g)) || (u && prodUrls.has(u))) sampleOverlap += 1;
  }
  const sampleN = (dryRun.samples || []).length || 1;
  const overlapRate = sampleOverlap / sampleN;
  const estimatedNew = Math.max(0, Math.round(dryRun.deduped * (1 - overlapRate)));
  return { sampleOverlap, sampleN, overlapRate, estimatedNew };
}

const { LISTING_CATEGORIES } = await loadTs('src/domain/listings/types.ts');
const pages = await loadTs('src/ssr/pages.ts');
const {
  countScalePages,
  isIsSafeIndexable,
  isCategoryPermissionsIndexable,
  PERMISSION_TAGS,
  isSafePath,
  comparePath,
  categoryPermissionsPath,
  permissionTagPath,
  permissionTagsForListing,
  listingsForPermissionTag,
} = await loadTs('src/domain/listings/scalePages.ts');
const { findAlternatives } = await loadTs('src/domain/listings/alternatives.ts');

let source = 'production';
let pool = [];
try {
  pool = await loadProductionListings();
  if (pool.length < 100) throw new Error(`production snapshot too small: ${pool.length}`);
} catch (err) {
  console.warn('production snapshot failed, trying DB', err?.message || err);
  source = 'database';
  pool = await loadDbListings();
}

if (pool.length < 8) {
  throw new Error(`Need a realistic listing pool for screenshots; got ${pool.length}`);
}

const ranked = [...pool].sort(
  (a, b) => (b.trust?.security?.score ?? -1) - (a.trust?.security?.score ?? -1),
);
const subject =
  ranked.find((l) => isIsSafeIndexable(l) && (l.slug === 'e2b' || l.slug === 'botpress')) ||
  ranked.find((l) => isIsSafeIndexable(l)) ||
  ranked[0];
const peers = findAlternatives(subject, pool, 8).filter((p) => p.slug !== subject.slug);
const comparePeer = peers[0] || ranked.find((l) => l.slug !== subject.slug);
const shellTag =
  PERMISSION_TAGS.find((t) => listingsForPermissionTag(pool, t).length >= 5) || 'shell';
const permCategory =
  [...LISTING_CATEGORIES].find((c) => isCategoryPermissionsIndexable(c, pool)) || 'mcp';

const prodCounts = countScalePages(pool, [...LISTING_CATEGORIES]);
const dbListings = source === 'database' ? pool : await loadDbListings();
const dbCounts = countScalePages(dbListings, [...LISTING_CATEGORIES]);

let dryRun = { mcpRaw: 0, githubRaw: 0, deduped: 0, samples: [], ok: false };
let overlap = { sampleOverlap: 0, sampleN: 0, overlapRate: 0, estimatedNew: 0, alreadyInProduction: 0 };
if (fs.existsSync('/tmp/ingest-overlap.json')) {
  const exact = JSON.parse(fs.readFileSync('/tmp/ingest-overlap.json', 'utf8'));
  dryRun = {
    mcpRaw: exact.mcpRaw || 0,
    githubRaw: exact.githubRaw || 0,
    deduped: exact.deduped || 0,
    samples: [],
    ok: true,
  };
  overlap = {
    sampleOverlap: exact.alreadyInProduction || 0,
    sampleN: exact.deduped || 0,
    overlapRate: exact.deduped ? exact.alreadyInProduction / exact.deduped : 0,
    estimatedNew: exact.newVsProduction || 0,
    alreadyInProduction: exact.alreadyInProduction || 0,
  };
} else {
  try {
    dryRun = runImportDryRun();
  } catch (err) {
    console.warn('import dry-run failed', err?.message || err);
    if (fs.existsSync('/tmp/import-dry-run.log')) {
      dryRun = parseDryRunLog(fs.readFileSync('/tmp/import-dry-run.log', 'utf8'));
    }
  }
  overlap = estimateNewFromDryRun(pool, dryRun);
}
// New imports publish as Not checked, so thin-page rule indexes 0 of them until rescored.
const projectedPublished = pool.length + overlap.estimatedNew;
const projectedIndexable = {
  ...prodCounts,
  note: 'New ingest candidates are Not checked until rescan, so indexable scale pages stay at production counts after the thin-page rule.',
};

const homePool = ranked.slice(0, 48);
const shots = [
  { name: 'is-safe', path: isSafePath(subject.slug), html: pages.renderIsSafePage(origin, subject, pool) },
  {
    name: 'compare',
    path: comparePath(subject.slug, comparePeer.slug),
    html: pages.renderComparePage(origin, subject, comparePeer, pool),
  },
  {
    name: 'alternatives',
    path: `/alternatives/${subject.slug}`,
    html: pages.renderAlternatives(origin, subject, pool),
  },
  {
    name: 'category-permissions',
    path: categoryPermissionsPath(permCategory),
    html: pages.renderCategoryPermissionsPage(origin, permCategory, pool),
  },
  {
    name: 'permission-tag',
    path: permissionTagPath(shellTag),
    html: pages.renderPermissionTagPage(origin, shellTag, pool),
  },
  {
    name: 'home',
    path: '/',
    html: pages.renderHome(origin, homePool, { totalPublished: pool.length }),
  },
];

fs.mkdirSync(htmlDir, { recursive: true });
for (const dir of outDirs) fs.mkdirSync(dir, { recursive: true });
for (const shot of shots) {
  fs.writeFileSync(path.join(htmlDir, `${shot.name}.html`), shot.html);
}

const widths = [1440, 390];
const results = [];
const browser = await chromium.launch({
  executablePath: '/opt/google/chrome/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

try {
  for (const shot of shots) {
    for (const w of widths) {
      const context = await browser.newContext({
        viewport: { width: w, height: 900 },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      const targetUrl = `${origin}${shot.path}`;
      await page.route('**/*', async (route) => {
        const req = route.request();
        const url = req.url();
        if (url === targetUrl || url === `${targetUrl}/` || (shot.path === '/' && (url === origin || url === `${origin}/`))) {
          await route.fulfill({
            status: 200,
            contentType: 'text/html; charset=utf-8',
            body: shot.html,
          });
          return;
        }
        await route.continue();
      });
      await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60_000 });
      // Let Geist and mosaic paints settle.
      await page.waitForTimeout(400);
      const file = `${shot.name}-${w}.png`;
      for (const dir of outDirs) {
        const out = path.join(dir, file);
        await page.screenshot({ path: out, fullPage: false });
        results.push({
          file,
          dir,
          ok: fs.existsSync(out) && fs.statSync(out).size > 1000,
          bytes: fs.existsSync(out) ? fs.statSync(out).size : 0,
        });
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}

const report = {
  capturedAt: new Date().toISOString(),
  source,
  productionPublished: pool.length,
  dbPublished: dbListings.length,
  dbCounts,
  productionCounts: prodCounts,
  projected: {
    productionPublished: pool.length,
    ingestDryRun: {
      mcpRegistryRaw: dryRun.mcpRaw,
      githubTopicRaw: dryRun.githubRaw,
      dedupedCandidates: dryRun.deduped,
      alreadyInProduction: overlap.alreadyInProduction ?? overlap.sampleOverlap,
      estimatedNewVsProduction: overlap.estimatedNew,
      overlapRate: Number(overlap.overlapRate.toFixed(3)),
      wroteNothing: true,
    },
    projectedPublishedAfterIngest: projectedPublished,
    indexableAfterThinPageRule: projectedIndexable,
  },
  samplePaths: {
    isSafe: isSafePath(subject.slug),
    compare: comparePath(subject.slug, comparePeer.slug),
    alternatives: `/alternatives/${subject.slug}`,
    categoryPermissions: categoryPermissionsPath(permCategory),
    permissionTag: permissionTagPath(shellTag),
  },
  subjects: {
    listing: subject.slug,
    compareWith: comparePeer.slug,
    permissionTag: shellTag,
    permissionCategory: permCategory,
    permissionTagsOnSubject: permissionTagsForListing(subject),
  },
  shots: results.filter((r) => r.dir.startsWith('/opt/cursor')),
};

for (const dir of outDirs) {
  fs.writeFileSync(path.join(dir, 'counts.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    `<!doctype html><meta charset=utf-8><title>Scale preview</title>
<style>body{font:14px/1.45 ui-sans-serif,system-ui;margin:2rem;background:#0b1220;color:#e8eefc}a{color:#9ecbff}img{max-width:100%;border:1px solid #243049;margin:.5rem 0 1.5rem;border-radius:8px}h1{font-size:1.4rem}pre{background:#121a2b;padding:1rem;border-radius:8px;overflow:auto}</style>
<h1>AIskimo scale preview</h1>
<p>Source: ${source}. Production published: ${pool.length}.</p>
<h2>Production indexable counts (thin-page rule)</h2>
<pre>${JSON.stringify(prodCounts, null, 2)}</pre>
<h2>Projected after ingest dry-run (no writes)</h2>
<pre>${JSON.stringify(report.projected, null, 2)}</pre>
${shots
  .map(
    (s) =>
      `<h2>${s.name}</h2>` +
      widths
        .map((w) => `<p>${w}px</p><img src="${s.name}-${w}.png" alt="${s.name} ${w}">`)
        .join(''),
  )
  .join('\n')}
`,
  );
}

console.log(JSON.stringify(report, null, 2));
if (!report.shots.every((s) => s.ok)) process.exit(1);
