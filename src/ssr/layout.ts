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
import { DESIGN_CSS } from '@/ssr/designCss';
import { PAGES_CSS } from '@/ssr/pagesCss';
import { stripEmDashes } from '@/ssr/textClip';

export { stripEmDashes };

const ICON_SEARCH = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><circle cx="7" cy="7" r="4.5"></circle><path d="M10.5 10.5 14 14"></path></svg>`;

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
  | 'directory'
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
  return stripEmDashes(value)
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
  // Home is only active on `/`. Directory and safety/listing pages get their own state.
  const home = active === 'home' || !active;
  const docs = active === 'methodology' || active === 'privacy';
  const directory = active === 'directory';
  const listing = active === 'listing';
  const ghost = color.textGhost;
  const activeStroke = color.blueDark;
  const dirStyle = directory
    ? 'margin-top:12px;text-align:center;font-weight:600;color:#1E4FC0'
    : 'margin-top:12px;text-align:center';
  const listingHint = listing
    ? `<p class="rail-card-body" style="margin-top:10px;color:${color.blueDark};font-weight:600">Safety report</p>`
    : '';

  return `<aside class="rail" aria-label="Primary">
    ${navItem({ href: '/', label: 'Home', active: home && !docs && !directory && !listing, icon: iconHome(home && !docs && !directory && !listing ? activeStroke : ghost) })}
    ${navItem({ label: 'Explore', soon: true, icon: iconExplore(ghost) })}
    ${navItem({ label: 'Igloos', soon: true, icon: iconIgloo(ghost) })}
    ${navItem({ label: 'Marketplace', soon: true, icon: iconMarket(ghost) })}
    ${navItem({ href: '/methodology', label: 'Docs', active: docs, icon: iconDocs(docs ? activeStroke : ghost) })}
    <div class="rail-card">
      <div class="rail-card-kicker">TRUST INDEX</div>
      <p class="rail-card-body">Scored with public evidence.</p>
      <a class="btn-ink hov-dark" href="/submit" style="margin-top:14px;width:100%">Submit a listing</a>
      <a class="rail-card-link${directory ? ' on' : ''}" href="/directory" style="${dirStyle}"${directory ? ' aria-current="page"' : ''}>Browse the directory</a>
      ${listingHint}
      <a class="rail-card-link" href="/archive" style="margin-top:8px;text-align:center">Agent archive</a>
    </div>
  </aside>`;
}

/** Strip tags for meta / Open Graph / Twitter descriptions (never put raw HTML in meta). */
export function stripHtmlToText(html: string, max = 280): string {
  const plain = stripEmDashes(html)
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
  /** Override canonical path (e.g. consolidate is-safe pages onto the safety report URL). */
  canonicalPath?: string;
  breadcrumbs?: Array<{ name: string; path: string }>;
  /**
   * When true (default for non-root paths), advertise path.md / path.json alternates.
   * Set false for pages that do not serve machine-readable twins (including 404s).
   */
  machineReadable?: boolean;
  /** Homepage uses a centred single-column shell without the left rail. */
  shell?: 'home' | 'default';
  /** Inline script that sets window.__AISKIMO_TOOLS__ before /aiskimo-ui.js. */
  toolsBootstrap?: string;
  /** Extra CSS appended after DESIGN_CSS (e.g. safety-report.css). */
  extraCss?: string;
  /** When true, also load design v4 pages.css (listing, connect, search, …). */
  pagesCss?: boolean;
  /** When true, load aiskimo-pages.js + aiskimo-nav.js after aiskimo-ui.js. */
  pagesJs?: boolean;
  /** Root page wrapper class. Default `pg`. Safety report uses `pg sr`. */
  pgClass?: string;
  /** Optional class on `<main>` (design safety report uses `wrap`). */
  mainClass?: string;
}): string {
  const origin = opts.origin.replace(/\/$/, '');
  const canonical = `${origin}${opts.canonicalPath ?? opts.path}`;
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
  const isHomeShell = opts.shell === 'home' || opts.path === '/';
  const shellClass = isHomeShell
    ? 'shell shell-home'
    : opts.rightRail
      ? 'shell shell-3'
      : 'shell shell-2';
  const overflowCss = `
.tile h3,.b span{overflow:hidden;text-overflow:ellipsis;max-width:100%}
.tile .ds{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden}
.me .ds{-webkit-line-clamp:3}.sm h3{-webkit-line-clamp:2;display:-webkit-box;-webkit-box-orient:vertical}
.map .c{min-width:0;overflow:hidden}.map .c em{white-space:normal;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:1.15;font-size:11px}
.mt .de{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.mos.list{grid-template-columns:repeat(auto-fill,minmax(260px,1fr));grid-auto-rows:auto}
.mos.list .tile{grid-column:auto!important;grid-row:auto!important}
a.b,a.b:hover,a.b:focus-visible,a.b:visited,a.open,a.open:hover,a.open:focus-visible,a.open:visited{text-decoration:none!important;color:inherit}
a.chip,a.chip:hover,a.chip:focus-visible,a.chip:visited{position:relative;z-index:1;text-decoration:none;color:inherit}
.key a[data-type]{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:99px;border:0;background:none;box-shadow:none;font-size:14px;font-weight:500;color:#22303D;cursor:pointer;text-decoration:none;flex:1 0 auto;justify-content:center}
.key a[data-type]:hover{background:rgba(255,255,255,.5);color:#22303D}
.key a[data-type][aria-pressed="true"]{background:#fff;color:#16181D;font-weight:600;box-shadow:0 1px 3px rgba(16,38,72,.16),0 4px 12px -4px rgba(16,38,72,.2)}
.band .sh h1{font-size:40px;line-height:44px;font-weight:700;letter-spacing:-.04em;color:#16181D;margin:0}
@media (max-width:760px){.band .sh h1{font-size:32px;line-height:36px}.key a[data-type],.key a[data-type]:hover{flex:none;background:#fff;box-shadow:0 0 0 1px rgba(16,38,72,.08)}.key a[data-type][aria-pressed="true"]{background:#16181D;color:#fff;box-shadow:none}}
.tile .ft .lk{position:relative;z-index:1;min-height:28px;font-size:14px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
`;
  const fontPreload = `
  <link rel="preload" href="/fonts/geist-400.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="/fonts/geist-600.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="/fonts/geist-700.woff2" as="font" type="font/woff2" crossorigin />`;

  const designModal = `<div class="ov" hidden><div class="fold" role="dialog" aria-modal="true" aria-labelledby="mdt" tabindex="-1"></div></div>`;
  const toolsBoot = opts.toolsBootstrap ?? '';
  const extraCss = opts.extraCss ?? '';
  const pgClass = opts.pgClass ?? 'pg';
  const mainClassAttr = opts.mainClass ? ` class="${escapeHtml(opts.mainClass)}"` : '';

  const designFooter = `<footer class="foot"><div class="wrap">
    <div><a class="logo" href="/"><img src="${escapeHtml(logoSrc)}" alt="">AIskimo</a>
      <p>Operated by AI×CYBER. Automated scores with evidence. Not a penetration test or certification.</p>
      ${listedOnStrip()}
    </div>
    <nav class="fl4" aria-label="Footer">
      <div><a href="/directory">Directory</a><a href="/checked">Checked</a><a href="/agent-security">Agent security</a><a href="/security-skills">Security skills</a></div>
      <div><a href="/threat-gauge">Threat gauge</a><a href="/check">Check</a><a href="/about">About</a><a href="/methodology">Methodology</a></div>
      <div><a href="/connect">MCP setup</a><a href="/archive">Archive</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div>
      <div><a href="${COMPANY_URL}">aixcyber.com</a><a href="${COMPANY_LINKEDIN}">LinkedIn</a><a href="/sitemap.xml">Sitemap</a><a href="/llms.txt">llms.txt</a></div>
    </nav>
  </div></footer>`;

  const designHeader = `<header class="hdr"><div class="wrap">
    <a class="logo" href="/" aria-label="AIskimo home"><img src="${escapeHtml(logoSrc)}" alt="">AIskimo</a>
    <form class="hs" action="/search" method="get" role="search" data-typeahead data-header-search>
      ${ICON_SEARCH}<input type="search" name="q" placeholder="Search tools" aria-label="Search tools" autocomplete="off" />
    </form>
    <div class="act"><a class="btn" href="/submit">Submit a listing</a><a class="btn k" href="/connect">Connect an agent</a></div>
  </div></header>`;

  const pagesCssBlock = opts.pagesCss ? PAGES_CSS : '';
  const pagesScripts = opts.pagesJs
    ? `<script src="/aiskimo-pages.js" defer></script>\n<script src="/aiskimo-nav.js" defer></script>`
    : `<script src="/aiskimo-nav.js" defer></script>`;

  if (isHomeShell) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDescription)}" />
  ${opts.noindex ? '<meta name="robots" content="noindex,follow" />' : ''}
  <link rel="canonical" href="${escapeHtml(canonical)}" />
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
  ${fontPreload}
  <style>${DESIGN_CSS}${overflowCss}${pagesCssBlock}${extraCss}</style>
  ${jsonLd}
</head>
<body>
<div class="${escapeHtml(pgClass)}" id="top">
  ${designHeader}
  <main${mainClassAttr}>${opts.body}</main>
  ${designFooter}
  ${designModal}
</div>
${toolsBoot}
<script src="/aiskimo-ui.js" defer></script>
${pagesScripts}
<!--cf-web-analytics-->
</body>
</html>`;
  }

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
  ${fontPreload}
  <style>${CSS}\n${DESIGN_CSS}${overflowCss}</style>
  ${jsonLd}
</head>
<body class="page-app">
  <header class="top">
    <div class="top-inner">
      <a class="brand" href="/">
        <img src="${escapeHtml(logoSrc)}" alt="AIskimo" height="34" width="43" />
        <span class="wordmark">AIskimo</span>
      </a>
      <form class="search top-search" action="/search" method="get" role="search" data-typeahead data-header-search>
        <span class="search-ico">${ICON_SEARCH}</span>
        <input type="search" name="q" placeholder="Search tools" aria-label="Search listings" autocomplete="off" />
      </form>
      <div class="top-spacer"></div>
      <div class="top-actions">
        <a class="btn-ghost top-submit" href="/submit">Submit a listing</a>
        <a class="btn-ink hov-dark top-connect" href="/connect">Connect an agent</a>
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
    <a href="/" class="${opts.active === 'home' ? 'on' : ''}">Home</a>
    <a href="/directory" class="${opts.active === 'directory' || opts.active === 'listing' ? 'on' : ''}">Directory</a>
    <a href="/connect" class="${opts.active === 'mcp' ? 'on' : ''}">Connect</a>
    <a href="/submit" class="${opts.active === 'submit' ? 'on' : ''}">Submit</a>
    <a href="/methodology" class="${opts.active === 'methodology' || opts.active === 'privacy' ? 'on' : ''}">Docs</a>
  </nav>

  ${designFooter}
  ${designModal}
  ${toolsBoot}
  <script src="/aiskimo-ui.js" defer></script>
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
  /* 4-col desktop: large 2x2, wide 2x1, tall 1x2, small 1x1. CSS only; no JS spans. */
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 168px;
  grid-auto-flow: dense;
  gap: 8px;
  align-items: stretch;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
.mosaic-tile {
  display: flex; flex-direction: column; gap: 6px;
  padding: 14px 16px; color: inherit; text-decoration: none;
  transition: border-color .16s ease, box-shadow .16s ease;
  min-height: 0; min-width: 0; max-width: 100%; height: 100%;
  box-sizing: border-box;
  overflow: hidden;
  justify-content: space-between;
}
.mosaic-tile.size-large { grid-column: span 2; grid-row: span 2; }
.mosaic-tile.size-wide { grid-column: span 2; grid-row: span 1; }
.mosaic-tile.size-tall { grid-column: span 1; grid-row: span 2; }
.mosaic-tile.size-small { grid-column: span 1; grid-row: span 1; }
.mosaic-tile:not(.is-rich):not(.is-compact) { gap: 6px; }
.mosaic-tile:hover, .mosaic-tile:focus-visible {
  color: inherit; border-color: #cfdcec;
  box-shadow: 0 12px 28px -16px rgba(16,38,72,.24);
  outline: none;
}
.mosaic-tile:focus-visible { box-shadow: 0 0 0 3px rgba(47,107,232,.28), 0 12px 28px -16px rgba(16,38,72,.24); }
.mosaic-tile.is-rich {
  min-height: 0;
}
.mosaic-tile.is-rich .mosaic-rich-grid { flex: 1 1 auto; min-height: 0; overflow: hidden; }
.mosaic-tile.is-compact {
  padding: 12px 14px; gap: 6px; min-height: 0;
  justify-content: space-between;
}
.mosaic-tile.is-compact .mosaic-title { font-size: 15px; }
.mosaic-tile.is-compact .mosaic-body { display: none; }
.mosaic-tile.is-compact .mosaic-pills { margin-top: 0; }
.mosaic-tile.size-small .mosaic-findings,
.mosaic-tile.size-small .mosaic-coverage,
.mosaic-tile.size-small .mosaic-subscores,
.mosaic-tile.size-small .mosaic-safety { display: none; }
.mosaic-tile.size-tall .mosaic-rich-grid { grid-template-columns: 1fr; }
.mosaic-tile.size-wide .mosaic-findings { gap: 4px; margin-top: 0; }
.mosaic-tile.size-wide .mosaic-finding { font-size: 11.5px; }
.mosaic-tile.size-wide .mosaic-finding-summary { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden; }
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
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  overflow: hidden;
}
.mosaic-tile.size-large .mosaic-title, .mosaic-tile.size-wide .mosaic-title { font-size: 20px; }
.mosaic-body {
  margin: 0; color: ${color.textSecondary}; font-size: 14px; line-height: 1.45;
  min-width: 0; flex: 1 1 auto;
  overflow-wrap: break-word; word-break: normal; hyphens: none;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  overflow: hidden;
  text-wrap: pretty;
}
.mosaic-tile.size-large .mosaic-body { -webkit-line-clamp: 5; }
.mosaic-tile.size-wide .mosaic-body { -webkit-line-clamp: 2; }
.mosaic-tile.size-tall .mosaic-body { -webkit-line-clamp: 6; }
.mosaic-tile.is-rich .mosaic-body { -webkit-line-clamp: 5; flex: 1 1 auto; }
.mosaic-tile.is-rich .mosaic-rich-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 8px 14px;
  align-items: stretch;
  min-width: 0;
  flex: 1 1 auto;
}
.mosaic-tile.is-rich .mosaic-rich-main {
  min-width: 0; display: flex; flex-direction: column; gap: 6px;
  justify-content: space-between; min-height: 0;
}
.mosaic-tile.is-rich .mosaic-rich-side {
  min-width: 0; display: grid; gap: 6px; align-content: space-between;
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
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: auto;
    gap: 10px;
    width: 100%; max-width: 100%; min-width: 0;
  }
  /* Single column: natural heights, no row/col spans. */
  .mosaic-tile,
  .mosaic-tile.size-large,
  .mosaic-tile.size-wide,
  .mosaic-tile.size-tall,
  .mosaic-tile.size-small,
  .mosaic-tile.is-compact {
    grid-column: 1 / -1;
    grid-row: auto;
    height: auto;
    min-width: 0; max-width: 100%;
  }
  .mosaic-tile.is-rich .mosaic-rich-grid { grid-template-columns: 1fr; }
  .mosaic-tile.size-small .mosaic-findings,
  .mosaic-tile.size-small .mosaic-coverage,
  .mosaic-tile.size-small .mosaic-subscores,
  .mosaic-tile.size-small .mosaic-safety { display: revert; }
}
@media (max-width: 420px) {
  /* Keep Connect visible; hide Submit (still in bottom nav). */
  .top-actions .btn-ghost { display: none; }
  .top-actions { display: flex; }
  .top-actions .btn-ink { padding: 0 10px; font-size: 12px; height: 34px; }
  .wordmark { max-width: 34vw; }
}

/* ----- Round 21 redesign ----- */
.top-connect-compact { display: none; }
.shell-home {
  grid-template-columns: minmax(0, 1fr);
  max-width: 1120px; margin: 0 auto; padding: 28px 24px 72px;
}
.page-home .rail, .page-home .bottom-nav { display: none; }
.home-hero {
  text-align: center; padding: 28px 0 8px;
  display: flex; flex-direction: column; align-items: center; gap: 14px;
}
.hero-eyebrow {
  margin: 0; font-family: ${font.mono}; font-size: 11px; letter-spacing: .12em;
  text-transform: uppercase; color: ${color.blue}; font-weight: 500;
}
.home-hero h1 {
  margin: 0; font-size: clamp(2rem, 4.2vw, 3.15rem); font-weight: 700;
  letter-spacing: -.04em; line-height: 1.08; color: ${color.ink};
  max-width: 16ch;
}
.hero-sub {
  margin: 0; max-width: 520px; font-size: 16.5px; line-height: 1.55;
  color: ${color.textSecondary};
}
.section-head {
  display: flex; align-items: flex-end; justify-content: space-between; gap: 16px;
  flex-wrap: wrap; margin-bottom: 16px;
}
.section-head .lead { margin: 6px 0 0; font-style: normal; }
.section-link {
  font-size: 14.5px; font-weight: 600; color: ${color.blue}; white-space: nowrap;
}
.section-link:hover { color: ${color.blueDark}; }
.mosaic-wrap { margin-top: 4px; }
.mosaic-tile.is-white { background: ${color.surface}; color: ${color.ink}; }
.mosaic-tile.is-solid .mosaic-title { color: inherit; }
.mosaic-tile.is-solid .mosaic-rank,
.mosaic-tile.is-solid .mosaic-trust-inline { color: inherit; opacity: .85; }
.mosaic-trust-inline {
  font-family: ${font.mono}; font-size: 18px; font-weight: 700; letter-spacing: -.02em;
}
.mosaic-pills-dark .pill {
  background: rgba(16,21,28,.22); border-color: transparent; color: inherit;
  backdrop-filter: blur(4px);
}
.mosaic-rich-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  min-width: 0;
}
.mosaic-rich-copy { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 6px; }
.mosaic-rich-foot {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: auto;
}
.mosaic-score-row {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px;
  margin: 4px 0;
}
.trust-block {
  flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center;
  color: #fff; border-radius: 14px; padding: 10px 12px; min-width: 72px;
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.08);
}
.trust-block-label {
  font-family: ${font.mono}; font-size: 9px; letter-spacing: .12em; font-weight: 500;
  opacity: .9;
}
.trust-block-num {
  font-family: ${font.mono}; font-weight: 700; letter-spacing: -.04em; line-height: 1;
  font-size: 28px; margin-top: 4px;
}
.trust-block.size-lg { min-width: 96px; padding: 14px 16px; border-radius: 16px; }
.trust-block.size-lg .trust-block-num { font-size: 42px; }
.trust-block.size-sm { min-width: 64px; padding: 8px 10px; }
.trust-block.size-sm .trust-block-num { font-size: 22px; }
.mosaic-coverage {
  display: grid; grid-template-columns: auto minmax(0,1fr) auto;
  align-items: center; gap: 8px; flex: 1 1 180px; min-width: 0;
}
.mosaic-coverage-label, .mosaic-coverage-value {
  font-family: ${font.mono}; font-size: 10px; letter-spacing: .04em; color: ${color.textMuted};
}
.mosaic-coverage-track {
  position: relative; height: 10px; border-radius: 999px;
  background: ${color.surfaceSunken}; overflow: hidden;
  display: flex;
}
.mosaic-coverage-bar {
  height: 100%; width: var(--cov, 0%); background: ${color.blue};
  border-radius: 999px 0 0 999px; flex: none;
}
.mosaic-coverage-hatch {
  flex: 1 1 auto; height: 100%;
  background: repeating-linear-gradient(
    -45deg, transparent, transparent 3px, rgba(16,21,28,.08) 3px, rgba(16,21,28,.08) 6px
  );
}
.mosaic-coverage-tick {
  position: absolute; left: 60%; top: -2px; bottom: -2px; width: 2px;
  background: ${color.ink}; opacity: .55; border-radius: 1px;
}
.mosaic-finding-status {
  background: transparent; border: 1px solid ${color.borderStrong};
  color: ${color.textMuted};
}
.mosaic-finding.status-pass .mosaic-finding-status {
  background: #2f6be8; border-color: #2f6be8; color: #fff;
}
.mosaic-finding.status-warn .mosaic-finding-status {
  background: #c48a1a; border-color: #c48a1a; color: #fff;
}
.mosaic-finding.status-fail .mosaic-finding-status {
  background: #c6284a; border-color: #c6284a; color: #fff;
}
.mosaic-finding.status-unknown .mosaic-finding-status {
  background: transparent; border-color: ${color.borderStrong}; color: ${color.textMuted};
}
.emap {
  margin: 4px 0 2px; min-width: 0;
}
.emap-split {
  display: grid; grid-template-columns: 1fr 1fr; gap: 8px; min-width: 0;
}
.emap-pillar-label {
  margin: 0 0 4px; font-family: ${font.mono}; font-size: 9px; letter-spacing: .08em;
  text-transform: uppercase; color: ${color.textFaint};
}
.emap-blocks {
  display: flex; flex-wrap: wrap; gap: 3px; min-height: 72px; align-content: stretch;
}
.emap-block {
  display: flex; flex-direction: column; justify-content: space-between;
  min-width: 0; min-height: 34px; padding: 5px 6px; border-radius: 8px;
  color: #fff; font-size: 9.5px; line-height: 1.2;
}
.emap-block.status-pass { background: #2f6be8; }
.emap-block.status-warn { background: #c48a1a; }
.emap-block.status-fail { background: #c6284a; }
.emap-block.status-unknown,
.emap-block.status-skip,
.emap-block.status-unchecked {
  background: repeating-linear-gradient(
    -45deg, #d7e0ea, #d7e0ea 3px, #e8eef5 3px, #e8eef5 6px
  );
  color: ${color.textMuted}; border: 1px solid ${color.border};
}
.emap-glyph { font-weight: 700; font-size: 11px; }
.emap-label { font-family: ${font.mono}; font-size: 8.5px; letter-spacing: .02em; }
.emap-caption {
  margin: 6px 0 0; font-family: ${font.mono}; font-size: 10px;
  color: ${color.textFaint}; letter-spacing: .02em;
}
.type-filters {
  display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 12px;
}
.type-filter {
  display: inline-flex; align-items: center; gap: 7px;
  height: 34px; padding: 0 12px; border-radius: 999px;
  border: 1px solid ${color.borderCard}; background: ${color.surface};
  color: ${color.textStrong}; font-size: 13px; font-weight: 600;
  cursor: pointer; font-family: inherit;
}
.type-filter.on { background: ${color.blueSoft}; border-color: #c5d6f5; color: ${color.blueDark}; }
.type-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.dir-pills {
  display: flex; flex-wrap: wrap; gap: 8px;
}
.dir-pill {
  display: inline-flex; align-items: center; gap: 10px;
  height: 36px; padding: 0 12px; border-radius: 999px;
  text-decoration: none; font-size: 13px; font-weight: 600;
  max-width: 100%;
}
.dir-pill:hover { filter: brightness(1.05); color: inherit; }
.dir-pill-name {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px;
}
.dir-pill-score { font-family: ${font.mono}; font-size: 12px; opacity: .9; }
.dir-pills.is-filtering .dir-pill.is-dim {
  opacity: .28; filter: grayscale(.4);
}
.more-cta { margin-top: 22px; display: flex; justify-content: center; }
.review-band {
  margin-top: 40px; padding: 36px 28px; border-radius: 24px;
  background: ${color.navy}; color: #fff;
}
.review-band-inner {
  display: grid; grid-template-columns: minmax(0,1fr) minmax(260px,360px);
  gap: 28px; align-items: start;
}
.review-copy h2 { margin: 0; color: #fff; font-size: 28px; letter-spacing: -.03em; }
.review-copy p { color: rgba(255,255,255,.78); font-size: 15.5px; line-height: 1.55; }
.review-email a { color: #fff; font-weight: 600; }
.review-form {
  background: #fff; color: ${color.ink}; border-radius: 18px; padding: 18px;
  box-shadow: ${shadow.raised};
}
.review-form .consent {
  display: flex; gap: 8px; align-items: flex-start; font-weight: 500; font-size: 12.5px;
  color: ${color.textSecondary};
}
.hero-suggest {
  list-style: none; margin: 8px auto 0; padding: 6px;
  width: min(100%, 720px); max-width: 100%;
  background: ${color.surface}; border: 1px solid ${color.border};
  border-radius: 14px; box-shadow: ${shadow.menu}; text-align: left;
}
.hero-suggest[hidden] { display: none; }
.hero-suggest li { margin: 0; }
.hero-suggest a {
  display: flex; justify-content: space-between; gap: 12px;
  padding: 10px 12px; border-radius: 10px; color: ${color.ink}; text-decoration: none;
  font-weight: 600; font-size: 14px;
}
.hero-suggest a:hover, .hero-suggest a[aria-selected="true"] { background: ${color.blueSoft}; }
.hero-suggest .suggest-score {
  font-family: ${font.mono}; color: ${color.textMuted}; font-weight: 500;
}
.report-modal[hidden] { display: none; }
.report-modal {
  position: fixed; inset: 0; z-index: 80;
  display: grid; place-items: center; padding: 24px;
}
.report-modal-backdrop {
  position: absolute; inset: 0; background: rgba(16,21,28,.48);
}
.report-modal-dialog {
  position: relative; z-index: 1;
  width: min(920px, 100%); max-height: min(90vh, 900px);
  overflow: auto; background: ${color.surface}; border-radius: 22px;
  border: 1px solid ${color.border}; box-shadow: ${shadow.menu};
  padding: 24px 24px 28px;
}
.report-modal-close {
  position: sticky; top: 0; float: right;
  width: 36px; height: 36px; border: 0; border-radius: 10px;
  background: ${color.surfaceSunken}; color: ${color.ink};
  font-size: 22px; line-height: 1; cursor: pointer;
}
.report-hero {
  display: grid; grid-template-columns: auto minmax(0,1fr);
  gap: 18px; align-items: start; margin-bottom: 18px;
}
.report-kicker {
  margin: 0; font-family: ${font.mono}; font-size: 12px; color: ${color.textMuted};
  letter-spacing: .04em;
}
.report-hero h1, #report-modal-title {
  margin: 6px 0 0; font-size: 28px; letter-spacing: -.03em; color: ${color.ink};
}
.report-desc { margin: 8px 0 0; color: ${color.textSecondary}; font-size: 15px; line-height: 1.5; }
.report-findings {
  display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; margin-top: 14px;
}
.report-foot {
  margin-top: 18px; padding-top: 14px; border-top: 1px solid ${color.borderSoft};
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px;
  font-size: 13px; color: ${color.textSecondary};
}
.safety-report .report-hero { margin-top: 8px; }
.foot-brand { margin: 0 0 6px; font-size: 18px; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
@media (max-width: 900px) {
  .review-band-inner { grid-template-columns: 1fr; }
  .emap-split { grid-template-columns: 1fr; }
  .report-findings { grid-template-columns: 1fr; }
}
@media (max-width: 760px) {
  .top-search { display: none; }
  .top-submit { display: none; }
  .top-connect { display: none; }
  .top-connect-compact { display: inline-flex; }
  .top-inner { padding: 0 14px; height: 60px; gap: 10px; }
  .brand { width: auto; }
  .shell-home { padding: 16px 14px 88px; }
  .home-hero { padding-top: 12px; text-align: left; align-items: stretch; }
  .home-hero h1 { max-width: none; font-size: 1.85rem; }
  .hero-sub { font-size: 14.5px; }
  .section-head { align-items: flex-start; }
  .report-modal { padding: 0; place-items: stretch; }
  .report-modal-dialog {
    width: 100%; max-height: 100vh; height: 100vh; border-radius: 0;
    padding: 16px 14px 28px;
  }
  .report-hero {
    grid-template-columns: 1fr;
  }
  .report-hero .trust-block.size-lg {
    width: 100%; min-height: 110px; flex-direction: row;
    justify-content: space-between; align-items: center;
    padding: 16px 18px;
  }
  .report-hero .trust-block.size-lg .trust-block-num { font-size: 48px; margin: 0; }
  .page-home .bottom-nav { display: flex; }
}
`;
