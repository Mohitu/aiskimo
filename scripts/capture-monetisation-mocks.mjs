import { accessSync, mkdirSync, copyFileSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fontPort = 8771;
const outDir = '/cursor/stores/self/design/monetisation';
const artDir = '/opt/cursor/artifacts';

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
      try {
        const buf = readFileSync(join(fontsDir, url.slice('/fonts/'.length)));
        res.writeHead(200, {
          'content-type': 'font/woff2',
          'access-control-allow-origin': '*',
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
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

function rewriteFonts(html) {
  return html
    .replaceAll('url("/fonts/', `url("http://127.0.0.1:${fontPort}/fonts/`)
    .replaceAll("url('/fonts/", `url('http://127.0.0.1:${fontPort}/fonts/`)
    .replaceAll('href="/fonts/', `href="http://127.0.0.1:${fontPort}/fonts/`)
    .replaceAll('src="/fonts/', `src="http://127.0.0.1:${fontPort}/fonts/`);
}

async function main() {
  const exe = chromePath();
  if (!exe) throw new Error('No Chrome/Chromium');

  const r = spawnSync('npx', ['tsx', 'scripts/render-monetisation-mocks.ts'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    console.error(r.stdout, r.stderr);
    throw new Error('render failed');
  }
  console.log(r.stdout.trim());

  mkdirSync(outDir, { recursive: true });
  mkdirSync(artDir, { recursive: true });
  const server = await serveFonts(fontPort);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({
    executablePath: exe,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const files = readdirSync('/tmp/monetisation-mocks').filter((f) => f.endsWith('.html'));
  const viewports = [
    { name: '1440', w: 1440, h: 1100 },
    { name: '390', w: 390, h: 844 },
  ];

  try {
    for (const file of files) {
      const id = file.replace(/\.html$/, '');
      let html = rewriteFonts(readFileSync(join('/tmp/monetisation-mocks', file), 'utf8'));
      for (const vp of viewports) {
        const context = await browser.newContext({
          viewport: { width: vp.w, height: vp.h },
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
        await page.waitForTimeout(350);
        const path = join(outDir, `${id}-${vp.name}.png`);
        await page.locator('.mn-shell').screenshot({ path });
        const art = join(artDir, `monetisation-${id}-${vp.name}.png`);
        copyFileSync(path, art);
        console.log('saved', path);
        await context.close();
      }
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
