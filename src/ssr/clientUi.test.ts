import { accessSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AISKIMO_UI_JS } from '@/ssr/clientUi';
import { renderLiveAiStatsSection } from '@/ssr/liveAiStats';
import { layout } from '@/ssr/layout';

describe('aiskimo-ui digit regex escaping', () => {
  it('keeps /\\d/g and /\\D/g in the served AISKIMO_UI_JS string', () => {
    expect(AISKIMO_UI_JS).toContain(".replace(/\\d/g,'0')");
    expect(AISKIMO_UI_JS).toContain(".replace(/\\D/g,'')");
    expect(AISKIMO_UI_JS).not.toContain(".replace(/d/g,'0')");
    expect(AISKIMO_UI_JS).not.toContain(".replace(/D/g,'')");
  });

  it('writes the same regexes into public/aiskimo-ui.js', () => {
    const pub = readFileSync(resolve(process.cwd(), 'public/aiskimo-ui.js'), 'utf8');
    expect(pub).toContain(".replace(/\\d/g,'0')");
    expect(pub).toContain(".replace(/\\D/g,'')");
    expect(pub).not.toContain(".replace(/d/g,'0')");
  });
});

const CHROME_CANDIDATES = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

function chromeExecutablePath(): string | null {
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

describe.runIf(chromeExecutablePath() != null)('Live AI stats odometer', () => {
  it('renders the sample total 1,234,567 on the rolling counter', async () => {
    const body = renderLiveAiStatsSection({ liveUrl: '/api/trust/visits' });
    const html = layout({
      title: 'Counter test',
      description: 'Counter test',
      path: '/',
      origin: 'https://aiskimo.com',
      body,
      active: 'home',
      shell: 'home',
    });
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({
      executablePath: chromeExecutablePath()!,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (url.includes('/aiskimo-ui.js')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: AISKIMO_UI_JS,
          });
        }
        if (url.includes('/api/trust/visits')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              total: 0,
              days: [],
              hours: [],
              bots: { 7: [], 30: [] },
              checks: {
                7: { pass: 0, caution: 0, block: 0, unknown: 0 },
                30: { pass: 0, caution: 0, block: 0, unknown: 0 },
              },
            }),
          });
        }
        if (url.includes('/fonts/')) {
          return route.fulfill({ status: 204, body: '' });
        }
        if (url.startsWith('https://aiskimo.com')) {
          return route.fulfill({ status: 200, contentType: 'text/html', body: html });
        }
        return route.fulfill({ status: 204, body: '' });
      });
      await page.goto('https://aiskimo.com/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(`() => {
        const od = document.querySelector('[data-od]');
        return Boolean(od && od.querySelectorAll(':scope > span').length >= 7);
      }`);
      const report = (await page.evaluate(`(() => {
        const total = (document.querySelector('[data-total]') || {}).textContent || '';
        const digits = Array.from(document.querySelectorAll('[data-od] > span > span'))
          .map((e) => {
            const m = (e.style.transform || '').match(/translateY\\(-(\\d+)em\\)/);
            return m ? m[1] : '?';
          })
          .join('');
        return { total, digits, sample: Boolean(document.querySelector('[data-sample]')) };
      })()`)) as { total: string; digits: string; sample: boolean };
      expect(report.total).toBe('1,234,567');
      expect(report.digits).toBe('1234567');
      expect(report.sample).toBe(true);
    } finally {
      await browser.close();
    }
  });
});
