/**
 * Shared HTML shell for server-rendered Trust Index pages.
 *
 * Visual language is taken from the live Aiskimo SPA (AppHeader, LeftRail,
 * CardShell, DocsPage, tokens.ts, global.css) - not a separate marketing theme.
 * SSR reproduces that chrome so Trust Index pages feel like the same product.
 */

import { enabledListedOnLinks } from '@/config/listedOn';
import { color as tokenColor, font as tokenFont, radius, shadow } from '@/theme/tokens';
import { clipTitle } from '@/ssr/title';

export const SITE_NAME = 'AIskimo';
export const SITE_TAGLINE = 'an AI×CYBER product';
export const COMPANY_URL = 'https://aixcyber.com';
export const COMPANY_LINKEDIN = 'https://www.linkedin.com/company/aixcyber/';
/** Public contact for privacy, review requests, and vendor outreach. */
export const CONTACT_EMAIL = 'hello@aixcyber.com';

/** Re-export tokens used by page bodies so callers stay on the same palette. */
export const color = tokenColor;
export const font = tokenFont;

export type NavActive =
  | 'home'
  | 'methodology'
  | 'submit'
  | 'mcp'
  | 'agents'
  | 'privacy'
  | 'listing';

function listedOnStrip(): string {
  const links = enabledListedOnLinks();
  if (!links.length) return '';
  const anchors = links
    .map(
      (l) =>
        `<a href="${escapeHtml(l.href)}" rel="noopener" target="_blank">${escapeHtml(l.label)}</a>`,
    )
    .join('\n  ');
  return `<nav class="site-listed-on" aria-label="Listed on">
  <span>Listed on:</span>
  ${anchors}
</nav>`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function iconHome(stroke: string): string {
  return `<svg width="19" height="19" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M3 7.6L9 3l6 4.6V14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7.6Z" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}
function iconExplore(stroke: string): string {
  return `<svg width="19" height="19" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="6.2" stroke="${stroke}" stroke-width="1.6"/><path d="M11.4 6.6L7.9 7.9 6.6 11.4l3.5-1.3 1.3-3.5Z" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
}
function iconIgloo(stroke: string): string {
  return `<svg width="19" height="19" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M2.6 13.4a6.4 6.4 0 0 1 12.8 0H2.6Z" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/><path d="M7.4 13.4v-2.6h3.2v2.6" stroke="${stroke}" stroke-width="1.5"/></svg>`;
}
function iconMarket(stroke: string): string {
  return `<svg width="19" height="19" viewBox="0 0 18 18" fill="none" aria-hidden="true"><rect x="3.2" y="3.2" width="5" height="5" rx="1.4" stroke="${stroke}" stroke-width="1.6"/><rect x="9.8" y="3.2" width="5" height="5" rx="1.4" stroke="${stroke}" stroke-width="1.6"/><rect x="3.2" y="9.8" width="5" height="5" rx="1.4" stroke="${stroke}" stroke-width="1.6"/><rect x="9.8" y="9.8" width="5" height="5" rx="1.4" stroke="${stroke}" stroke-width="1.6"/></svg>`;
}
function iconDocs(stroke: string): string {
  return `<svg width="19" height="19" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4.2 3.4h6.2l3.4 3.4v7.8a1 1 0 0 1-1 1H4.2a1 1 0 0 1-1-1V4.4a1 1 0 0 1 1-1Z" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/><path d="M10.2 3.6v3.4h3.4" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 9.6h5M6 12h3.4" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round"/></svg>`;
}
function iconSearch(): string {
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.6" stroke="#8A96A3" stroke-width="1.5"/><path d="M10.6 10.6L14 14" stroke="#8A96A3" stroke-width="1.5" stroke-linecap="round"/></svg>`;
}

function navItem(opts: {
  href?: string;
  label: string;
  active?: boolean;
  soon?: boolean;
  icon: string;
}): string {
  const cls = opts.active || opts.soon ? '' : 'hov-row';
  const style = [
    'display:flex',
    'align-items:center',
    'gap:13px',
    'padding:11px 13px',
    'border-radius:13px',
    `background:${opts.active ? color.blueSoft : 'transparent'}`,
    'font-size:15.5px',
    `font-weight:${opts.active ? 600 : 500}`,
    `color:${opts.soon ? color.textGhost : opts.active ? color.blueDark : color.textStrong}`,
    `cursor:${opts.soon ? 'default' : 'pointer'}`,
    'text-decoration:none',
  ].join(';');
  const soonBadge = opts.soon
    ? `<span class="soon">Soon</span>`
    : '';
  const inner = `${opts.icon}<span>${escapeHtml(opts.label)}</span>${soonBadge}`;
  if (opts.soon || !opts.href) {
    return `<div class="${cls}" aria-disabled="true" title="Coming soon" style="${style}">${inner}</div>`;
  }
  return `<a class="${cls}" href="${escapeHtml(opts.href)}" style="${style}">${inner}</a>`;
}

function leftRail(active: NavActive | undefined): string {
  // Mirror live LeftRail visitor mode: Home / Explore / Igloos / Marketplace / Docs.
  const home = !active || active === 'home' || active === 'listing' || active === 'mcp' || active === 'submit';
  const docs = active === 'methodology' || active === 'privacy';
  const ghost = color.textGhost;
  const activeStroke = color.blueDark;

  return `<aside class="rail" aria-label="Primary">
    ${navItem({ href: '/', label: 'Home', active: home && !docs, icon: iconHome(home && !docs ? activeStroke : ghost) })}
    ${navItem({ label: 'Explore', soon: true, icon: iconExplore(ghost) })}
    ${navItem({ label: 'Igloos', soon: true, icon: iconIgloo(ghost) })}
    ${navItem({ label: 'Marketplace', soon: true, icon: iconMarket(ghost) })}
    ${navItem({ href: '/methodology', label: 'Docs', active: docs, icon: iconDocs(docs ? activeStroke : ghost) })}
    <div class="rail-card">
      <div class="rail-card-kicker">TRUST INDEX</div>
      <p class="rail-card-body">Scored with public evidence.</p>
      <a class="btn-ink hov-dark" href="/submit" style="margin-top:14px;width:100%">Submit a listing</a>
      <a class="rail-card-link" href="/directory" style="margin-top:12px;text-align:center">Browse the directory</a>
      <a class="rail-card-link" href="/archive" style="margin-top:8px;text-align:center">Agent archive</a>
    </div>
  </aside>`;
}

/** Strip tags for meta / Open Graph / Twitter descriptions (never put raw HTML in meta). */
export function stripHtmlToText(html: string, max = 280): string {
  const plain = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  const budget = Math.max(1, max - 1);
  const clipped = plain.slice(0, budget);
  const lastSpace = clipped.lastIndexOf(' ');
  const atWord = lastSpace > Math.floor(budget * 0.6) ? clipped.slice(0, lastSpace) : clipped;
  return `${atWord.replace(/[.,;:!?-]+$/u, '').trimEnd()}…`;
}

export function layout(opts: {
  title: string;
  description: string;
  path: string;
  origin: string;
  body: string;
  jsonLd?: unknown | unknown[];
  active?: NavActive;
  /** Optional right-rail HTML (desktop only), matching RightRail card chrome. */
  rightRail?: string;
  noindex?: boolean;
  breadcrumbs?: Array<{ name: string; path: string }>;
  /**
   * When true (default for non-root paths), advertise path.md / path.json alternates.
   * Set false for pages that do not serve machine-readable twins (including 404s).
   */
  machineReadable?: boolean;
}): string {
  const origin = opts.origin.replace(/\/$/, '');
  const canonical = `${origin}${opts.path}`;
  const logoSrc = `${origin}/aiskimo-logo.png`;
  const ogImage = `${origin}/og-share.png`;
  const pageTitle = clipTitle(opts.title, 60);
  const metaDescription = stripHtmlToText(opts.description, 160);
  const advertiseMachine =
    opts.machineReadable !== false && opts.path !== '/' && opts.path.length > 1;
  const crumbs = opts.breadcrumbs?.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: opts.breadcrumbs.map((b, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: b.name,
          item: `${origin}${b.path}`,
        })),
      }
    : null;
  const extraLd = Array.isArray(opts.jsonLd) ? opts.jsonLd : opts.jsonLd ? [opts.jsonLd] : [];
  const blocks = [...extraLd, crumbs].filter(Boolean);
  const jsonLd = blocks
    .map(
      (b) =>
        `<script type="application/ld+json">${JSON.stringify(b).replace(/</g, '\\u003c')}</script>`,
    )
    .join('\n  ');
  const shellClass = opts.rightRail ? 'shell shell-3' : 'shell shell-2';
  const fontsHref =
    'https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Instrument+Serif&family=JetBrains+Mono:wght@400;500&display=swap';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDescription)}" />
  ${opts.noindex ? '<meta name="robots" content="noindex,follow" />' : ''}
  <link rel="canonical" href="${escapeHtml(canonical)}" />
  ${
    advertiseMachine
      ? `<link rel="alternate" type="text/markdown" href="${escapeHtml(canonical)}.md" />
  <link rel="alternate" type="application/json" href="${escapeHtml(canonical)}.json" />`
      : ''
  }
  <meta property="og:site_name" content="AIskimo" />
  <meta property="og:title" content="${escapeHtml(pageTitle)}" />
  <meta property="og:description" content="${escapeHtml(metaDescription)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(metaDescription)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  <link rel="icon" type="image/png" href="${escapeHtml(logoSrc)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="preload" as="style" href="${fontsHref}" />
  <link href="${fontsHref}" rel="stylesheet" media="print" onload="this.media='all'" />
  <noscript><link href="${fontsHref}" rel="stylesheet" /></noscript>
  <style>${CSS}</style>
  ${jsonLd}
</head>
<body>
  <header class="top">
    <div class="top-inner">
      <a class="brand" href="/">
        <img src="${escapeHtml(logoSrc)}" alt="AIskimo" height="34" width="43" />
        <span class="wordmark">AIskimo</span>
      </a>
      <form class="search" action="/search" method="get" role="search">
        <span class="search-ico">${iconSearch()}</span>
        <input type="search" name="q" placeholder="Search tools, MCP servers, scores" aria-label="Search listings" />
      </form>
      <div class="top-spacer"></div>
      <div class="top-actions">
        <a class="btn-ghost" href="/submit" style="height:40px;padding:0 14px">Submit a listing</a>
        <a class="btn-ink hov-dark" href="/mcp">Connect an agent</a>
      </div>
    </div>
  </header>

  <div class="${shellClass}">
    ${leftRail(opts.active)}
    <main class="maincol">
      ${opts.body}
    </main>
    ${opts.rightRail ? `<aside class="rrail">${opts.rightRail}</aside>` : ''}
  </div>

  <nav class="bottom-nav" aria-label="Mobile">
    <a href="/" class="${opts.active === 'home' || opts.active === 'listing' ? 'on' : ''}">Home</a>
    <a href="/mcp" class="${opts.active === 'mcp' ? 'on' : ''}">Connect</a>
    <a href="/submit" class="${opts.active === 'submit' ? 'on' : ''}">Submit</a>
    <a href="/methodology" class="${opts.active === 'methodology' || opts.active === 'privacy' ? 'on' : ''}">Docs</a>
  </nav>

  <footer class="site-foot">
    <div class="site-foot-inner">
      <p><strong>AIskimo</strong>, ${escapeHtml(SITE_TAGLINE)}. Automated Security Score and Trust Score with evidence. Not a penetration test or certification.</p>
      <p>
        <a href="/directory">Directory</a> ·
        <a href="/checked">Checked</a> ·
        <a href="/agent-security">Agent security</a> ·
        <a href="/security-skills">Security skills</a> ·
        <a href="/threat-gauge">Threat gauge</a> ·
        <a href="/check">Check</a> ·
        <a href="/about">About</a> ·
        <a href="/methodology">Methodology</a> ·
        <a href="/mcp">MCP setup</a> ·
        <a href="/archive">Archive</a> ·
        <a href="/privacy">Privacy</a> ·
        <a href="/terms">Terms</a> ·
        <a href="${COMPANY_URL}">aixcyber.com</a> ·
        <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> ·
        <a href="${COMPANY_LINKEDIN}">AI×CYBER on LinkedIn</a> ·
        <a href="/sitemap.xml">Sitemap</a> ·
        <a href="/llms.txt">llms.txt</a>
      </p>
      ${listedOnStrip()}
    </div>
  </footer>
  <script>
  (() => {
    const shell = document.querySelector('.use-chips-shell');
    const btn = shell && shell.querySelector('.use-chips-more');
    if (shell && btn) {
      btn.addEventListener('click', () => {
        const open = shell.classList.toggle('is-expanded');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = open ? 'Less' : 'More';
      });
    }

    // Masonry: span each tile by measured height on an 8px auto-row grid.
    const mosaic = document.querySelector('.mosaic');
    if (!mosaic || typeof ResizeObserver === 'undefined') return;
    const ROW = 8;
    const GAP = 12;
    const fit = (tile) => {
      tile.style.gridRowEnd = 'span 1';
      const h = tile.getBoundingClientRect().height;
      const span = Math.max(1, Math.ceil((h + GAP) / (ROW + GAP)));
      tile.style.gridRowEnd = 'span ' + span;
    };
    const tiles = mosaic.querySelectorAll('.mosaic-tile');
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) fit(entry.target);
    });
    tiles.forEach((tile) => {
      fit(tile);
      ro.observe(tile);
    });
  })();
  </script>
  <!--cf-web-analytics-->
</body>
</html>`;
}

/** Compact thank-you / error shells without the full rail (form POST replies). */
export function layoutSimple(origin: string, title: string, body: string): string {
  return layout({
    title: `${title} · AIskimo`,
    description: title,
    path: '/',
    origin,
    body,
    active: 'home',
  });
}

/**
 * CSS mirrors AppHeader / shell grid / CardShell / DocsPage / global.css hovers.
 * Values come from `src/theme/tokens.ts` - do not invent a parallel palette.
 */
const CSS = `
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
:root {
  --sans: ${font.sans};
  --serif: ${font.serif};
  --mono: ${font.mono};
}
body {
  min-height: 100vh;
  background: ${color.appBg};
  color: ${color.ink};
  font-family: var(--sans);
  -webkit-font-smoothing: antialiased;
  line-height: 1.5;
}
a { color: ${color.blue}; text-decoration: none; }
a:hover { color: ${color.blueDark}; }
::selection { background: #d8e6ff; }
button, input, textarea, select { font-family: inherit; }

.top {
  position: sticky; top: 0; z-index: 50;
  backdrop-filter: blur(20px);
  background: rgba(255,255,255,.86);
  border-bottom: 1px solid ${color.border};
}
.top-inner {
  max-width: none; width: 100%; margin: 0 auto; padding: 0 28px; height: 72px;
  display: flex; align-items: center; gap: 20px; box-sizing: border-box;
}
.brand {
  display: flex; align-items: center; gap: 11px; width: 220px; flex: none;
  color: inherit; text-decoration: none;
}
.brand img {
  display: block; height: 34px; width: auto;
  mix-blend-mode: multiply;
}
.wordmark {
  font-size: 23px; font-weight: 600; letter-spacing: -.042em; color: ${color.navy};
}
.search {
  flex: 1; min-width: 0; max-width: 420px;
  height: 42px; display: flex; align-items: center; gap: 10px;
  padding: 0 14px; border-radius: 12px;
  background: ${color.surfaceSunken};
  border: 1px solid ${color.borderInput};
}
.search-ico { display: grid; place-items: center; flex: none; }
.search input {
  flex: 1; min-width: 0; border: 0; background: transparent; outline: none;
  font-size: 14px; color: ${color.ink};
}
.search input::placeholder { color: ${color.textDim}; }
.top-spacer { flex: 1; }
.top-actions { display: flex; align-items: center; gap: 7px; flex: none; }
.btn-ink {
  display: inline-flex; align-items: center; justify-content: center;
  height: 40px; padding: 0 16px; border: 0; border-radius: 12px;
  background: ${color.ink}; color: #fff;
  font-size: 14px; font-weight: 600; text-decoration: none; white-space: nowrap;
}
.btn-ink:hover { color: #fff; }
.hov-dark:hover { background: #22303d; }

.shell {
  max-width: none; width: 100%; margin: 0 auto; padding: 28px 28px 64px;
  display: grid; gap: 32px; align-items: start;
  box-sizing: border-box;
}
.shell-2 { grid-template-columns: 220px minmax(0,1fr); }
.shell-3 { grid-template-columns: 220px minmax(0,1fr) 280px; }

.rail {
  position: sticky; top: 100px;
  display: flex; flex-direction: column; gap: 3px;
}
.rail .soon {
  margin-left: auto; padding: 2px 7px; border-radius: 6px;
  background: ${color.surfaceSunken}; border: 1px solid ${color.borderInput};
  font-family: ${font.mono}; font-size: 8.5px; letter-spacing: .06em;
  text-transform: uppercase; color: ${color.textDim};
}
.rail-card {
  margin-top: 22px; padding: 15px; border-radius: 18px;
  background: ${color.surface}; border: 1px solid ${color.border};
}
.rail-card-kicker {
  font-family: ${font.mono}; font-size: 10px; letter-spacing: .07em; color: ${color.textDim};
}
.rail-card-body {
  margin: 10px 0 0; font-size: 12.5px; line-height: 1.4; color: ${color.textSecondary};
  text-wrap: pretty;
}
.rail-card-link {
  display: block; margin-top: 10px; font-size: 13px; font-weight: 600; color: ${color.inkDeep};
}
.rail-card-link:hover { color: ${color.blueDark}; }

.maincol {
  display: flex; flex-direction: column; gap: 18px;
  min-width: 0; width: 100%; max-width: 100%;
  box-sizing: border-box;
}
.rrail {
  position: sticky; top: 100px;
  display: flex; flex-direction: column; gap: 16px;
}

.hov-row:hover { background: #f6f9fc; }
.hov-card:hover {
  border-color: #cfdcec;
  box-shadow: 0 12px 28px -16px rgba(16, 38, 72, 0.24);
}
.hov-ghost:hover { background: #f6f9fc; border-color: #c7d5e6; }

/* DocsPage masthead - Instrument Sans, not a marketing serif hero */
.mast {
  margin-bottom: 8px;
}
.mast-kicker {
  font-family: ${font.mono}; font-size: 9.5px; letter-spacing: .09em;
  color: ${color.textFaint}; text-transform: uppercase; margin: 0;
}
.mast h1 {
  margin: 10px 0 0;
  font-family: ${font.sans};
  font-size: 40px; font-weight: 600; letter-spacing: -.035em; line-height: 1.1;
  color: ${color.inkDeep}; max-width: 18ch;
}
.mast .lede {
  margin: 14px 0 0; font-size: 17.5px; line-height: 1.6;
  color: ${color.textSecondary}; max-width: 620px;
}
.cta-row { display: flex; gap: 10px; margin-top: 22px; flex-wrap: wrap; }
.btn-primary {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 11px 20px; border: 0; border-radius: 12px;
  background: ${color.inkDeep}; color: #fff;
  font-size: 14.5px; font-weight: 600; text-decoration: none; cursor: pointer;
}
.btn-primary:hover { color: #fff; background: #22303d; }
.btn-ghost {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 11px 18px; border-radius: 12px;
  border: 1px solid ${color.borderCard}; background: ${color.surface};
  color: ${color.textStrong}; font-size: 14.5px; font-weight: 600; text-decoration: none;
}
.btn-ghost:hover { color: ${color.ink}; text-decoration: none; }

.tabs {
  display: flex; align-items: center; gap: 26px; padding: 0 4px 4px;
  overflow-x: auto; max-width: 100%;
  -webkit-overflow-scrolling: touch;
}
.tabs a, .tabs span {
  height: 40px; padding: 0 2px; border: 0; background: none;
  font-size: 19px; font-weight: 600; letter-spacing: -.025em;
  color: ${color.textGhost}; text-decoration: none;
  display: inline-flex; align-items: center; position: relative; flex: none;
  white-space: nowrap;
}
.tabs a.on, .tabs span.on {
  color: ${color.ink};
  box-shadow: inset 0 -3px 0 ${color.blue};
}
.tabs .meta {
  margin-left: auto; font-size: 12.5px; color: ${color.textSecondary};
  font-weight: 400; letter-spacing: 0; flex: none;
}
.bottom-nav {
  display: none;
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 40;
  background: rgba(255,255,255,.94); backdrop-filter: blur(16px);
  border-top: 1px solid ${color.border};
  padding: 8px 10px calc(8px + env(safe-area-inset-bottom));
  justify-content: space-around; gap: 4px;
}
.bottom-nav a {
  flex: 1; text-align: center; font-size: 11px; font-weight: 600;
  color: ${color.textSecondary}; text-decoration: none; padding: 6px 4px; border-radius: 10px;
}
.bottom-nav a.on { color: ${color.blueDark}; background: ${color.blueSoft}; }

.section {
  scroll-margin-top: 90px; padding-top: 30px; margin-top: 12px;
  border-top: 1px solid ${color.borderSoft};
}
.section:first-child { border-top: 0; padding-top: 0; margin-top: 0; }
.section h2 {
  margin: 0; font-family: ${font.sans};
  font-size: 25px; font-weight: 600; letter-spacing: -.03em; color: ${color.inkDeep};
}
.section .lead {
  margin: 8px 0 0; font-size: 15.5px; line-height: 1.55;
  color: ${color.textSecondary}; font-style: italic;
}
.muted { color: ${color.textSecondary}; }
.faint { color: ${color.textFaint}; }

/* CardShell */
.list { display: grid; gap: 12px; }
.feed-card, .score, .check, .form, .rail-panel, .mosaic-tile {
  border-radius: ${radius.card}px;
  background: ${color.surface};
  border: 1px solid ${color.border};
  box-shadow: ${shadow.card};
  /* Fully opaque on first paint - no entrance fade (SSR must not capture mid-animation). */
  opacity: 1;
}
a.feed-card {
  display: grid; grid-template-columns: auto 1fr auto; gap: 16px; align-items: start;
  padding: 16px 26px; color: inherit; text-decoration: none; transition: border-color .16s ease, box-shadow .16s ease;
}
a.feed-card:hover { color: inherit; border-color: #cfdcec; box-shadow: 0 12px 28px -16px rgba(16,38,72,.24); }

.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0;
}
.hero-search {
  display: flex; justify-content: center; width: 100%; max-width: 100%;
  margin: 8px 0 10px; box-sizing: border-box;
}
.hero-search-form {
  box-sizing: border-box;
  width: min(100%, 720px); max-width: 100%;
  min-height: 60px;
  display: flex; align-items: center; gap: 12px;
  padding: 8px 10px 8px 20px; border-radius: 18px;
  background: ${color.surface}; border: 1px solid ${color.borderCard};
  box-shadow: ${shadow.card};
}
.hero-search-form input[type="search"] {
  box-sizing: border-box;
  flex: 1 1 auto; min-width: 0; width: 100%;
  border: 0; outline: none; background: transparent;
  font-size: 18px; line-height: 1.3; color: ${color.ink}; padding: 12px 0;
}
.hero-search-form input::placeholder { color: ${color.textDim}; }
.hero-search-form .btn-primary {
  box-sizing: border-box;
  flex: 0 0 auto; height: 44px; padding: 0 22px; font-size: 15px;
}
.use-chips-shell {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  max-width: 100%;
  box-sizing: border-box;
}
.use-chips {
  display: flex; flex-wrap: wrap; gap: 8px; max-width: 100%;
  padding: 4px 2px 12px; box-sizing: border-box; min-width: 0;
}
.use-chip {
  flex: none; display: inline-flex; align-items: center; height: 34px; padding: 0 14px;
  border-radius: 999px; border: 1px solid ${color.borderCard};
  background: ${color.surface}; color: ${color.textStrong};
  font-size: 13.5px; font-weight: 600; text-decoration: none; white-space: nowrap;
}
.use-chip:hover { border-color: #c7d5e6; color: ${color.ink}; background: #f6f9fc; }
.use-chip.on, .use-chip:focus-visible {
  background: ${color.blueSoft}; border-color: #c5d6f5; color: ${color.blueDark};
  outline: none;
}
.use-chip:focus-visible { box-shadow: 0 0 0 3px rgba(47,107,232,.25); }
.use-chips-more {
  display: none;
  flex: none;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid ${color.borderCard};
  background: ${color.surface};
  color: ${color.textStrong};
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: -18px 0 16px ${color.appBg};
  z-index: 1;
  cursor: pointer;
  font-family: inherit;
}
.use-chips-shell.is-expanded .use-chips {
  flex-wrap: wrap;
  overflow: visible;
}
.use-chips-shell.is-expanded::after { display: none; }
.use-chips-shell.is-expanded .use-chips-more {
  box-shadow: none;
  align-self: start;
}
.mosaic-section { width: 100%; min-width: 0; }
.pagination {
  display: flex; flex-wrap: wrap; gap: 12px; align-items: center;
  justify-content: space-between; margin-top: 18px;
}
.pagination-step { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.pagination-nums {
  display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: center;
  font-size: 14px; font-weight: 600;
}
.pagination-num {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 34px; height: 34px; padding: 0 8px; border-radius: 10px;
  border: 1px solid ${color.borderCard}; background: ${color.surface};
  color: ${color.textStrong}; text-decoration: none;
}
.pagination-num:hover { border-color: #c7d5e6; color: ${color.ink}; }
.pagination-current {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 34px; height: 34px; padding: 0 8px; border-radius: 10px;
  background: ${color.blueSoft}; color: ${color.blueDark}; border: 1px solid #c5d6f5;
}
.mosaic {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  /* Fine row track so JS can span tiles by measured height (true masonry). */
  grid-auto-rows: 8px;
  grid-auto-flow: dense;
  gap: 12px;
  align-items: start;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
.mosaic-tile {
  display: flex; flex-direction: column; gap: 8px;
  padding: 16px 18px; color: inherit; text-decoration: none;
  transition: border-color .16s ease, box-shadow .16s ease;
  min-height: 0; min-width: 0; max-width: 100%; box-sizing: border-box;
  overflow: hidden;
  grid-column: span var(--mosaic-cols, 3);
  grid-row: span var(--mosaic-rows, 1);
  justify-content: flex-start;
}
.mosaic-tile:not(.is-rich):not(.is-compact) {
  /* Keep tags under the blurb; empty grid-row height sits below the tile chrome. */
  gap: 7px;
}
.mosaic-tile:hover, .mosaic-tile:focus-visible {
  color: inherit; border-color: #cfdcec;
  box-shadow: 0 12px 28px -16px rgba(16,38,72,.24);
  outline: none;
}
.mosaic-tile:focus-visible { box-shadow: 0 0 0 3px rgba(47,107,232,.28), 0 12px 28px -16px rgba(16,38,72,.24); }
.mosaic-tile.cols-12 { grid-column: span 12; }
.mosaic-tile.cols-11 { grid-column: span 11; }
.mosaic-tile.cols-10 { grid-column: span 10; }
.mosaic-tile.cols-9 { grid-column: span 9; }
.mosaic-tile.cols-8 { grid-column: span 8; }
.mosaic-tile.cols-7 { grid-column: span 7; }
.mosaic-tile.cols-6 { grid-column: span 6; }
.mosaic-tile.cols-5 { grid-column: span 5; }
.mosaic-tile.cols-4 { grid-column: span 4; }
.mosaic-tile.cols-3 { grid-column: span 3; }
.mosaic-tile.cols-2 { grid-column: span 2; }
.mosaic-tile.is-row-fill { grid-column: span var(--mosaic-cols, 12); }
/* Initial row hints before ResizeObserver measures real height (8px tracks). */
.mosaic-tile.rows-2 { grid-row: span 18; min-height: 0; }
.mosaic-tile.rows-1 { grid-row: span 10; }
.mosaic-tile.is-rich {
  min-height: 0; height: auto;
  align-self: start;
}
.mosaic-tile.is-rich .mosaic-rich-grid { flex: 1 1 auto; min-height: 0; }
.mosaic-tile.is-compact {
  padding: 12px 14px; gap: 6px; min-height: 0;
  align-self: start; height: auto;
  grid-row: span 8;
}
.mosaic-tile.is-compact .mosaic-title { font-size: 15px; }
.mosaic-tile.is-compact .mosaic-body { display: none; }
.mosaic-tile.is-compact .mosaic-pills { margin-top: 2px; }
.mosaic-kicker {
  margin: 0; font-family: ${font.mono}; font-size: 9.5px; letter-spacing: .08em;
  text-transform: uppercase; color: ${color.blueDark};
}
.mosaic-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mosaic-rank {
  font-family: ${font.mono}; font-size: 11px; letter-spacing: .04em;
  color: ${color.textDim}; font-weight: 500;
}
.score-badge {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 42px; height: 28px; padding: 0 9px; border-radius: 999px;
  font-family: ${font.mono}; font-size: 13px; font-weight: 700;
  border: 1px solid transparent; letter-spacing: -.02em;
}
.score-badge.band-green { background: #1f7a3a; color: #ffffff; border-color: #186430; }
.score-badge.band-amber { background: #b86a0a; color: #ffffff; border-color: #9a5808; }
.score-badge.band-red { background: #c6284a; color: #ffffff; border-color: #a61f3c; }
.score-badge.band-grey { background: #e8edf3; color: #4a5764; border-color: #d0d8e2; }
.mosaic-title-link {
  color: inherit; text-decoration: none; min-width: 0;
}
.mosaic-title-link:hover { color: inherit; }
.mosaic-title {
  margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -.02em; color: ${color.inkDeep};
  line-height: 1.25;
  overflow-wrap: anywhere; word-break: break-word; min-width: 0;
  display: block;
}
.mosaic-tile.size-hero .mosaic-title, .mosaic-tile.size-wide .mosaic-title { font-size: 20px; }
.mosaic-body {
  margin: 0; color: ${color.textSecondary}; font-size: 14px; line-height: 1.45;
  min-width: 0;
  overflow-wrap: break-word; word-break: normal; hyphens: none;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3;
  overflow: hidden;
  /* Prefer breaking only between words when the clamp truncates. */
  text-wrap: pretty;
}
.mosaic-tile.is-rich .mosaic-body { -webkit-line-clamp: 5; }
.mosaic-tile.is-rich .mosaic-rich-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 10px 16px;
  align-items: start;
  min-width: 0;
}
.mosaic-tile.is-rich .mosaic-rich-main {
  min-width: 0; display: grid; gap: 8px; align-content: start;
}
.mosaic-tile.is-rich .mosaic-rich-side {
  min-width: 0; display: grid; gap: 8px;
  align-content: start;
}
.mosaic-findings {
  list-style: none; margin: 2px 0 0; padding: 0;
  display: grid; gap: 6px;
}
.mosaic-findings-empty { margin: 0; font-size: 12.5px; }
.mosaic-finding {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 2px 8px;
  font-size: 12.5px; line-height: 1.35;
  min-width: 0;
}
.mosaic-finding-status {
  grid-row: 1 / span 2; align-self: start;
  font-family: ${font.mono}; font-size: 10px; letter-spacing: .04em;
  text-transform: uppercase; font-weight: 700;
  padding: 2px 6px; border-radius: 6px;
  background: ${color.surfaceSunken}; color: ${color.textDim};
}
.mosaic-finding.status-fail .mosaic-finding-status { background: #fde8ee; color: #a61f3c; }
.mosaic-finding.status-warn .mosaic-finding-status { background: #fff1db; color: #9a5808; }
.mosaic-finding.status-pass .mosaic-finding-status { background: #e5f5ea; color: #186430; }
.mosaic-finding-title {
  font-weight: 600; color: ${color.inkDeep};
  overflow-wrap: anywhere; min-width: 0;
}
.mosaic-finding-summary {
  grid-column: 2; color: ${color.textSecondary};
  overflow-wrap: anywhere; min-width: 0;
}
.mosaic-coverage {
  display: flex; align-items: center; gap: 10px;
  margin-top: 2px; min-width: 0;
}
.mosaic-coverage-track {
  flex: 1 1 auto; min-width: 0; height: 8px; border-radius: 999px;
  background: ${color.surfaceSunken}; overflow: hidden;
}
.mosaic-coverage-bar {
  height: 100%; width: var(--cov, 0%);
  border-radius: inherit; background: ${color.blue};
}
.mosaic-coverage-label {
  flex: none; font-family: ${font.mono}; font-size: 11px;
  letter-spacing: .02em; color: ${color.textDim};
}
.mosaic-subscores {
  display: flex; flex-wrap: nowrap; gap: 10px; align-items: baseline;
  font-size: 12.5px; color: ${color.textStrong}; min-width: 0; white-space: nowrap;
}
.mosaic-subscore { display: inline-flex; align-items: baseline; gap: 4px; min-width: 0; }
.mosaic-subscore-label {
  font-family: ${font.mono}; font-size: 9.5px; letter-spacing: .04em;
  text-transform: uppercase; color: ${color.textDim};
}
.mosaic-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 0; }
.mosaic-tile.is-rich .mosaic-pills { margin-top: 0; }
.mosaic-pills .use-pill { background: ${color.blueSofter}; color: ${color.blueDark}; border-color: #d5e2f8; }
.mosaic-pills .scan-pill { color: ${color.textFaint}; }
.mosaic-meta { margin: 0; font-size: 12.5px; }
.mosaic-safety {
  display: inline-flex; align-items: center; margin-top: 2px;
  font-size: 13.5px; font-weight: 600; color: ${color.inkDeep};
  text-decoration: none;
}
.mosaic-safety:hover { color: ${color.blueDark}; }
.avatar-tile {
  width: 58px; height: 58px; border-radius: 19px; flex: none;
  color: #fff;
  display: grid; place-items: center;
  font-size: 22px; font-weight: 600; letter-spacing: -.02em;
  box-shadow: 0 0 0 4px rgba(47,107,232,.13);
}
.avatar-tile.teal { background: linear-gradient(145deg,#A8F0DC,#12A0A8); box-shadow: 0 0 0 4px rgba(18,160,168,.13); }
.avatar-tile.blue { background: linear-gradient(145deg,#8FD3F4,#2F6BE8); }
.avatar-tile.purple { background: linear-gradient(145deg,#D9C4FF,#6B48D8); box-shadow: 0 0 0 4px rgba(107,72,216,.13); }
.avatar-tile.amber { background: linear-gradient(145deg,#FFE1A8,#C77A16); box-shadow: 0 0 0 4px rgba(199,122,22,.13); }
.avatar-tile.pink { background: linear-gradient(145deg,#FFC9D9,#D6376E); box-shadow: 0 0 0 4px rgba(214,55,110,.12); }
.avatar-tile.olive { background: linear-gradient(145deg,#CFE0A8,#5C8C1F); box-shadow: 0 0 0 4px rgba(92,140,31,.13); }
.avatar-tile.slate { background: linear-gradient(145deg,#D9DEE6,#7C8896); box-shadow: 0 0 0 4px rgba(124,136,150,.12); }
.avatar-tile.navy { background: ${color.navy}; box-shadow: 0 0 0 4px rgba(14,27,61,.08); }
.feed-card h3, .feed-card .feed-title {
  margin: 0 0 4px; font-size: 17px; font-weight: 600; letter-spacing: -.02em; color: ${color.inkDeep};
}
.feed-card .feed-title { font-family: inherit; }
.feed-card .body { margin: 0; color: ${color.textSecondary}; font-size: 14.5px; line-height: 1.45; }
.pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.pill {
  font-size: 11px; padding: 3px 8px; border-radius: 999px;
  background: ${color.surfaceMuted}; color: ${color.textMuted}; border: 1px solid ${color.border};
}
.mini-scores {
  display: flex; flex-direction: column; gap: 6px; font-family: ${font.mono}; font-size: 11px; align-items: flex-end;
}
.mini-scores span {
  padding: 4px 8px; border-radius: 9px; background: ${color.surfaceMuted};
  border: 1px solid ${color.border}; color: ${color.text}; white-space: nowrap;
}

.scores {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px; margin: 8px 0;
}
.score { padding: 18px 18px 16px; }
.score .label {
  font-family: ${font.mono}; font-size: 10px; letter-spacing: .07em;
  text-transform: uppercase; color: ${color.textFaint};
}
.score .num {
  font-family: ${font.sans}; font-size: 2.4rem; font-weight: 600; letter-spacing: -.04em;
  line-height: 1; margin: 8px 0 6px; color: ${color.navy};
}
.score.strong .num { color: ${color.olive}; }
.score.moderate .num { color: ${color.amber}; }
.score.weak .num { color: ${color.pink}; }
.band {
  display: inline-block; font-size: 12px; padding: 2px 8px; border-radius: 999px;
  background: ${color.blueSoft}; color: ${color.blueDark}; font-weight: 600;
}

.check { padding: 14px 16px; margin-bottom: 10px; }
.check header { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
.status { font-family: ${font.mono}; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
.status.pass { color: ${color.olive}; }
.status.warn { color: ${color.amber}; }
.status.fail { color: ${color.pink}; }
.status.skip { color: ${color.textFaint}; }
.evidence {
  margin: 10px 0 0; padding: 10px 12px; background: ${color.surfaceMuted};
  border-radius: 12px; border: 1px solid ${color.border};
  font-family: ${font.mono}; font-size: 11px; overflow: auto; white-space: pre-wrap; color: ${color.text};
}

.form {
  display: grid; gap: 12px; max-width: 560px; padding: 18px;
}
.form label { display: grid; gap: 4px; font-size: 13px; font-weight: 600; color: ${color.text}; }
.form input, .form textarea, .form select {
  font: inherit; font-weight: 400; padding: 10px 12px; border-radius: 12px;
  border: 1px solid ${color.borderInput}; background: #fff; color: ${color.ink};
}
.hp { position: absolute; left: -9999px; opacity: 0; height: 0; overflow: hidden; }
.limitations { font-size: 14.5px; color: ${color.textSecondary}; padding-left: 1.1rem; }
.limitations li { margin-bottom: 6px; }

.rail-panel { padding: 18px; }
.rail-panel .kicker {
  font-family: ${font.mono}; font-size: 9.5px; letter-spacing: .07em; color: ${color.textFaint};
}
.rail-panel h3 {
  margin: 10px 0 0; font-size: 15.5px; font-weight: 600; color: ${color.inkDeep}; letter-spacing: -.02em;
}
.rail-panel p { margin: 8px 0 0; font-size: 13px; line-height: 1.5; color: ${color.textSecondary}; }
.rail-panel .links { margin-top: 12px; display: grid; gap: 8px; }
.rail-panel .links a { font-size: 13px; font-weight: 600; color: ${color.inkDeep}; }

.site-foot {
  border-top: 1px solid ${color.borderSoft}; color: ${color.textDim}; font-size: 13.5px;
  background: transparent;
}
.site-foot-inner { max-width: none; width: 100%; margin: 0 auto; padding: 28px; line-height: 1.6; box-sizing: border-box; }
.site-foot a { color: ${color.textSecondary}; }
.site-foot a:hover { color: ${color.blueDark}; }
.site-listed-on {
  margin-top: 10px;
  font-size: 12.5px;
  color: ${color.textDim};
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: baseline;
}
.site-listed-on span { color: ${color.textGhost}; }
.site-listed-on a { color: ${color.textSecondary}; text-decoration: underline; text-underline-offset: 2px; }
.site-listed-on a:hover { color: ${color.blueDark}; }

@media (max-width: 1140px) {
  .shell-3 { grid-template-columns: 200px minmax(0,1fr); }
  .rrail { display: none; }
  .top-inner { padding: 0 20px; height: 68px; gap: 16px; }
  .shell { padding: 24px 20px 100px; gap: 28px; }
  .shell-2 { grid-template-columns: 200px minmax(0,1fr); }
}
.evidence-list {
  list-style: none; margin: .65rem 0 0; padding: 0;
  display: grid; gap: 6px;
  font-size: .85rem; color: ${color.textSecondary};
}
.evidence-list .ev-key {
  display: inline-block; min-width: 7.5rem;
  font-family: ${font.mono}; font-size: 11px; letter-spacing: .02em;
  color: ${color.textDim}; text-transform: lowercase;
}
.evidence-list .ev-val { color: ${color.inkDeep}; word-break: break-word; }

@media (max-width: 760px) {
  .top-inner { padding: 0 12px; height: 48px; gap: 8px; width: 100%; max-width: 100%; }
  .brand { width: auto; flex: 1; min-width: 0; gap: 6px; overflow: hidden; }
  .brand img { height: 24px; flex: none; }
  .wordmark {
    font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 42vw;
  }
  .search { display: none; }
  .top-actions .btn-ghost { display: none; }
  .top-actions .btn-ink { padding: 0 10px; font-size: 12px; height: 32px; }
  .btn-ink { padding: 0 12px; font-size: 13px; }
  /*
   * Root cause (R13): .shell keeps align-items:start from the desktop rule.
   * As a column flex container that left maincol content-sized, so mosaic
   * 1fr tracks resolved against max-content (~590px × 2 ≈ 1189px) and clipped
   * the search box / chips / tiles on the right. Stretch + width constraints
   * give the grid a definite container width.
   */
  .shell, .shell-2, .shell-3 {
    display: flex; flex-direction: column; align-items: stretch;
    gap: 10px; padding: 8px 12px 104px;
    width: 100%; max-width: 100%; min-width: 0;
    box-sizing: border-box;
  }
  .rail, .rrail { display: none; }
  .maincol {
    width: 100%; max-width: 100%; min-width: 0; gap: 10px;
    box-sizing: border-box;
  }
  .mast { margin-bottom: 0; }
  .mast h1 {
    font-size: 24px; max-width: none; margin-top: 6px;
    text-wrap: balance;
  }
  .mast .lede { font-size: 14px; max-width: 100%; margin-top: 6px; line-height: 1.45; }
  .tabs { gap: 14px; padding: 0 2px; max-width: 100%; }
  .tabs a, .tabs span { font-size: 15px; height: 32px; }
  .tabs .meta { display: none; }
  a.feed-card { grid-template-columns: auto 1fr; }
  .mini-scores { flex-direction: row; grid-column: 2; justify-content: flex-start; }
  .section, .mosaic-section, .hero-search, .use-chips-shell, .use-chips, .pagination {
    width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box;
  }
  .section h2 { font-size: 18px; margin: 0; }
  .site-foot-inner { padding: 24px 14px 96px; }
  .bottom-nav { display: flex; }
  .maincol, .shell { overflow-x: clip; }
  .hero-search { margin: 2px 0 4px; padding: 0; }
  .hero-search-form {
    flex-direction: column; align-items: stretch;
    width: 100%; max-width: 100%;
    padding: 8px 10px; gap: 6px; min-height: 0; min-width: 0;
    border-radius: 14px;
  }
  .hero-search-form input[type="search"] {
    font-size: 16px; padding: 6px 2px; width: 100%; min-width: 0;
  }
  .hero-search-form .btn-primary { width: 100%; height: 40px; }
  .use-chips-shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }
  .use-chips-shell:not(.is-expanded)::after {
    content: "";
    position: absolute;
    top: 0; bottom: 8px; right: 58px;
    width: 40px;
    pointer-events: none;
    background: linear-gradient(to right, transparent, ${color.appBg});
    z-index: 1;
  }
  .use-chips {
    flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch;
    scrollbar-width: thin; padding: 2px 8px 6px 2px;
  }
  .use-chips-more { display: inline-flex; }
  .mosaic-subscores { gap: 8px; font-size: 12px; }
  .mosaic-tile.is-compact { min-height: 0; }
  .mosaic {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: 8px;
    gap: 10px;
    width: 100%; max-width: 100%; min-width: 0;
  }
  /* Clamp column spans to the 2-col mobile track; row spans stay JS-measured. */
  .mosaic-tile {
    min-width: 0; max-width: 100%;
  }
  .mosaic-tile.is-rich .mosaic-rich-grid { grid-template-columns: 1fr; }
  .mosaic-tile.cols-12,
  .mosaic-tile.cols-6,
  .mosaic-tile.cols-4,
  .mosaic-tile.size-hero,
  .mosaic-tile.size-wide { grid-column: span 2; min-height: 0; }
  .mosaic-tile.cols-3,
  .mosaic-tile.cols-2,
  .mosaic-tile.size-mid,
  .mosaic-tile.size-compact,
  .mosaic-tile.is-compact { grid-column: span 1; min-height: 0; }
  /* Lone / row-fill tiles still take the full mobile row. */
  .mosaic-tile.cols-12.is-compact,
  .mosaic-tile.is-row-fill { grid-column: span 2; }
}
@media (max-width: 420px) {
  /* Keep Connect visible; hide Submit (still in bottom nav). */
  .top-actions .btn-ghost { display: none; }
  .top-actions { display: flex; }
  .top-actions .btn-ink { padding: 0 10px; font-size: 12px; height: 34px; }
  .wordmark { max-width: 34vw; }
}
`;
