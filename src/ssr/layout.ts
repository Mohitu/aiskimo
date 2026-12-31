/**
 * Shared HTML shell for server-rendered Trust Index pages.
 *
 * Visual language matches the existing Aiskimo SPA (see `src/theme/tokens.ts`
 * and `AppHeader`): Instrument Sans / Serif / JetBrains Mono, soft blue-grey
 * surfaces, sticky frosted header, navy wordmark. This is a re-purpose, not a redesign.
 */

export const SITE_NAME = 'Aiskimo';
export const SITE_TAGLINE = 'an AI×CYBER product';
export const COMPANY_URL = 'https://aixcyber.com';
export const COMPANY_LINKEDIN = 'https://www.linkedin.com/company/aixcyber/';

/** Mirrors `src/theme/tokens.ts` — keep in sync when tokens change. */
export const color = {
  appBg: '#F4F7FA',
  surface: '#FFFFFF',
  border: '#E4EAF2',
  ink: '#10151C',
  navy: '#0E1B3D',
  text: '#22303D',
  textMuted: '#4A5764',
  textFaint: '#7A8794',
  blue: '#2F6BE8',
  blueDark: '#1E4FC0',
  blueSoft: '#E9F0FE',
  teal: '#12A0A8',
  amber: '#C77A16',
  pink: '#D6376E',
  olive: '#5C8C1F',
  surfaceMuted: '#F7FAFC',
} as const;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function layout(opts: {
  title: string;
  description: string;
  path: string;
  origin: string;
  body: string;
  jsonLd?: unknown;
  /** Optional active nav hint */
  active?: string;
}): string {
  const canonical = `${opts.origin.replace(/\/$/, '')}${opts.path}`;
  const jsonLd = opts.jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(opts.jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(opts.title)}</title>
  <meta name="description" content="${escapeHtml(opts.description)}" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
  <meta property="og:title" content="${escapeHtml(opts.title)}" />
  <meta property="og:description" content="${escapeHtml(opts.description)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:type" content="website" />
  <link rel="icon" type="image/png" href="/aiskimo-logo.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:ital,wght@0,400..700;1,400..600&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <style>${CSS}</style>
  ${jsonLd}
</head>
<body>
  <header class="top">
    <div class="top-inner">
      <a class="brand" href="/">
        <img src="/aiskimo-logo.png" height="34" alt="Aiskimo" />
        <span class="wordmark">Aiskimo</span>
      </a>
      <nav class="nav">
        <a href="/methodology">Methodology</a>
        <a href="/category/mcp">MCP</a>
        <a href="/submit">Submit</a>
        <a href="/agents">Agents</a>
        <a class="ax" href="${COMPANY_URL}" rel="noopener">AI×CYBER</a>
      </nav>
    </div>
  </header>
  <main class="main">
    ${opts.body}
  </main>
  <footer class="foot">
    <div class="foot-inner">
      <p><strong>Aiskimo</strong> — ${SITE_TAGLINE}. Automated Security Score and Trust Score with evidence. Not a penetration test or certification.</p>
      <p>
        <a href="${COMPANY_URL}">aixcyber.com</a> ·
        <a href="${COMPANY_LINKEDIN}">AI×CYBER on LinkedIn</a> ·
        <a href="/methodology">Methodology</a> ·
        <a href="/sitemap.xml">Sitemap</a> ·
        <a href="/llms.txt">llms.txt</a> ·
        <a href="/agents">Agent feed</a>
      </p>
    </div>
  </footer>
</body>
</html>`;
}

/** CSS aligned with existing SPA surfaces — same palette and type stack. */
const CSS = `
:root {
  --app-bg: ${color.appBg};
  --surface: ${color.surface};
  --border: ${color.border};
  --ink: ${color.ink};
  --navy: ${color.navy};
  --text: ${color.text};
  --muted: ${color.textMuted};
  --faint: ${color.textFaint};
  --blue: ${color.blue};
  --blue-dark: ${color.blueDark};
  --blue-soft: ${color.blueSoft};
  --pass: ${color.olive};
  --warn: ${color.amber};
  --fail: ${color.pink};
  --sans: "Instrument Sans", system-ui, sans-serif;
  --serif: "Instrument Serif", Georgia, serif;
  --mono: "JetBrains Mono", ui-monospace, monospace;
}
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  min-height: 100vh;
  background: var(--app-bg);
  color: var(--ink);
  font-family: var(--sans);
  -webkit-font-smoothing: antialiased;
  line-height: 1.5;
}
a { color: var(--blue); text-decoration: none; }
a:hover { color: var(--blue-dark); }
.top {
  position: sticky; top: 0; z-index: 50;
  backdrop-filter: blur(20px);
  background: rgba(255,255,255,.86);
  border-bottom: 1px solid var(--border);
}
.top-inner {
  max-width: 1400px; margin: 0 auto; padding: 0 28px; height: 72px;
  display: flex; align-items: center; gap: 20px;
}
.brand {
  display: flex; align-items: center; gap: 11px; width: 220px; flex: none;
  color: inherit; text-decoration: none;
}
.brand img { display: block; mix-blend-mode: multiply; }
.wordmark {
  font-size: 23px; font-weight: 600; letter-spacing: -.042em; color: var(--navy);
}
.nav { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; margin-left: auto; font-size: 14px; }
.nav a { color: var(--muted); }
.nav a:hover { color: var(--ink); }
.nav .ax { color: var(--navy); font-weight: 600; }
.main { max-width: 1100px; margin: 0 auto; padding: 28px 28px 64px; }
.hero { padding: 12px 0 8px; }
.hero h1 {
  font-family: var(--serif);
  font-size: clamp(2.2rem, 4vw, 3.2rem);
  line-height: 1.08;
  letter-spacing: -.02em;
  margin: 0 0 12px;
  color: var(--navy);
  max-width: 16ch;
}
.lede { font-size: 1.05rem; color: var(--muted); max-width: 40rem; margin: 0 0 18px; }
.eyebrow {
  font-family: var(--mono); font-size: 10px; letter-spacing: .07em;
  text-transform: uppercase; color: var(--faint); margin: 0 0 10px;
}
.cta-row { display: flex; flex-wrap: wrap; gap: 10px; }
.btn {
  display: inline-flex; align-items: center; justify-content: center;
  height: 40px; padding: 0 16px; border-radius: 12px; font-weight: 600; font-size: 14px;
  border: 0; cursor: pointer; text-decoration: none; font-family: inherit;
}
.btn-primary { background: var(--ink); color: #fff; }
.btn-primary:hover { background: #000; color: #fff; text-decoration: none; }
.btn-ghost {
  background: var(--surface); color: var(--ink);
  border: 1px solid var(--border);
}
.btn-ghost:hover { text-decoration: none; color: var(--ink); }
.scores {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px; margin: 20px 0 8px;
}
.score {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 22px;
  padding: 18px 18px 16px;
  box-shadow: 0 1px 2px rgba(16,38,72,.04);
}
.score .label {
  font-family: var(--mono); font-size: 10px; letter-spacing: .07em;
  text-transform: uppercase; color: var(--faint);
}
.score .num {
  font-family: var(--serif); font-size: 2.6rem; line-height: 1; margin: 8px 0 6px; color: var(--navy);
}
.score.strong .num { color: var(--pass); }
.score.moderate .num { color: var(--warn); }
.score.weak .num { color: var(--fail); }
.band {
  display: inline-block; font-size: 12px; padding: 2px 8px; border-radius: 999px;
  background: var(--blue-soft); color: var(--blue-dark); font-weight: 600;
}
.list { display: grid; gap: 10px; }
.row {
  display: grid; grid-template-columns: 1fr auto; gap: 16px; align-items: center;
  padding: 16px 18px; border: 1px solid var(--border); border-radius: 22px;
  background: var(--surface); box-shadow: 0 1px 2px rgba(16,38,72,.04);
  color: inherit; text-decoration: none;
}
.row:hover { border-color: #D7E1EE; }
.row h3 {
  margin: 0 0 4px; font-size: 17px; font-weight: 600; letter-spacing: -.02em; color: var(--navy);
  font-family: var(--sans);
}
.row p { margin: 0; color: var(--muted); font-size: 14px; }
.pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.pill {
  font-size: 11px; padding: 3px 8px; border-radius: 999px;
  background: ${color.surfaceMuted}; color: var(--muted); border: 1px solid var(--border);
}
.mini-scores { display: flex; gap: 6px; font-family: var(--mono); font-size: 11px; }
.mini-scores span {
  padding: 4px 7px; border-radius: 9px; background: ${color.surfaceMuted};
  border: 1px solid var(--border); color: var(--text);
}
.check {
  border: 1px solid var(--border); border-radius: 16px; padding: 14px 16px;
  background: var(--surface); margin-bottom: 10px;
}
.check header { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
.status { font-family: var(--mono); font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
.status.pass { color: var(--pass); }
.status.warn { color: var(--warn); }
.status.fail { color: var(--fail); }
.status.skip { color: var(--faint); }
.evidence {
  margin: 10px 0 0; padding: 10px 12px; background: ${color.surfaceMuted};
  border-radius: 12px; border: 1px solid var(--border);
  font-family: var(--mono); font-size: 11px; overflow: auto; white-space: pre-wrap; color: var(--text);
}
.section { margin: 36px 0; }
.section h2 {
  font-family: var(--serif); font-size: 1.65rem; margin: 0 0 8px;
  color: var(--navy); letter-spacing: -.02em;
}
.muted { color: var(--muted); }
.foot {
  border-top: 1px solid var(--border); color: var(--muted); font-size: 14px;
  background: rgba(255,255,255,.5);
}
.foot-inner { max-width: 1100px; margin: 0 auto; padding: 28px; }
.form {
  display: grid; gap: 12px; max-width: 560px;
  padding: 18px; border-radius: 22px; border: 1px solid var(--border);
  background: var(--surface); box-shadow: 0 1px 2px rgba(16,38,72,.04);
}
.form label { display: grid; gap: 4px; font-size: 13px; font-weight: 600; color: var(--text); }
.form input, .form textarea, .form select {
  font: inherit; font-weight: 400; padding: 10px 12px; border-radius: 12px;
  border: 1px solid #E2E9F1; background: #fff; color: var(--ink);
}
.hp { position: absolute; left: -9999px; opacity: 0; height: 0; overflow: hidden; }
.limitations { font-size: 14px; color: var(--muted); padding-left: 1.1rem; }
.limitations li { margin-bottom: 6px; }
@keyframes fadeInCard {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}
.row, .score, .check { animation: fadeInCard .45s ease both; }
@media (max-width: 760px) {
  .top-inner { padding: 0 14px; height: 60px; }
  .brand { width: auto; }
  .wordmark { font-size: 19px; }
  .main { padding: 18px 14px 48px; }
  .row { grid-template-columns: 1fr; }
  .nav { gap: 10px; font-size: 13px; }
}
`;
