/**
 * Home traffic counter + house placement MOCKUP (screenshots / preview only).
 * Numbers are labelled EXAMPLE DATA. No Cloudflare GraphQL, AE, or KV wiring yet.
 */

import { COMPANY_URL, escapeHtml } from '@/ssr/layout';

/** Example series for the 30-day page-views bar chart (mock only). */
const EXAMPLE_DAILY_VIEWS = [
  980, 1120, 1050, 1280, 1410, 1190, 1320, 1480, 1390, 1560, 1620, 1510, 1700, 1580, 1490, 1810,
  2100, 1920, 1750, 1680, 1590, 1470, 1380, 1520, 1610, 1720, 1840, 1760, 1690, 1870,
];

function flipDigits(value: string, opts?: { size?: 'lg' | 'md' | 'sm' }): string {
  const size = opts?.size ?? 'md';
  const chars = [...value];
  return `<span class="tc-flip tc-flip-${size}" aria-hidden="true">${chars
    .map((ch) =>
      ch === ',' || ch === '.'
        ? `<span class="tc-flip-sep">${escapeHtml(ch)}</span>`
        : `<span class="tc-flip-d">${escapeHtml(ch)}</span>`,
    )
    .join('')}</span>`;
}

function formatInt(n: number): string {
  return n.toLocaleString('en-US');
}

function sparkBars(values: number[]): string {
  const max = Math.max(...values, 1);
  return `<div class="tc-bars" role="img" aria-label="Example page views per day over the last 30 days">${values
    .map((v, i) => {
      const h = Math.max(8, Math.round((v / max) * 72));
      return `<span class="tc-bar" style="height:${h}px" title="Day ${i + 1}: ${formatInt(v)} EXAMPLE"></span>`;
    })
    .join('')}</div>`;
}

/**
 * Mockup CSS for the traffic counter band and house placement card.
 * Uses v4 palette (Geist / Geist Mono, blue accents, soft white cards).
 */
export const TRAFFIC_COUNTER_MOCK_CSS = `
.tc-mock{margin-top:56px}
.tc-mock *{box-sizing:border-box}
.tc-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.tc-banner-tag{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;background:#FFF4E5;color:#9A4B00;font:600 12px/16px Geist,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase}
.tc-banner-note{font:500 13px/18px Geist,system-ui,sans-serif;color:#5B6B7C}
.tc-panel{background:#fff;border-radius:26px;padding:28px 28px 24px;box-shadow:0 0 0 1px rgba(16,38,72,.08),0 12px 32px -18px rgba(16,38,72,.28);margin-bottom:18px}
.tc-panel-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:18px}
.tc-live-dot{width:8px;height:8px;border-radius:50%;background:#1FA971;box-shadow:0 0 0 4px rgba(31,169,113,.18);flex:none}
.tc-live-dot.is-mock{background:#2F6BE8;box-shadow:0 0 0 4px rgba(47,107,232,.16)}
.tc-kicker{font:600 12px/16px Geist,system-ui,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:#1E4FC0}
.tc-edge-top{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:28px;align-items:start}
.tc-mega{font:700 44px/1.05 Geist,system-ui,sans-serif;letter-spacing:-.04em;color:#16181D;margin:0 0 14px}
.tc-mega span{font-weight:600;color:#5B6B7C;font-size:22px;letter-spacing:-.02em}
.tc-flip-row{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}
.tc-flip{display:inline-flex;align-items:center;gap:4px;font-family:"Geist Mono",ui-monospace,monospace}
.tc-flip-d{display:inline-flex;align-items:center;justify-content:center;background:#16181D;color:#fff;border-radius:8px;font-weight:600;box-shadow:inset 0 -2px 0 rgba(255,255,255,.08)}
.tc-flip-lg .tc-flip-d{min-width:34px;height:48px;font-size:28px;padding:0 4px}
.tc-flip-md .tc-flip-d{min-width:26px;height:38px;font-size:22px;padding:0 3px}
.tc-flip-sm .tc-flip-d{min-width:18px;height:28px;font-size:16px;padding:0 2px;border-radius:6px}
.tc-flip-sep{font:600 24px/1 Geist Mono,ui-monospace,monospace;color:#16181D;padding:0 1px}
.tc-flip-lg .tc-flip-sep{font-size:28px}
.tc-flip-sm .tc-flip-sep{font-size:16px}
.tc-label{font:500 13px/18px Geist,system-ui,sans-serif;color:#5B6B7C}
.tc-label strong{color:#16181D;font-weight:600}
.tc-range{font:500 12px/16px "Geist Mono",ui-monospace,monospace;color:#7A8A9A;margin-top:2px}
.tc-stat-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 18px}
.tc-stat{padding:14px 16px;border-radius:16px;background:#F4F7FA;box-shadow:inset 0 0 0 1px rgba(16,38,72,.05)}
.tc-stat-n{font:600 28px/1.1 "Geist Mono",ui-monospace,monospace;letter-spacing:-.03em;color:#16181D}
.tc-stat-l{margin-top:4px;font:500 12px/16px Geist,system-ui,sans-serif;color:#5B6B7C}
.tc-stat-l em{font-style:normal;color:#7A8A9A}
.tc-chart-block{margin-top:22px}
.tc-chart-label{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px}
.tc-bars{display:flex;align-items:flex-end;gap:3px;height:76px;padding:8px 10px 6px;border-radius:14px;background:linear-gradient(180deg,#F7FAFD 0%,#EEF3F8 100%);box-shadow:inset 0 0 0 1px rgba(16,38,72,.05)}
.tc-bar{flex:1 1 0;min-width:0;border-radius:4px 4px 2px 2px;background:linear-gradient(180deg,#5B8CFF 0%,#2F6BE8 100%);opacity:.92}
.tc-road{margin-top:18px;padding-top:16px;border-top:1px solid rgba(16,38,72,.08)}
.tc-road-top{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:8px}
.tc-road-title{font:600 14px/20px Geist,system-ui,sans-serif;color:#16181D}
.tc-road-meta{font:500 13px/18px "Geist Mono",ui-monospace,monospace;color:#1E4FC0}
.tc-track{height:10px;border-radius:999px;background:#E6EDF5;overflow:hidden}
.tc-track>i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#2F6BE8,#5B8CFF)}
.tc-road-note{margin-top:8px;font:500 12px/17px Geist,system-ui,sans-serif;color:#7A8A9A}
.tc-hourly{margin-top:16px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:14px 16px;border-radius:16px;background:#F4F7FA}
.tc-api-note{margin-top:14px;font:500 12px/17px Geist,system-ui,sans-serif;color:#7A8A9A}
.tc-api-note code{font-family:"Geist Mono",ui-monospace,monospace;font-size:11.5px;color:#22303D;background:#EEF3F8;padding:2px 6px;border-radius:6px}
.tc-live-grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.9fr);gap:18px}
.tc-live-card,.tc-ai-card{background:#fff;border-radius:26px;padding:26px;box-shadow:0 0 0 1px rgba(16,38,72,.08),0 12px 32px -18px rgba(16,38,72,.28)}
.tc-live-num{font:700 48px/1 "Geist Mono",ui-monospace,monospace;letter-spacing:-.04em;color:#16181D;margin:10px 0 8px}
.tc-delta{display:inline-flex;align-items:center;gap:6px;font:600 14px/20px Geist,system-ui,sans-serif;color:#1FA971}
.tc-delta::before{content:"";width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:7px solid #1FA971}
.tc-split{margin-top:18px}
.tc-split-bar{display:flex;height:12px;border-radius:999px;overflow:hidden;background:#E6EDF5}
.tc-split-bar>i{display:block;height:100%}
.tc-split-bar .ai{background:#E4572E}
.tc-split-bar .hu{background:#1FA971}
.tc-split-bar .se{background:#16181D}
.tc-split-legend{display:flex;flex-wrap:wrap;gap:10px 16px;margin-top:10px}
.tc-split-legend span{display:inline-flex;align-items:center;gap:7px;font:500 12.5px/16px Geist,system-ui,sans-serif;color:#4A5764}
.tc-split-legend i{width:8px;height:8px;border-radius:50%;flex:none}
.tc-split-legend .ai{background:#E4572E}
.tc-split-legend .hu{background:#1FA971}
.tc-split-legend .se{background:#16181D}
.tc-ai-num{font:700 36px/1.05 "Geist Mono",ui-monospace,monospace;letter-spacing:-.03em;color:#16181D;margin:8px 0 6px}
.tc-share{margin:10px 0 14px}
.tc-share-track{height:6px;border-radius:999px;background:#E6EDF5;overflow:hidden}
.tc-share-track>i{display:block;height:100%;background:#E4572E;border-radius:999px}
.tc-share-meta{margin-top:6px;font:500 12.5px/16px Geist,system-ui,sans-serif;color:#5B6B7C}
.tc-mcp{display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid rgba(16,38,72,.08);border-bottom:1px solid rgba(16,38,72,.08);margin-bottom:12px;font:500 13.5px/18px Geist,system-ui,sans-serif;color:#22303D}
.tc-mcp strong{font-family:"Geist Mono",ui-monospace,monospace;font-weight:600}
.tc-agents-h{font:600 11.5px/16px Geist,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#7A8A9A;margin:0 0 8px}
.tc-agents{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.tc-agents li{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;align-items:center}
.tc-agents .n{font:600 12px/16px "Geist Mono",ui-monospace,monospace;color:#7A8A9A}
.tc-agents .name{font:600 14px/18px Geist,system-ui,sans-serif;color:#16181D}
.tc-agents .sub{display:block;font:500 12px/16px Geist,system-ui,sans-serif;color:#7A8A9A;font-weight:500}
.tc-agents .c{font:600 14px/18px "Geist Mono",ui-monospace,monospace;color:#22303D}
.tc-digest{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:18px 20px;border-radius:20px;background:#fff;box-shadow:0 0 0 1px rgba(16,38,72,.08),0 10px 28px -18px rgba(16,38,72,.22);margin-bottom:18px}
.tc-digest-left{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.tc-digest-flag{margin-top:6px;font:500 12px/16px Geist,system-ui,sans-serif;color:#9A4B00;background:#FFF4E5;padding:4px 8px;border-radius:8px;display:inline-block}
.tc-house{margin-top:8px;margin-bottom:8px;background:#fff;border-radius:26px;padding:28px 32px;box-shadow:0 0 0 1px rgba(16,38,72,.08),0 14px 36px -18px rgba(16,38,72,.3);display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,.9fr);gap:28px;align-items:center}
.tc-house-kicker{font:600 12px/16px Geist,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#5B6B7C;margin:0 0 10px}
.tc-house h2{font:700 28px/1.15 Geist,system-ui,sans-serif;letter-spacing:-.03em;color:#16181D;margin:0 0 10px;max-width:18ch}
.tc-house .tc-house-sub{font:500 15.5px/24px Geist,system-ui,sans-serif;color:#4A5764;margin:0 0 16px;max-width:42ch}
.tc-house-offers{list-style:none;margin:0 0 18px;padding:0;display:flex;flex-direction:column;gap:8px}
.tc-house-offers li{font:500 14.5px/20px Geist,system-ui,sans-serif;color:#22303D;padding-left:18px;position:relative}
.tc-house-offers li::before{content:"";position:absolute;left:0;top:8px;width:8px;height:8px;border-radius:50%;background:#2F6BE8}
.tc-house-offers strong{font-weight:600}
.tc-house-actions{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.tc-house-side{border-radius:18px;background:linear-gradient(145deg,#E9EFFD 0%,#F4F7FA 55%,#fff 100%);padding:22px;min-height:160px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:inset 0 0 0 1px rgba(47,107,232,.12)}
.tc-house-side p{margin:0;font:500 13.5px/20px Geist,system-ui,sans-serif;color:#4A5764}
.tc-house-side .brand{font:700 20px/1.2 Geist,system-ui,sans-serif;letter-spacing:-.02em;color:#12265C}
@media (max-width:900px){
  .tc-edge-top,.tc-live-grid,.tc-house{grid-template-columns:1fr}
  .tc-mega{font-size:34px}
  .tc-live-num{font-size:36px}
  .tc-house h2{font-size:24px;max-width:none}
  .tc-stat-grid{grid-template-columns:1fr 1fr}
}
@media (max-width:520px){
  .tc-panel,.tc-live-card,.tc-ai-card,.tc-house{padding:20px}
  .tc-stat-grid{grid-template-columns:1fr}
  .tc-flip-lg .tc-flip-d{min-width:26px;height:38px;font-size:20px}
  .tc-bars{gap:2px}
}
`;

/** Live-looking mock increment (example numbers only; not real traffic). */
export const TRAFFIC_COUNTER_MOCK_SCRIPT = `<script>
(() => {
  const el = document.querySelector('[data-tc-live-total]');
  const deltaEl = document.querySelector('[data-tc-live-delta]');
  if (!el || !deltaEl) return;
  let base = Number(el.getAttribute('data-base') || '0');
  let opened = 0;
  const tick = () => {
    const bump = Math.floor(Math.random() * 3) + 1;
    opened += bump;
    base += bump;
    el.textContent = base.toLocaleString('en-US');
    deltaEl.textContent = '+' + opened.toLocaleString('en-US') + ' since you opened this page';
  };
  setInterval(tick, 20000);
})();
</script>`;

export function renderTrafficCounterMock(): string {
  const daily = EXAMPLE_DAILY_VIEWS;
  const pageViews30 = 41287;
  const requests30Label = '128.4k';
  const roadGoal = 100_000;
  const paceMonth = 42_000;
  const roadPct = Math.min(99, Math.round((paceMonth / roadGoal) * 100));
  const liveTotal = 42108;
  const aiShare = 22;
  const humanShare = 49;
  const searchShare = 29;
  const aiRequests = 9241;
  const mcpRest = 12480;
  const agents = [
    { name: 'GPTBot', org: 'OpenAI', count: 3124 },
    { name: 'ClaudeBot', org: 'Anthropic', count: 1986 },
    { name: 'meta-externalagent', org: 'Meta', count: 1410 },
    { name: 'PerplexityBot', org: 'Perplexity', count: 872 },
    { name: 'Google-Extended', org: 'Google', count: 641 },
  ];

  return `
<section class="band wrap tc-mock" id="edge-traffic" aria-label="Edge traffic counter mockup">
  <div class="tc-banner">
    <span class="tc-banner-tag">Example data · mockup only</span>
    <span class="tc-banner-note">Not live Cloudflare or Worker totals. Structure for review before wiring.</span>
  </div>

  <div class="tc-digest">
    <div class="tc-digest-left">
      ${flipDigits('0', { size: 'md' })}
      <div>
        <div class="tc-label"><strong>Unique email contacts</strong> · monthly digest</div>
        <div class="tc-range">Hourly · design preview</div>
        <span class="tc-digest-flag">Design only. AIskimo does not store monthly digest emails yet.</span>
      </div>
    </div>
    <button class="btn" type="button" disabled title="Digest signup is design-only until email storage exists">Join the monthly digest</button>
  </div>

  <div class="tc-panel">
    <div class="tc-panel-head">
      <span class="tc-live-dot is-mock" aria-hidden="true"></span>
      <p class="tc-kicker" style="margin:0">Measured at Cloudflare's edge · last 30 days</p>
      <span class="tc-banner-tag" style="margin-left:auto">Example</span>
    </div>
    <div class="tc-edge-top">
      <div>
        <p class="tc-mega">${escapeHtml(requests30Label)} <span>requests</span></p>
        <div class="tc-flip-row">
          ${flipDigits(formatInt(pageViews30), { size: 'lg' })}
          <div class="tc-label">page views · 30 days</div>
          <div class="tc-range">EXAMPLE · Dec 2 to Dec 31, 2026</div>
        </div>
      </div>
      <div class="tc-stat-grid">
        <div class="tc-stat"><div class="tc-stat-n">1.4k</div><div class="tc-stat-l">Page views / day<br /><em>7-day average · EXAMPLE</em></div></div>
        <div class="tc-stat"><div class="tc-stat-n">890</div><div class="tc-stat-l">Visitors / day<br /><em>7-day average · EXAMPLE</em></div></div>
        <div class="tc-stat"><div class="tc-stat-n">4.3k</div><div class="tc-stat-l">Requests / day<br /><em>129k/month pace · EXAMPLE</em></div></div>
        <div class="tc-stat"><div class="tc-stat-n">2.1k</div><div class="tc-stat-l">Best day<br /><em>Dec 17 · EXAMPLE</em></div></div>
      </div>
    </div>
    <div class="tc-chart-block">
      <div class="tc-chart-label">
        <span class="tc-label"><strong>Page views per day</strong> · last 30 days</span>
        <span class="tc-range">EXAMPLE series</span>
      </div>
      ${sparkBars(daily)}
    </div>
    <div class="tc-road">
      <div class="tc-road-top">
        <div class="tc-road-title">Road to ${formatInt(roadGoal)} page views a month</div>
        <div class="tc-road-meta">pace ${formatInt(paceMonth)} / month · ${roadPct}%</div>
      </div>
      <div class="tc-track" aria-hidden="true"><i style="width:${roadPct}%"></i></div>
      <p class="tc-road-note">A projection from the last 7 days, not a measured month. EXAMPLE.</p>
    </div>
    <div class="tc-hourly">
      <div>
        <div class="tc-label"><strong>Page views today since 00:00 UTC</strong></div>
        <div class="tc-range">Hourly snapshot · EXAMPLE</div>
      </div>
      <div>${flipDigits('187', { size: 'sm' })}</div>
    </div>
    <p class="tc-api-note">Cloudflare edge counts humans, AI agents and other bots together. Planned public readout: <code>GET /api/v1/edge-traffic</code> (not wired in this mockup).</p>
  </div>

  <div class="tc-live-grid">
    <div class="tc-live-card">
      <div class="tc-panel-head" style="margin-bottom:8px">
        <span class="tc-live-dot" aria-hidden="true"></span>
        <p class="tc-kicker" style="margin:0">Live server-side · updates every 20 seconds</p>
      </div>
      <div class="tc-label">Road to ${formatInt(100_000)} requests · EXAMPLE</div>
      <div class="tc-live-num" data-tc-live-total data-base="${liveTotal}">${formatInt(liveTotal)}</div>
      <div class="tc-delta" data-tc-live-delta>+0 since you opened this page</div>
      <p class="tc-label" style="margin-top:10px">requests in the last 30 days. Counted server-side on pages, REST API, MCP, llms.txt, .md, .json and badge loads. EXAMPLE until Worker counters ship.</p>
      <div class="tc-split">
        <div class="tc-split-bar" aria-hidden="true">
          <i class="ai" style="width:${aiShare}%"></i>
          <i class="hu" style="width:${humanShare}%"></i>
          <i class="se" style="width:${searchShare}%"></i>
        </div>
        <div class="tc-split-legend">
          <span><i class="ai"></i>AI agents (${aiShare}%)</span>
          <span><i class="hu"></i>Humans (${humanShare}%)</span>
          <span><i class="se"></i>Search and other automated (${searchShare}%)</span>
        </div>
      </div>
    </div>

    <div class="tc-ai-card">
      <p class="tc-kicker" style="margin:0">AI agents reading AIskimo</p>
      <div class="tc-ai-num">${formatInt(aiRequests)}</div>
      <div class="tc-label">AI agent requests · last 30 days · EXAMPLE</div>
      <div class="tc-share">
        <div class="tc-share-track" aria-hidden="true"><i style="width:${aiShare}%"></i></div>
        <div class="tc-share-meta">${aiShare}.1% of all requests · EXAMPLE</div>
      </div>
      <div class="tc-mcp"><span>MCP + REST API requests</span><strong>${formatInt(mcpRest)}</strong></div>
      <p class="tc-agents-h">Most active AI agents</p>
      <ol class="tc-agents">
        ${agents
          .map(
            (a, i) => `<li>
          <span class="n">${String(i + 1).padStart(2, '0')}</span>
          <span class="name">${escapeHtml(a.name)}<span class="sub">${escapeHtml(a.org)}</span></span>
          <span class="c">${formatInt(a.count)}</span>
        </li>`,
          )
          .join('')}
      </ol>
    </div>
  </div>
  ${TRAFFIC_COUNTER_MOCK_SCRIPT}
</section>`;
}

export function renderHousePlacementCard(): string {
  return `
<section class="band wrap tc-house-wrap" id="house-placement" aria-label="AI×CYBER services">
  <article class="tc-house">
    <div>
      <p class="tc-house-kicker">From the team behind AIskimo</p>
      <h2>Want a human to check an AI tool before your team uses it?</h2>
      <p class="tc-house-sub">A calm house placement for AI×CYBER services. Not a pop-up, interstitial or overlay.</p>
      <ul class="tc-house-offers">
        <li><strong>AI tool security review</strong> from A$1,500 ex GST</li>
        <li><strong>AI adoption risk assessment</strong> for teams rolling out agents and tools</li>
      </ul>
      <div class="tc-house-actions">
        <a class="btn bl" href="${COMPANY_URL}" rel="noopener" target="_blank">Visit aixcyber.com</a>
        <a class="lk" href="mailto:hello@aixcyber.com">hello@aixcyber.com</a>
      </div>
    </div>
    <div class="tc-house-side">
      <p class="brand">AI×CYBER</p>
      <p>Security review and adoption risk help from the team that builds AIskimo.</p>
    </div>
  </article>
</section>`;
}

/** Combined home insertion: counter band then house card, between featured and wall. */
export function renderHomeTrafficMockBlock(): string {
  return `${renderTrafficCounterMock()}\n${renderHousePlacementCard()}`;
}
