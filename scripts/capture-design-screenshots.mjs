/**
 * Capture live aiskimo.com vs local Trust Index preview at 1440 and 390,
 * plus listing / alternatives / methodology pages. Builds side-by-side composites.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const OUT = '/opt/cursor/artifacts';
const LOCAL = process.env.PREVIEW_ORIGIN || 'http://127.0.0.1:8787';
const LIVE = 'https://www.aiskimo.com';

fs.mkdirSync(OUT, { recursive: true });

async function ready(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('body', { timeout: 15000 });
  // Fonts + SPA hydrate
  await page.waitForTimeout(1800);
}

async function shot(page, url, file, width, fullPage = true) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await ready(page, url);
  const dest = path.join(OUT, file);
  await page.screenshot({ path: dest, fullPage });
  console.log('wrote', dest);
  return dest;
}

async function aboveFold(page, url, file, width) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await ready(page, url);
  const dest = path.join(OUT, file);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('wrote', dest);
  return dest;
}

function sideBySide(left, right, out, labelLeft, labelRight) {
  try {
    execFileSync(
      'convert',
      [
        '(',
        left,
        ')',
        '(',
        right,
        ')',
        '+append',
        '-background',
        '#10151C',
        '-gravity',
        'North',
        '-splice',
        '0x40',
        '-fill',
        '#FFFFFF',
        '-pointsize',
        '18',
        '-annotate',
        '+20+12',
        `${labelLeft}  |  ${labelRight}`,
        out,
      ],
      { stdio: 'inherit' },
    );
    console.log('wrote', out);
  } catch (err) {
    console.error('side-by-side failed', err.message);
  }
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();

// Live home
await aboveFold(page, LIVE, 'live_home_1440_fold.png', 1440);
await shot(page, LIVE, 'live_home_1440_full.png', 1440, true);
await aboveFold(page, LIVE, 'live_home_390_fold.png', 390);
await shot(page, LIVE, 'live_home_390_full.png', 390, true);

// New Trust Index
await aboveFold(page, LOCAL + '/', 'new_home_1440_fold.png', 1440);
await shot(page, LOCAL + '/', 'new_home_1440_full.png', 1440, true);
await aboveFold(page, LOCAL + '/', 'new_home_390_fold.png', 390);
await shot(page, LOCAL + '/', 'new_home_390_full.png', 390, true);

// Listing + alternatives + methodology (desktop fold + full)
await aboveFold(page, LOCAL + '/l/chatgpt', 'new_listing_chatgpt_1440_fold.png', 1440);
await shot(page, LOCAL + '/l/chatgpt', 'new_listing_chatgpt_1440_full.png', 1440, true);
await shot(page, LOCAL + '/alternatives/chatgpt', 'new_alternatives_chatgpt_1440_full.png', 1440, true);
await shot(page, LOCAL + '/methodology', 'new_methodology_1440_full.png', 1440, true);
await aboveFold(page, LOCAL + '/l/chatgpt', 'new_listing_chatgpt_390_fold.png', 390);

await browser.close();

sideBySide(
  path.join(OUT, 'live_home_1440_fold.png'),
  path.join(OUT, 'new_home_1440_fold.png'),
  path.join(OUT, 'compare_home_1440_fold.png'),
  'Live aiskimo.com 1440',
  'Trust Index preview 1440',
);
sideBySide(
  path.join(OUT, 'live_home_390_fold.png'),
  path.join(OUT, 'new_home_390_fold.png'),
  path.join(OUT, 'compare_home_390_fold.png'),
  'Live aiskimo.com 390',
  'Trust Index preview 390',
);

console.log('done');
