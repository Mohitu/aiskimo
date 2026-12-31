/**
 * Capture iOS-restyle homepage at 1440 and 390.
 *   npx tsx scripts/capture-ios-screenshots.ts
 */
import { accessSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { buildDualReport, pointsForStatus } from '../src/domain/trust/aggregate';
import type { CheckId, CheckResult } from '../src/domain/trust/types';
import { SECURITY_WEIGHTS, TRUST_WEIGHTS } from '../src/domain/trust/types';
import type { Listing } from '../src/domain/listings/types';
import { renderDirectory, renderHome } from '../src/ssr/pages';
import { AISKIMO_UI_JS } from '../src/ssr/clientUi';

const cats = [
  'coding',
  'agent',
  'mcp',
  'llm',
  'security',
  'voice',
  'search',
  'productivity',
  'data',
  'image',
  'devops',
  'design',
];

function check(
  id: CheckId,
  pillar: 'security' | 'trust',
  status: CheckResult['status'],
  maxPoints: number,
): CheckResult {
  const p = pointsForStatus(status === 'skip' || status === 'unknown' ? 'unknown' : status, maxPoints);
  return {
    id,
    pillar,
    status,
    summary: `${id} ok`,
    evidence: status === 'unknown' ? { incomplete: true } : { ok: true },
    points: p.points,
    maxPoints,
    scoringNote: p.scoringNote,
  };
}

function listing(i: number): Listing {
  const cat = cats[i % cats.length]!;
  const securityChecks = (Object.keys(SECURITY_WEIGHTS) as Array<keyof typeof SECURITY_WEIGHTS>).map(
    (id) => check(id, 'security', 'pass', SECURITY_WEIGHTS[id]),
  );
  const trustChecks = (Object.keys(TRUST_WEIGHTS) as Array<keyof typeof TRUST_WEIGHTS>).map((id) =>
    check(id, 'trust', id === 'training_sharing' ? 'warn' : 'pass', TRUST_WEIGHTS[id]),
  );
  const trust = buildDualReport([...securityChecks, ...trustChecks], '2026-06-01T00:00:00.000Z');
  trust.trust.score = 92 - (i % 15);
  trust.coverage = 70 + (i % 20);
  return {
    id: `t${i}`,
    slug: `tool-${i}`,
    name: i % 2 === 0 ? `ToolName ${i}` : `LongToolNameWithoutSpaces${i}`,
    description: `${cat} listing number ${i} with enough copy for the featured mosaic description clamp to exercise layout.`,
    url: `https://tool-${i}.example`,
    kind: cat === 'mcp' ? 'mcp_server' : cat === 'agent' ? 'agent' : 'tool',
    categories: [cat],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `tool-${i}.example`,
    trust,
  };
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

  const listings = Array.from({ length: 80 }, (_, i) => listing(i));
  const html = renderHome('https://aiskimo.com', listings, { totalPublished: 1167 });
  const dirHtml = renderDirectory('https://aiskimo.com', listings.slice(0, 24), {
    page: 1,
    total: listings.length,
  });
  const outDir = '/opt/cursor/artifacts';
  mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({
    executablePath: exe,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.includes('/aiskimo-ui.js')) {
      return route.fulfill({ status: 200, contentType: 'application/javascript', body: AISKIMO_UI_JS });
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
    if (url.includes('aiskimo-logo') || url.endsWith('.png')) {
      return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.alloc(64) });
    }
    if (url.includes('/directory')) {
      return route.fulfill({ status: 200, contentType: 'text/html', body: dirHtml });
    }
    if (url.startsWith('https://aiskimo.com/') || url === 'https://aiskimo.com') {
      return route.fulfill({ status: 200, contentType: 'text/html', body: html });
    }
    return route.fulfill({ status: 204, body: '' });
  });

  await page.goto('https://aiskimo.com/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, 'ios-home-1440-fold.png'), fullPage: false });
  await page.screenshot({ path: path.join(outDir, 'ios-home-1440-full.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'ios-home-390-fold.png'), fullPage: false });
  await page.screenshot({ path: path.join(outDir, 'ios-home-390-full.png'), fullPage: true });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => document.getElementById('featured')?.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'ios-featured-1440.png'), fullPage: false });

  await page.goto('https://aiskimo.com/directory', { waitUntil: 'networkidle' });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, 'ios-directory-1440.png'), fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'ios-directory-390.png'), fullPage: false });

  await browser.close();
  console.log('screenshots written to', outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
