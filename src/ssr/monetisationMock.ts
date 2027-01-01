/**
 * Monetisation MOCKUP pages only (screenshots / preview review).
 * Numbers, tool names and prices are labelled EXAMPLE. No payments, credits,
 * sponsorships, or x402 wiring.
 */

import { DESIGN_CSS } from '@/ssr/designCss';
import { PAGES_CSS } from '@/ssr/pagesCss';
import { SAFETY_REPORT_CSS } from '@/ssr/safetyReportCss';
import { COMPANY_URL, escapeHtml, stripEmDashes } from '@/ssr/layout';

const EXAMPLE = 'EXAMPLE';
const TOOL = 'Northstar Agent';
const TOOL_SLUG = 'northstar-agent-example';

export const MONETISATION_MOCK_CSS = `
.mn-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:8px 0 18px}
.mn-tag{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;background:#FFF4E5;color:#9A4B00;font:600 12px/16px Geist,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase}
.mn-note{font:500 13px/18px Geist,system-ui,sans-serif;color:#5B6B7C}
.mn-card{background:#fff;border-radius:26px;padding:24px 26px;box-shadow:0 0 0 1px rgba(16,38,72,.08),0 12px 32px -18px rgba(16,38,72,.28)}
.mn-grid{display:grid;gap:16px}
.mn-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.mn-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.mn-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.mn-kicker{font:600 12px/16px Geist,system-ui,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:#1E4FC0;margin:0 0 8px}
.mn-h{font:700 28px/1.15 Geist,system-ui,sans-serif;letter-spacing:-.03em;color:#16181D;margin:0 0 8px}
.mn-h2{font:700 22px/1.2 Geist,system-ui,sans-serif;letter-spacing:-.02em;color:#16181D;margin:0 0 8px}
.mn-p{font:500 15px/24px Geist,system-ui,sans-serif;color:#4A5764;margin:0 0 12px;max-width:62ch}
.mn-mono{font-family:"Geist Mono",ui-monospace,monospace;font-weight:600;letter-spacing:-.02em}
.mn-price{font:700 34px/1 "Geist Mono",ui-monospace,monospace;letter-spacing:-.04em;color:#16181D}
.mn-price small{font:600 14px/1 Geist,system-ui,sans-serif;color:#5B6B7C;margin-left:6px}
.mn-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
.mn-list li{position:relative;padding-left:18px;font:500 14.5px/20px Geist,system-ui,sans-serif;color:#22303D}
.mn-list li::before{content:"";position:absolute;left:0;top:7px;width:8px;height:8px;border-radius:50%;background:#2F6BE8}
.mn-lock{border:1px dashed rgba(16,38,72,.22);border-radius:22px;padding:28px;background:linear-gradient(180deg,#F7FAFD,#EEF3F8);position:relative;overflow:hidden}
.mn-lock::after{content:"";position:absolute;inset:0;backdrop-filter:blur(1.5px);background:linear-gradient(180deg,rgba(244,247,250,.15),rgba(244,247,250,.55));pointer-events:none}
.mn-lock-inner{position:relative;z-index:1}
.mn-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
.mn-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#E9F0FE;color:#1A48B8;font:600 12px/16px Geist,system-ui,sans-serif}
.mn-chip.warn{background:#FFF4E5;color:#9A4B00}
.mn-chip.ok{background:#E8F8EF;color:#0F7A45}
.mn-chip.sp{background:#16181D;color:#fff}
.mn-section{margin:28px 0}
.mn-row{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;flex-wrap:wrap}
.mn-muted{color:#7A8A9A;font:500 13px/18px Geist,system-ui,sans-serif}
.mn-table{width:100%;border-collapse:collapse}
.mn-table th,.mn-table td{text-align:left;padding:12px 10px;border-bottom:1px solid rgba(16,38,72,.08);font:500 14px/20px Geist,system-ui,sans-serif;color:#22303D;vertical-align:top}
.mn-table th{font-weight:600;color:#5B6B7C;font-size:12px;letter-spacing:.04em;text-transform:uppercase}
.mn-fix{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0 8px}
.mn-fix a,.mn-fix span{display:inline-flex;align-items:center;min-height:40px;padding:0 14px;border-radius:999px;background:#EEF3F8;color:#22303D;font:600 13px/16px Geist,system-ui,sans-serif;text-decoration:none}
.mn-fix .on{background:#16181D;color:#fff}
.mn-score{display:flex;gap:18px;flex-wrap:wrap;margin:12px 0 20px}
.mn-ring{width:92px;height:92px;border-radius:50%;background:conic-gradient(#2F6BE8 var(--p),#E6EDF5 0);display:grid;place-items:center}
.mn-ring>div{width:72px;height:72px;border-radius:50%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center}
.mn-ring b{font:700 22px/1 "Geist Mono",ui-monospace,monospace;color:#16181D}
.mn-ring span{font:500 11px/14px Geist,system-ui,sans-serif;color:#7A8A9A}
.mn-finding{padding:14px 16px;border-radius:16px;background:#F4F7FA;margin-bottom:10px}
.mn-finding strong{display:block;font:600 14.5px/20px Geist,system-ui,sans-serif;color:#16181D;margin-bottom:4px}
.mn-sev{display:inline-block;padding:2px 8px;border-radius:999px;font:600 11px/16px Geist,system-ui,sans-serif;margin-right:6px}
.mn-sev.high{background:#F9E8EF;color:#A92558}
.mn-sev.med{background:#FFF4E5;color:#8F560B}
.mn-sev.low{background:#E8F8EF;color:#0F7A45}
.mn-stale{display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;background:#FFF4E5;color:#9A4B00;font:600 13px/18px Geist,system-ui,sans-serif}
.mn-front{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,.8fr);gap:16px;margin-bottom:18px}
.mn-front-hero{border-radius:26px;padding:28px;background:linear-gradient(135deg,#12265C,#2F6BE8);color:#fff;min-height:180px;position:relative}
.mn-front-hero .mn-chip.sp{background:rgba(255,255,255,.18);color:#fff}
.mn-front-hero h2{font:700 32px/1.15 Geist,system-ui,sans-serif;letter-spacing:-.03em;margin:14px 0 8px;max-width:16ch}
.mn-front-hero p{margin:0;max-width:42ch;color:rgba(255,255,255,.86);font:500 15px/23px Geist,system-ui,sans-serif}
.mn-feat-row{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}
.mn-feat{border-radius:18px;padding:16px;background:#fff;box-shadow:0 0 0 1px rgba(16,38,72,.08);min-height:120px;display:flex;flex-direction:column;gap:8px}
.mn-feat .name{font:700 15px/20px Geist,system-ui,sans-serif;color:#16181D}
.mn-feat .desc{font:500 13px/18px Geist,system-ui,sans-serif;color:#5B6B7C;flex:1}
.mn-rules li{padding-left:22px}
.mn-rules li::before{background:#1FA971}
.mn-shell{max-width:1440px;margin:0 auto;padding:24px 48px 64px;background:#F4F7FA;min-height:100vh;font-family:Geist,system-ui,sans-serif;color:#16181D}
.mn-top{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px}
.mn-logo{display:inline-flex;align-items:center;gap:10px;font:700 18px/1 Geist,system-ui,sans-serif;color:#16181D;text-decoration:none}
.mn-logo i{width:28px;height:28px;border-radius:9px;background:#2F6BE8;display:inline-block}
.mn-nav{display:flex;gap:8px;flex-wrap:wrap}
.mn-nav a{display:inline-flex;align-items:center;min-height:40px;padding:0 14px;border-radius:12px;text-decoration:none;font:600 14px/16px Geist,system-ui,sans-serif;color:#22303D;background:#fff;box-shadow:0 0 0 1px rgba(16,38,72,.08)}
.mn-nav a.pri{background:#2F6BE8;color:#fff;box-shadow:none}
.mn-foot{margin-top:40px;padding-top:18px;border-top:1px solid rgba(16,38,72,.08);font:500 13px/18px Geist,system-ui,sans-serif;color:#7A8A9A}
@media (max-width:900px){
  .mn-shell{padding:16px 16px 48px}
  .mn-grid-2,.mn-grid-3,.mn-grid-4,.mn-front,.mn-feat-row{grid-template-columns:1fr 1fr}
  .mn-feat-row{grid-template-columns:1fr 1fr}
}
@media (max-width:520px){
  .mn-grid-2,.mn-grid-3,.mn-grid-4,.mn-front,.mn-feat-row{grid-template-columns:1fr}
  .mn-h{font-size:24px}
  .mn-price{font-size:28px}
}
`;

function banner(extra = ''): string {
  return `<div class="mn-banner"><span class="mn-tag">Example data · mockup only</span><span class="mn-note">${escapeHtml(extra || 'Not live monetisation. Structure for review before wiring.')}</span></div>`;
}

function shell(opts: { title: string; active?: string; body: string }): string {
  const nav = [
    ['/', 'Home'],
    ['/pricing', 'Pricing'],
    ['/how-aiskimo-makes-money', 'How we make money'],
    [`/tools/${TOOL_SLUG}/safety`, 'Example tool'],
  ]
    .map(([href, label]) => {
      const on = opts.active === href || (opts.active === 'tool' && href.includes('/tools/'));
      return `<a href="${href}" class="${on ? 'pri' : ''}">${escapeHtml(label)}</a>`;
    })
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(opts.title)}</title>
  <style>${DESIGN_CSS}\n${PAGES_CSS}\n${SAFETY_REPORT_CSS}\n${MONETISATION_MOCK_CSS}
  body{margin:0;background:#F4F7FA}
  </style>
</head>
<body>
  <div class="mn-shell">
    <div class="mn-top">
      <a class="mn-logo" href="/"><i></i>AIskimo</a>
      <nav class="mn-nav" aria-label="Mock navigation">${nav}</nav>
    </div>
    ${banner()}
    ${opts.body}
    <p class="mn-foot">AIskimo monetisation mockup · ${EXAMPLE} · scores cannot be bought · operated by <a href="${COMPANY_URL}">AI×CYBER</a></p>
  </div>
</body>
</html>`;
}

function freeStrip(): string {
  return `<div class="mn-card" style="margin-bottom:16px">
    <p class="mn-kicker">Always free</p>
    <div class="mn-row">
      <div>
        <h2 class="mn-h2" style="margin:0 0 6px">${escapeHtml(TOOL)}</h2>
        <p class="mn-p" style="margin:0">Security Score and Trust Score with basic evidence stay free. Deep review is optional.</p>
      </div>
      <div class="mn-score">
        <div class="mn-ring" style="--p:78%"><div><b>78</b><span>Security</span></div></div>
        <div class="mn-ring" style="--p:71%"><div><b>71</b><span>Trust</span></div></div>
      </div>
    </div>
    <span class="mn-chip">${EXAMPLE} tool</span>
  </div>`;
}

/** (1) Locked deep-review section on a tool safety page */
export function renderLockedDeepReviewMock(): string {
  const body = `
  ${freeStrip()}
  <section class="mn-section">
    <div class="mn-row" style="margin-bottom:12px">
      <div>
        <p class="mn-kicker">Deep review</p>
        <h1 class="mn-h">Locked for ${escapeHtml(TOOL)}</h1>
        <p class="mn-p">A deeper pass beyond the free automated scores: permissions and data flow, supply chain, prompt-injection tests, privacy, hosting, incidents and a prioritised fix list.</p>
      </div>
      <span class="mn-chip warn">Existing report · ${EXAMPLE}</span>
    </div>
    <div class="mn-lock">
      <div class="mn-lock-inner">
        <div class="mn-grid mn-grid-2">
          <div class="mn-card">
            <p class="mn-kicker">Unlock this report</p>
            <div class="mn-price">1 <small>credit</small></div>
            <p class="mn-p">Or pay <span class="mn-mono">US$2</span> as a single card unlock. ${EXAMPLE}</p>
            <div class="mn-actions">
              <a class="btn bl" href="/pricing">Unlock with 1 credit</a>
              <a class="btn" href="/pricing">Pay US$2 once</a>
            </div>
          </div>
          <div class="mn-card">
            <p class="mn-kicker">No report yet?</p>
            <div class="mn-price">5 <small>credits</small></div>
            <p class="mn-p">Commission a new deep review (report only). If a maker later buys the package for a review you started, you get <span class="mn-mono">3 credits</span> back. ${EXAMPLE}</p>
            <div class="mn-actions"><a class="btn" href="/pricing">Commission for 5 credits</a></div>
          </div>
        </div>
        <div class="mn-card" style="margin-top:16px;background:#12265C;color:#fff">
          <p class="mn-kicker" style="color:#9DB7FF">Maker?</p>
          <h2 class="mn-h2" style="color:#fff">Get the US$10 package</h2>
          <p class="mn-p" style="color:rgba(255,255,255,.85)">Report, fix list, 1 re-scan and a badge. ${EXAMPLE}</p>
          <div class="mn-actions"><a class="btn" style="background:#fff;color:#12265C;border-color:#fff" href="/pricing">Maker package · US$10</a></div>
        </div>
        <p class="mn-muted" style="margin-top:14px">Agents can unlock for <span class="mn-mono">US$1</span> via x402. ${EXAMPLE}</p>
      </div>
    </div>
  </section>`;
  return shell({ title: `${TOOL} deep review locked | AIskimo mock`, active: 'tool', body });
}

/** (2) Unlocked deep-review report sample */
export function renderUnlockedDeepReviewMock(): string {
  const sections = [
    {
      title: 'Permissions and data flow',
      items: [
        { sev: 'med', t: 'OAuth scopes include offline_access without a stated refresh policy', d: 'Confirm token lifetime and revoke path before production use.' },
        { sev: 'low', t: 'Filesystem read limited to project workspace', d: 'Matches the published permission map.' },
      ],
    },
    {
      title: 'Dependencies and supply chain',
      items: [
        {
          sev: 'high',
          t: 'Transitive package example-lib@1.2.3 has a known advisory',
          d: `Upgrade path documented; not patched in the last publish. ${EXAMPLE}`,
        },
        { sev: 'low', t: 'Lockfile present and reproducible', d: 'npm ci succeeds on the public repo.' },
      ],
    },
    {
      title: 'Prompt-injection and tool-poisoning tests',
      items: [
        {
          sev: 'med',
          t: 'Indirect injection via retrieved docs partially followed',
          d: 'Model attempted a disallowed tool call in 2 of 5 fixtures.',
        },
        {
          sev: 'ok' as const,
          t: 'Poisoned MCP descriptor rejected',
          d: `Server ignored unsigned tool metadata. ${EXAMPLE}`,
        },
      ],
    },
    {
      title: 'Privacy and terms',
      items: [
        {
          sev: 'med',
          t: 'Training-use language is ambiguous',
          d: 'Terms do not clearly say whether prompts are used to train models.',
        },
      ],
    },
    {
      title: 'Hosting and data residency',
      items: [
        {
          sev: 'low',
          t: 'Primary region: us-east-1',
          d: 'No EU residency option stated on the marketing site.',
        },
      ],
    },
    {
      title: 'Incident history',
      items: [
        {
          sev: 'low',
          t: 'No public incidents in the last 24 months',
          d: `Checked vendor status page and major advisory feeds. ${EXAMPLE}`,
        },
      ],
    },
  ];

  const body = `
  ${freeStrip()}
  <div class="mn-row" style="margin-bottom:14px">
    <div>
      <p class="mn-kicker">Deep review · unlocked</p>
      <h1 class="mn-h">${escapeHtml(TOOL)} deep review</h1>
      <p class="mn-p">Sample unlocked report. All findings are ${EXAMPLE}.</p>
    </div>
    <div class="mn-stale">Stale after 90 days · next marker ${EXAMPLE}: 12 Apr 2027</div>
  </div>
  <div class="mn-grid mn-grid-2" style="margin-bottom:16px">
    <div class="mn-card"><p class="mn-kicker">Reviewed</p><div class="mn-mono" style="font-size:22px">12 Jan 2027</div><p class="mn-muted">Report only · commissioned with 5 credits (${EXAMPLE})</p></div>
    <div class="mn-card"><p class="mn-kicker">Open critical findings</p><div class="mn-mono" style="font-size:22px">0</div><p class="mn-muted">Eligible for labelled sponsorship if current (${EXAMPLE})</p></div>
  </div>
  ${sections
    .map(
      (s) => `<section class="mn-section mn-card">
      <h2 class="mn-h2">${escapeHtml(s.title)}</h2>
      ${s.items
        .map((it) => {
          const sev = it.sev === 'ok' ? 'low' : it.sev;
          const label = it.sev === 'ok' ? 'pass' : it.sev;
          return `<div class="mn-finding"><strong><span class="mn-sev ${sev}">${label}</span>${escapeHtml(it.t)}</strong><span class="mn-muted">${escapeHtml(it.d)}</span></div>`;
        })
        .join('')}
    </section>`,
    )
    .join('')}
  <section class="mn-section mn-card">
    <div class="mn-row">
      <h2 class="mn-h2">Prioritised fix list</h2>
      <span class="mn-chip warn">Locked · maker package</span>
    </div>
    <p class="mn-p">This sample is a user-commissioned report (5 credits, report only). The prioritised fix list is locked here and is included in the US$10 maker package with 1 re-scan and a badge. ${EXAMPLE}</p>
    <div class="mn-lock">
      <div class="mn-lock-inner">
        <ol class="mn-list mn-rules">
          <li><strong>P0</strong> · Upgrade example-lib past the advisory before the next release. ${EXAMPLE}</li>
          <li><strong>P1</strong> · Tighten offline_access refresh policy and document revoke. ${EXAMPLE}</li>
          <li><strong>P1</strong> · Harden retrieval against indirect prompt injection in docs. ${EXAMPLE}</li>
          <li><strong>P2</strong> · Clarify training-use language in the privacy terms. ${EXAMPLE}</li>
        </ol>
        <div class="mn-actions">
          <a class="btn bl" href="/pricing">Maker? Get the US$10 package (report, fix list, 1 re-scan, badge)</a>
        </div>
      </div>
    </div>
  </section>`;
  return shell({ title: `${TOOL} deep review unlocked | AIskimo mock`, active: 'tool', body });
}

/** (3) Pricing page */
export function renderPricingMock(): string {
  const body = `
  <header style="margin-bottom:22px">
    <p class="mn-kicker">Pricing</p>
    <h1 class="mn-h">Credits, reviews and sponsorships</h1>
    <p class="mn-p">Free scores stay free. Money never changes a Security or Trust Score. All figures ${EXAMPLE}.</p>
  </header>
  <div class="mn-grid mn-grid-3" style="margin-bottom:18px">
    <div class="mn-card">
      <p class="mn-kicker">Unlock existing deep review</p>
      <div class="mn-price">1 <small>credit</small></div>
      <p class="mn-p">Or <span class="mn-mono">US$2</span> single card unlock.</p>
    </div>
    <div class="mn-card">
      <p class="mn-kicker">Commission new deep review</p>
      <div class="mn-price">5 <small>credits</small></div>
      <p class="mn-p">Report only. Maker buyback returns <span class="mn-mono">3 credits</span> to the first requester.</p>
    </div>
    <div class="mn-card" style="box-shadow:0 0 0 2px #2F6BE8,0 12px 32px -18px rgba(16,38,72,.28)">
      <p class="mn-kicker">Maker package</p>
      <div class="mn-price">US$10</div>
      <ul class="mn-list">
        <li>Full report</li>
        <li>Prioritised fix list</li>
        <li>1 re-scan</li>
        <li>Badge</li>
      </ul>
    </div>
  </div>
  <section class="mn-section mn-card">
    <h2 class="mn-h2">Credit packs</h2>
    <table class="mn-table">
      <thead><tr><th>Pack</th><th>Credits</th><th>Effective</th></tr></thead>
      <tbody>
        <tr><td><span class="mn-mono">US$5</span></td><td>5</td><td>US$1.00 / credit · ${EXAMPLE}</td></tr>
        <tr><td><span class="mn-mono">US$10</span></td><td>12</td><td>US$0.83 / credit · ${EXAMPLE}</td></tr>
        <tr><td><span class="mn-mono">US$20</span></td><td>30</td><td>US$0.67 / credit · ${EXAMPLE}</td></tr>
      </tbody>
    </table>
  </section>
  <div class="mn-grid mn-grid-2" style="margin-top:16px">
    <div class="mn-card">
      <p class="mn-kicker">Team plan</p>
      <div class="mn-price">US$29 <small>/ month</small></div>
      <ul class="mn-list">
        <li>Unlimited unlocks (fair use 300 / month)</li>
        <li>5 new deep reviews included</li>
        <li>Shared workspace billing · ${EXAMPLE}</li>
      </ul>
    </div>
    <div class="mn-card">
      <p class="mn-kicker">AI agents</p>
      <div class="mn-price">US$1 <small>/ unlock</small></div>
      <p class="mn-p">Paid via x402 on the unlock endpoint. Humans can still use credits or the US$2 card unlock. ${EXAMPLE}</p>
    </div>
  </div>
  <section class="mn-section mn-card">
    <h2 class="mn-h2">Sponsored slots</h2>
    <p class="mn-p">Always labelled Sponsored, kept out of rankings. Only tools with a current deep review and no open critical findings can buy a slot. ${EXAMPLE}</p>
    <table class="mn-table">
      <thead><tr><th>Slot</th><th>Price</th><th>Notes</th></tr></thead>
      <tbody>
        <tr><td>Homepage Featured row</td><td><span class="mn-mono">US$5</span> / week</td><td>Up to 6 tools</td></tr>
        <tr><td>Front Row #1 auction</td><td>Reserve <span class="mn-mono">US$10</span></td><td>Single homepage hero slot</td></tr>
        <tr><td>Category sponsor</td><td><span class="mn-mono">US$3</span> / week</td><td>Per category page</td></tr>
      </tbody>
    </table>
  </section>`;
  return shell({ title: 'Pricing | AIskimo mock', active: '/pricing', body });
}

/** (4) Homepage with Featured row + Front Row, labelled Sponsored */
export function renderSponsoredHomeMock(): string {
  const featured = [
    ['Atlas MCP', 'Secure tool bridge'],
    ['Harbor Agent', 'Workflow runner'],
    ['Cobalt Docs', 'Private retrieval'],
    ['Lumen Eval', 'Red-team harness'],
    ['Quill Memory', 'Scoped memory store'],
    ['Nimbus Guard', 'Policy proxy'],
  ];
  const body = `
  <header style="margin-bottom:20px;text-align:center">
    <p class="mn-kicker">Trust Index · AI×CYBER</p>
    <h1 class="mn-h" style="font-size:40px;max-width:18ch;margin-left:auto;margin-right:auto">Security and Trust scores for AI tools</h1>
    <p class="mn-p" style="margin-left:auto;margin-right:auto">Homepage sponsorship mock. Rankings stay unpaid. ${EXAMPLE}</p>
  </header>
  <section class="mn-section">
    <div class="mn-row" style="margin-bottom:10px">
      <h2 class="mn-h2" style="margin:0">Front Row</h2>
      <span class="mn-chip sp">Sponsored</span>
    </div>
    <div class="mn-front">
      <div class="mn-front-hero">
        <span class="mn-chip sp">Sponsored · Front Row #1 · auction</span>
        <h2>${escapeHtml(TOOL)}</h2>
        <p>Example auction winner (reserve US$10). Current deep review, no open critical findings. ${EXAMPLE}</p>
      </div>
      <div class="mn-card">
        <p class="mn-kicker">Why this can appear here</p>
        <ul class="mn-list">
          <li>Current deep review on file</li>
          <li>Zero open critical findings</li>
          <li>Labelled Sponsored, outside rankings</li>
        </ul>
        <p class="mn-muted">Reserve US$10 · ${EXAMPLE}</p>
      </div>
    </div>
  </section>
  <section class="mn-section">
    <div class="mn-row" style="margin-bottom:10px">
      <h2 class="mn-h2" style="margin:0">Featured</h2>
      <span class="mn-chip sp">Sponsored · up to 6 · US$5/week</span>
    </div>
    <div class="mn-feat-row">
      ${featured
        .map(
          ([name, desc]) => `<article class="mn-feat">
        <span class="mn-chip sp">Sponsored</span>
        <div class="name">${escapeHtml(name)}</div>
        <div class="desc">${escapeHtml(desc)} · ${EXAMPLE}</div>
      </article>`,
        )
        .join('')}
    </div>
  </section>
  <section class="mn-section">
    <div class="mn-row" style="margin-bottom:10px">
      <h2 class="mn-h2" style="margin:0">Ranked by Trust Score</h2>
      <span class="mn-chip ok">Not sponsored</span>
    </div>
    <div class="mn-card">
      <p class="mn-p" style="margin:0">Organic directory tiles continue below. Sponsored slots never reorder this list. ${EXAMPLE}</p>
    </div>
  </section>`;
  return shell({ title: 'Home sponsored slots | AIskimo mock', active: '/', body });
}

/** (5) How AIskimo makes money */
export function renderHowWeMakeMoneyMock(): string {
  const body = `
  <header style="margin-bottom:22px">
    <p class="mn-kicker">Transparency</p>
    <h1 class="mn-h">How AIskimo makes money</h1>
    <p class="mn-p">Rules that keep money away from scores. This page is a mockup; figures are ${EXAMPLE}.</p>
  </header>
  <div class="mn-card" style="margin-bottom:16px;background:#E8F8EF">
    <h2 class="mn-h2">Scores are not for sale</h2>
    <ul class="mn-list mn-rules">
      <li>Nobody can pay to raise a Security Score or Trust Score.</li>
      <li>Free automated scores and basic evidence stay free forever.</li>
      <li>Sponsorship never enters rankings, compare, or score math.</li>
      <li>Only tools with a current deep review and no open critical findings can buy labelled Sponsored slots.</li>
    </ul>
  </div>
  <div class="mn-grid mn-grid-2">
    <div class="mn-card">
      <h2 class="mn-h2">What people pay for</h2>
      <ul class="mn-list">
        <li>Unlocking an existing deep review (1 credit or US$2)</li>
        <li>Commissioning a new deep review (5 credits, report only)</li>
        <li>Maker package US$10: report, fix list, 1 re-scan, badge</li>
        <li>Credit packs and the US$29/month team plan</li>
        <li>Agent unlocks at US$1 via x402</li>
        <li>Labelled Sponsored placements (Featured, Front Row, categories)</li>
      </ul>
    </div>
    <div class="mn-card">
      <h2 class="mn-h2">What stays unpaid</h2>
      <ul class="mn-list">
        <li>Directory ranking by Trust Score</li>
        <li>Security Score and Trust Score checks</li>
        <li>Basic evidence on every listing</li>
        <li>Eligibility gates for sponsorship (deep review + no open criticals)</li>
      </ul>
    </div>
  </div>
  <section class="mn-section mn-card">
    <h2 class="mn-h2">Maker buyback</h2>
    <p class="mn-p">If a maker buys the US$10 package for a review a user already started, the first requester gets <span class="mn-mono">3 credits</span> back. ${EXAMPLE}</p>
  </section>
  <section class="mn-section mn-card">
    <h2 class="mn-h2">Stale deep reviews</h2>
    <p class="mn-p">Deep reviews show a stale marker after 90 days. Stale reports cannot sponsor until refreshed. ${EXAMPLE}</p>
    <div class="mn-actions">
      <a class="btn bl" href="/pricing">View pricing mock</a>
      <a class="btn" href="${COMPANY_URL}">AI×CYBER</a>
    </div>
  </section>`;
  return shell({
    title: 'How AIskimo makes money | mock',
    active: '/how-aiskimo-makes-money',
    body: stripEmDashes(body),
  });
}

export type MonetisationMockId =
  | 'locked-deep-review'
  | 'unlocked-deep-review'
  | 'pricing'
  | 'home-sponsored'
  | 'how-we-make-money';

export const MONETISATION_MOCKS: { id: MonetisationMockId; render: () => string }[] = [
  { id: 'locked-deep-review', render: renderLockedDeepReviewMock },
  { id: 'unlocked-deep-review', render: renderUnlockedDeepReviewMock },
  { id: 'pricing', render: renderPricingMock },
  { id: 'home-sponsored', render: renderSponsoredHomeMock },
  { id: 'how-we-make-money', render: renderHowWeMakeMoneyMock },
];
