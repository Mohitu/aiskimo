/**
 * Capture home traffic-counter mockup screenshots at 1440 and 390.
 */
import { accessSync, mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function chromePath() {
  for (const p of CHROME_CANDIDATES) {
    try {
      accessSync(p);
      return p;
    } catch {
      /* continue */
    }
  }
  return null;
}

function serveFonts(port) {
  const fontsDir = join(root, 'public/fonts');
  const server = createServer((req, res) => {
    const url = req.url || '/';
    if (url.startsWith('/fonts/')) {
      const file = join(fontsDir, url.slice('/fonts/'.length));
      try {
        const buf = readFileSync(file);
        res.writeHead(200, {
          'content-type': 'font/woff2',
          'access-control-allow-origin': '*',
          'cache-control': 'public,max-age=60',
        });
        res.end(buf);
        return;
      } catch {
        res.writeHead(404);
        res.end('missing');
        return;
      }
    }
    res.writeHead(404);
    res.end('no');
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

async function main() {
  const exe = chromePath();
  if (!exe) throw new Error('No Chrome/Chromium found for Playwright');

  const r = spawnSync('npx', ['tsx', 'scripts/render-traffic-counter-home.ts'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    console.error(r.stdout, r.stderr);
    throw new Error('render failed');
  }
  console.log(r.stdout.trim());

  const fontPort = 8766;
  let html = readFileSync('/tmp/traffic-counter-home.html', 'utf8');
  html = html.replaceAll('url("/fonts/', `url("http://127.0.0.1:${fontPort}/fonts/`);
  html = html.replaceAll("url('/fonts/", `url('http://127.0.0.1:${fontPort}/fonts/`);
  html = html.replaceAll('href="/fonts/', `href="http://127.0.0.1:${fontPort}/fonts/`);
  html = html.replaceAll('src="/fonts/', `src="http://127.0.0.1:${fontPort}/fonts/`);

  const server = await serveFonts(fontPort);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({
    executablePath: exe,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const outDir = '/cursor/stores/self/design/traffic-counter';
  mkdirSync(outDir, { recursive: true });
  mkdirSync('/opt/cursor/artifacts', { recursive: true });

  const shots = [
    { name: 'home-traffic-counter-1440', w: 1440, h: 1200 },
    { name: 'home-traffic-counter-390', w: 390, h: 844 },
  ];

  try {
    for (const s of shots) {
      const context = await browser.newContext({
        viewport: { width: s.w, height: s.h },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (
          url.startsWith('data:') ||
          url.startsWith('about:') ||
          url.includes(`127.0.0.1:${fontPort}/fonts/`)
        ) {
          return route.continue();
        }
        return route.abort();
      });
      await page.setContent(html, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(500);

      // Hide sticky chrome so element screenshots are not covered by the nav.
      await page.evaluate(() => {
        for (const sel of ['header', 'nav', '.top', '.hd', '.site-header', '.nav', '.bar']) {
          document.querySelectorAll(sel).forEach((el) => {
            const style = getComputedStyle(el);
            if (style.position === 'sticky' || style.position === 'fixed') {
              el.style.setProperty('display', 'none', 'important');
            }
          });
        }
        const a = document.getElementById('edge-traffic');
        const b = document.getElementById('house-placement');
        if (!a || !b || document.getElementById('tc-capture-root')) return;
        const root = document.createElement('div');
        root.id = 'tc-capture-root';
        root.style.cssText = 'background:#F4F7FA;padding:12px 0 24px;';
        a.parentNode.insertBefore(root, a);
        root.appendChild(a);
        root.appendChild(b);
      });
      const root = page.locator('#tc-capture-root');
      await root.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      const path = join(outDir, `${s.name}.png`);
      await root.screenshot({ path });

      const full = join(outDir, `${s.name}-full.png`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(100);
      await page.screenshot({ path: full, fullPage: true });

      copyFileSync(path, join('/opt/cursor/artifacts', `${s.name}.png`));
      copyFileSync(full, join('/opt/cursor/artifacts', `${s.name}-full.png`));
      console.log('saved', path, full);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
