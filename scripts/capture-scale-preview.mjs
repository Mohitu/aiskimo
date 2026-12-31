/**
 * Capture scale-page screenshots at 1440 and 390 into design/scale-preview.
 * Renders HTML via SSR helpers (scored fixtures when DB is thin), then Chrome
 * screenshots file:// URLs with a private user-data-dir + timeout.
 *
 *   node scripts/capture-scale-preview.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDirs = [
  '/cursor/stores/self/design/scale-preview',
  '/opt/cursor/artifacts/scale-preview',
];
const htmlDir = path.join(os.tmpdir(), 'aiskimo-scale-preview-html');
const chromeProfile = path.join(os.tmpdir(), 'aiskimo-scale-chrome-profile');

async function loadTs(rel) {
  const abs = path.join(root, rel);
  try {
    return await import(pathToFileURL(abs).href);
  } catch {
    require('tsx/cjs/api').register();
    return require(abs);
  }
}

const { createPgSql } = await loadTs('src/db/pgClient.ts');
const repo = await loadTs('src/db/listingsRepo.ts');
const { LISTING_CATEGORIES } = await loadTs('src/domain/listings/types.ts');
const { emptyReport } = await loadTs('src/domain/trust/aggregate.ts');
const pages = await loadTs('src/ssr/pages.ts');
const {
  countScalePages,
  isIsSafeIndexable,
  buildComparePairs,
  isPermissionTagIndexable,
  isCategoryPermissionsIndexable,
  PERMISSION_TAGS,
  isSafePath,
  comparePath,
  categoryPermissionsPath,
  permissionTagPath,
  permissionTagsForListing,
} = await loadTs('src/domain/listings/scalePages.ts');

function scored(slug, name, label, score, cats = ['mcp']) {
  const report = {
    ...emptyReport('2026-12-31T12:00:00.000Z'),
    label,
    labelText:
      label === 'strong'
        ? 'Strong'
        : label === 'good'
          ? 'Good'
          : label === 'caution'
            ? 'Caution'
            : label,
    coverage: 82,
    security: { ...emptyReport().security, score, band: 'mid', summary: 'Fixture security' },
    trust: { ...emptyReport().trust, score: score - 5, band: 'mid', summary: 'Fixture trust' },
    checkedAt: '2026-12-31T12:00:00.000Z',
    lastChangedAt: '2026-12-31T12:00:00.000Z',
    checks: [
      {
        id: 'https',
        pillar: 'security',
        title: 'HTTPS',
        status: 'pass',
        summary: 'Serves HTTPS',
        evidence: {},
        points: 10,
        maxPoints: 10,
        scoringNote: 'pass',
      },
      {
        id: 'auth',
        pillar: 'security',
        title: 'Auth',
        status: 'pass',
        summary: 'Login documented',
        evidence: {},
        points: 10,
        maxPoints: 10,
        scoringNote: 'pass',
      },
      {
        id: 'permissions',
        pillar: 'security',
        title: 'Permissions',
        status: 'warn',
        summary: 'Requests shell and filesystem tools',
        evidence: { risky: ['shell', 'filesystem'], toolNames: ['run_command', 'write_file'] },
        points: 5,
        maxPoints: 15,
        scoringNote: 'warn',
      },
      {
        id: 'privacy',
        pillar: 'trust',
        title: 'Privacy',
        status: 'pass',
        summary: 'Privacy page present',
        evidence: {},
        points: 10,
        maxPoints: 10,
        scoringNote: 'pass',
      },
      {
        id: 'known_vulnerabilities',
        pillar: 'security',
        title: 'Advisories',
        status: 'pass',
        summary: 'No open critical advisories in window',
        evidence: {},
        points: 15,
        maxPoints: 15,
        scoringNote: 'pass',
      },
    ],
  };
  return {
    id: `fix-${slug}`,
    slug,
    name,
    description: `${name} fixture used for scale preview screenshots and page counts.`,
    url: `https://example.com/${slug}`,
    kind: 'mcp_server',
    categories: cats,
    builtWith: ['mcp'],
    submittedBy: 'preview',
    status: 'published',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-31T12:00:00.000Z',
    host: 'example.com',
    trust: report,
  };
}

const sql = createPgSql();
let dbListings = [];
try {
  dbListings = await repo.listPublished(sql, 5000);
} finally {
  await sql.end().catch(() => undefined);
}

const dbCounts = countScalePages(dbListings, [...LISTING_CATEGORIES]);
const fixtures = [
  scored('alpha-mcp', 'Alpha MCP', 'strong', 88, ['mcp', 'open-source']),
  scored('beta-mcp', 'Beta MCP', 'good', 74, ['mcp', 'open-source']),
  scored('gamma-mcp', 'Gamma MCP', 'caution', 58, ['mcp', 'security']),
  scored('delta-agent', 'Delta Agent', 'good', 71, ['agent', 'mcp']),
  scored('epsilon-mcp', 'Epsilon MCP', 'strong', 91, ['mcp', 'coding']),
];
// Ensure permission hubs indexable (≥5 with evidence).
while (fixtures.length < 8) {
  const i = fixtures.length;
  fixtures.push(
    scored(`hub-mcp-${i}`, `Hub MCP ${i}`, 'good', 68 + i, ['mcp', 'security']),
  );
}

const previewPool = [...fixtures, ...dbListings.filter((l) => !fixtures.some((f) => f.slug === l.slug))];
const fixtureCounts = countScalePages(fixtures, [...LISTING_CATEGORIES]);

const origin = 'https://aiskimo.com';
const shots = [
  { name: 'is-safe', html: pages.renderIsSafePage(origin, fixtures[0], previewPool) },
  {
    name: 'compare',
    html: pages.renderComparePage(origin, fixtures[0], fixtures[1], previewPool),
  },
  {
    name: 'alternatives',
    html: pages.renderAlternatives(origin, fixtures[0], previewPool),
  },
  {
    name: 'category-permissions',
    html: pages.renderCategoryPermissionsPage(origin, 'mcp', previewPool),
  },
  {
    name: 'permission-tag',
    html: pages.renderPermissionTagPage(origin, 'shell', previewPool),
  },
  { name: 'home', html: pages.renderHome(origin, previewPool.slice(0, 40), {}) },
];

fs.mkdirSync(htmlDir, { recursive: true });
fs.rmSync(chromeProfile, { recursive: true, force: true });
fs.mkdirSync(chromeProfile, { recursive: true });
for (const dir of outDirs) fs.mkdirSync(dir, { recursive: true });

const widths = [1440, 390];
const results = [];
for (const shot of shots) {
  const htmlPath = path.join(htmlDir, `${shot.name}.html`);
  fs.writeFileSync(htmlPath, shot.html);
  for (const w of widths) {
    const file = `${shot.name}-${w}.png`;
    for (const dir of outDirs) {
      const out = path.join(dir, file);
      // Use the Chrome binary directly — the /usr/local/bin/google-chrome wrapper
      // injects a shared CDP profile/port and hangs after --screenshot.
      const r = spawnSync(
        '/opt/google/chrome/chrome',
        [
          '--headless=new',
          '--disable-gpu',
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--hide-scrollbars',
          '--no-first-run',
          '--no-default-browser-check',
          `--user-data-dir=${chromeProfile}-${shot.name}-${w}`,
          `--window-size=${w},900`,
          `--screenshot=${out}`,
          pathToFileURL(htmlPath).href,
        ],
        { encoding: 'utf8', timeout: 60_000 },
      );
      results.push({
        file,
        dir,
        ok: r.status === 0 && fs.existsSync(out) && fs.statSync(out).size > 1000,
        bytes: fs.existsSync(out) ? fs.statSync(out).size : 0,
        status: r.status,
        err: (r.stderr || '').slice(-200),
      });
    }
  }
}

const report = {
  capturedAt: new Date().toISOString(),
  dbPublished: dbListings.length,
  dbCounts,
  fixtureCounts,
  samplePaths: {
    isSafe: isSafePath(fixtures[0].slug),
    compare: comparePath(fixtures[0].slug, fixtures[1].slug),
    alternatives: `/alternatives/${fixtures[0].slug}`,
    categoryPermissions: categoryPermissionsPath('mcp'),
    permissionTag: permissionTagPath('shell'),
  },
  permissionTagsDemo: permissionTagsForListing(fixtures[0]),
  shots: results.filter((r) => r.dir.startsWith('/opt/cursor')),
};

for (const dir of outDirs) {
  fs.writeFileSync(path.join(dir, 'counts.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    `<!doctype html><meta charset=utf-8><title>Scale preview</title>
<style>body{font:14px/1.45 ui-sans-serif,system-ui;margin:2rem;background:#0b1220;color:#e8eefc}a{color:#9ecbff}img{max-width:100%;border:1px solid #243049;margin:.5rem 0 1.5rem;border-radius:8px}h1{font-size:1.4rem}pre{background:#121a2b;padding:1rem;border-radius:8px;overflow:auto}</style>
<h1>AIskimo scale preview</h1>
<h2>DB counts (live catalogue)</h2>
<pre>${JSON.stringify(dbCounts, null, 2)}</pre>
<p>Published in DB: ${dbListings.length}</p>
<h2>Fixture counts (screenshot pool)</h2>
<pre>${JSON.stringify(fixtureCounts, null, 2)}</pre>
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
