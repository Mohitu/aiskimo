/**
 * Design v3 safety-report.html structure with real listing data.
 */

import { findAlternatives } from '@/domain/listings/alternatives';
import { isSafetyIndexable } from '@/domain/listings/seoIndexability';
import { toolTypeForListing, toolTypeLabel } from '@/domain/listings/toolTypes';
import type { Listing } from '@/domain/listings/types';
import { METHODOLOGY } from '@/domain/trust/methodology';
import {
  CHECK_TITLES,
  SECURITY_WEIGHTS,
  TRUST_WEIGHTS,
  TRUST_CHECK_VERSION,
  type CheckId,
  type CheckResult,
  type CheckStatus,
} from '@/domain/trust/types';
import {
  EMAP_CHECKS,
  statusKindForListing,
  statusPillHtml,
} from '@/ssr/designComponents';
import { escapeHtml } from '@/ssr/layout';
import { clipAtWord } from '@/ssr/textClip';

const ICON_BACK = `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3 5 8 10 13"></path></svg>`;
const ICON_CV = `<svg class="cv" aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3 11 8 6 13"></path></svg>`;

const LONG_TITLES: Record<string, string> = Object.fromEntries(
  EMAP_CHECKS.map((r) => [r.key, CHECK_TITLES[r.id]]),
);

function checkStatus(c: CheckResult | undefined): CheckStatus | 'unknown' {
  if (!c) return 'unknown';
  if (c.evidence?.incomplete === true) return 'unknown';
  if (c.status === 'skip') return 'unknown';
  return c.status;
}

function statusClass(st: CheckStatus | 'unknown'): 'pass' | 'warn' | 'fail' | 'unknown' {
  if (st === 'pass' || st === 'warn' || st === 'fail') return st;
  return 'unknown';
}

function statusWord(st: 'pass' | 'warn' | 'fail' | 'unknown'): string {
  if (st === 'pass') return 'Passed';
  if (st === 'warn') return 'Needs attention';
  if (st === 'fail') return 'High concern';
  return 'Not checked';
}

function formatChecked(iso: string | undefined): string {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function breakUrl(url: string): string {
  const bare = url.replace(/^https?:\/\//i, '');
  return escapeHtml(bare).replace(/\//g, '/<wbr>');
}

const EVIDENCE_LABELS: Record<string, string> = {
  hasCollection: 'Collection explained',
  hasRetention: 'Retention explained',
  hasDeletion: 'Deletion explained',
  collection_explained: 'Collection explained',
  retention_explained: 'Retention explained',
  deletion_explained: 'Deletion explained',
  href: 'Policy',
  policyUrl: 'Policy',
  policy: 'Policy',
  probedUrl: 'Address checked',
  linkOnHomepage: 'Linked from the page',
  textMention: 'Mentions training',
  mentionsTraining: 'Mentions training',
  optOutFound: 'Opt-out found',
  thirdPartyHosts: 'Third-party hosts',
  advisories: 'Advisories',
  advisoryCount: 'Advisories',
  matched: 'Matched',
  url: 'Address',
  address: 'Address',
  status: 'Response',
  response: 'Response',
  reachable: 'Reachable',
  httpRedirectsToHttps: 'HTTP redirects to HTTPS',
  redirectsToHttps: 'HTTP redirects to HTTPS',
  source: 'Source',
  lastPush: 'Last push',
  archived: 'Archived',
  repository: 'Repository',
  repo: 'Repository',
  lockfile: 'Lockfile',
  hasRelease: 'Has a release',
  found: 'Found',
  missing: 'Missing',
  signals: 'Signals',
  file: 'File',
  contact: 'Contact listed',
  contactListed: 'Contact listed',
  disclosureProcess: 'Disclosure process',
  domainAgeDays: 'Domain age',
  domainAge: 'Domain age',
  vendorDeclared: 'Vendor declared',
};

function humanLabel(key: string): string {
  if (EVIDENCE_LABELS[key]) return EVIDENCE_LABELS[key];
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bApi\b/g, 'API')
    .replace(/\bUrl\b/g, 'URL')
    .replace(/\bHttps\b/g, 'HTTPS')
    .replace(/\bHttp\b/g, 'HTTP')
    .replace(/\bSso\b/g, 'SSO')
    .replace(/\bHsts\b/g, 'HSTS');
}

/** Design safety-report.html "About this check" copy (SoT). */
const ABOUT_CHECK: Record<string, { look: string; not: string }> = {
  vuln: {
    look: 'Published security advisories for the public repository.',
    not: 'Private dependency scans or live exploit testing.',
  },
  auth: {
    look: 'Signs of login, single sign-on or API keys on protected actions.',
    not: 'Logging in, or proof that sign-in is built correctly.',
  },
  perm: {
    look: 'Public docs and manifests that ask for file, shell, credential or network access.',
    not: 'Running the tool or testing for prompt injection.',
  },
  tls: {
    look: 'A secure address that responds, and HTTP that redirects to HTTPS.',
    not: 'Certificate pinning or a cipher audit.',
  },
  maint: {
    look: 'A public release or push in the last 180 to 365 days.',
    not: 'The private roadmap.',
  },
  dep: {
    look: 'Lockfiles, releases and public package details.',
    not: 'Full supply-chain proof for closed-source products.',
  },
  web: {
    look: 'HSTS and common security headers.',
    not: 'Whether the content policy can be bypassed.',
  },
  pub: {
    look: 'About, company and team pages that match the site and repository.',
    not: 'Official company registers.',
  },
  train: {
    look: 'Wording on model training, third-party sharing and trackers.',
    not: 'Contracts or enterprise terms.',
  },
  data: {
    look: 'Policy wording on what is collected, how long it is kept and how it is deleted.',
    not: 'Whether the company follows its policy.',
  },
  priv: {
    look: 'A privacy policy that appears to cover the product.',
    not: 'A legal review of the policy.',
  },
  disc: {
    look: 'A security.txt file, disclosure process or security contact.',
    not: 'Whether anyone reads that mailbox.',
  },
  own: {
    look: 'Ownership details, a changelog and policy-change notes.',
    not: 'Past domain ownership.',
  },
};

function formatEvidenceValue(key: string, value: unknown): string {
  if (value == null) return 'Unknown';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (/age|days/i.test(key)) return `${value.toLocaleString('en-US')} days`;
    return String(value);
  }
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value)) {
      return `<a href="${escapeHtml(value)}" target="_blank" rel="noopener">${breakUrl(value)}</a>`;
    }
    return escapeHtml(value);
  }
  if (Array.isArray(value)) {
    return escapeHtml(
      value
        .map((v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v)))
        .slice(0, 20)
        .join(', '),
    );
  }
  return escapeHtml(JSON.stringify(value).slice(0, 400));
}

function isRateLimitValue(key: string, value: unknown): boolean {
  if (/429|rate.?limit/i.test(key)) return true;
  if (value === 429 || value === '429') return true;
  if (typeof value === 'string' && /HTTP\s*429|status\s*[:=]?\s*429|rate\s*limit/i.test(value)) {
    return true;
  }
  return false;
}

function evidenceLooksRateLimited(evidence: Record<string, unknown>): boolean {
  if (evidence.incomplete === true && (evidence.status === 429 || evidence.status === 503)) {
    return true;
  }
  return Object.entries(evidence).some(([k, v]) => isRateLimitValue(k, v));
}

function safeCheckSummary(c: CheckResult | undefined): string {
  if (!c) return 'Not checked yet.';
  const ev = c.evidence ?? {};
  if (evidenceLooksRateLimited(ev) || /429|rate\s*limit/i.test(c.summary)) {
    return 'Check not completed (rate limited); will retry.';
  }
  if (ev.incomplete === true) {
    return c.summary.startsWith('Check not completed') ? c.summary : 'Check not completed.';
  }
  if (/HTTP\s*429|GitHub API returned\s*429|Advisories query returned/i.test(c.summary)) {
    return 'Check not completed (rate limited); will retry.';
  }
  return c.summary;
}

function evidenceDl(evidence: Record<string, unknown>): string {
  if (evidenceLooksRateLimited(evidence)) {
    return `<dl class="card ev"><div><dt>Evidence</dt><dd>Check not completed (rate limited); will retry.</dd></div></dl>`;
  }
  const skip = new Set(['incomplete', 'ok', 'scoringNote', 'error', 'vendorDeclared']);
  const entries = Object.entries(evidence).filter(
    ([k, v]) => !skip.has(k) && !isRateLimitValue(k, v),
  );
  if (!entries.length) {
    return `<dl class="card ev"><div><dt>Evidence</dt><dd>No extra evidence stored.</dd></div></dl>`;
  }
  return `<dl class="card ev">${entries
    .map(([k, v]) => {
      const shown = formatEvidenceValue(k, v);
      if (/429|rate\s*limit/i.test(shown)) return '';
      return `<div><dt>${escapeHtml(humanLabel(k))}</dt><dd>${shown}</dd></div>`;
    })
    .filter(Boolean)
    .join('')}</dl>`;
}

function weightFor(id: CheckId): number {
  if (id in SECURITY_WEIGHTS) return SECURITY_WEIGHTS[id as keyof typeof SECURITY_WEIGHTS];
  if (id in TRUST_WEIGHTS) return TRUST_WEIGHTS[id as keyof typeof TRUST_WEIGHTS];
  return 0;
}

function methodAbout(key: string, id: CheckId): { look: string; not: string } {
  if (ABOUT_CHECK[key]) return ABOUT_CHECK[key]!;
  const doc = METHODOLOGY.checks.find((c) => c.id === id);
  return {
    look: doc?.checks ?? 'Public evidence for this check.',
    not: doc?.doesNot ?? 'Anything outside the public automated scope.',
  };
}

function severityRank(st: 'pass' | 'warn' | 'fail' | 'unknown'): number {
  if (st === 'fail') return 0;
  if (st === 'warn') return 1;
  if (st === 'unknown') return 2;
  return 3;
}

function pickInitial(byKey: Map<string, CheckResult>): string {
  let best = EMAP_CHECKS[0]!.key;
  let bestRank = 99;
  for (const row of EMAP_CHECKS) {
    const st = statusClass(checkStatus(byKey.get(row.id)));
    const r = severityRank(st);
    if (r < bestRank) {
      bestRank = r;
      best = row.key;
    }
  }
  return best;
}

function pointsLabel(c: CheckResult | undefined, st: 'pass' | 'warn' | 'fail' | 'unknown'): string {
  const max = c?.maxPoints ?? 0;
  if (st === 'unknown' || !c || c.status === 'skip') return '';
  return `${c.points}/${max}`;
}

function meterCopy(c: CheckResult | undefined, st: 'pass' | 'warn' | 'fail' | 'unknown'): {
  label: string;
  points: string;
  pct: number;
} {
  const max = c?.maxPoints ?? weightFor(c?.id ?? 'transport_security');
  if (st === 'unknown' || !c || c.status === 'skip') {
    return { label: 'Not checked', points: `Not scored, worth ${max} points`, pct: 0 };
  }
  if (st === 'pass') return { label: 'Passed', points: `${c.points} of ${max} points`, pct: 100 };
  if (st === 'fail') return { label: 'High concern', points: `${c.points} of ${max} points`, pct: 0 };
  return {
    label: 'Needs attention',
    points: `${c.points} of ${max} points`,
    pct: max ? Math.round((c.points / max) * 100) : 50,
  };
}

function dataYnChips(c: CheckResult | undefined): string {
  if (!c || c.id !== 'data_retention') return '';
  const ev = c.evidence ?? {};
  const bit = (keys: string[]): boolean | undefined => {
    for (const k of keys) {
      if (typeof ev[k] === 'boolean') return ev[k] as boolean;
      if (typeof ev[k] === 'string') {
        const s = String(ev[k]).toLowerCase();
        if (s === 'yes' || s === 'true') return true;
        if (s === 'no' || s === 'false') return false;
      }
    }
    return undefined;
  };
  const collection = bit(['hasCollection', 'collection_explained', 'collection']);
  const retention = bit(['hasRetention', 'retention_explained', 'retention']);
  const deletion = bit(['hasDeletion', 'deletion_explained', 'deletion']);
  if (collection == null && retention == null && deletion == null) return '';
  const chip = (ok: boolean | undefined, label: string) => {
    if (ok == null) return '';
    return ok
      ? `<li class="y"><i></i>${escapeHtml(label)}<span class="vh">: explained</span></li>`
      : `<li class="n"><i></i>${escapeHtml(label)}<span class="vh">: missing</span></li>`;
  };
  const parts = [
    chip(collection, 'Collection'),
    chip(retention, 'Retention'),
    chip(deletion, 'Deletion'),
  ].filter(Boolean);
  return parts.length ? `<ul class="yn">${parts.join('')}</ul>` : '';
}

function countWord(n: number): string {
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen'];
  return words[n] ?? String(n);
}

function verdictSub(listing: Listing, warns: CheckResult[], unknowns: CheckResult[]): string {
  const kind = statusKindForListing(listing);
  const word =
    kind === 'high'
      ? 'High concern'
      : kind === 'strong'
        ? 'Strong'
        : kind === 'good'
          ? 'Good'
          : kind === 'caution'
            ? 'Caution'
            : kind === 'limited'
              ? 'Limited evidence'
              : 'Not checked';
  if (kind === 'unchecked') {
    return `It has not been fully checked yet. Automated Security and Trust scores will appear once evidence is available.`;
  }
  const attention =
    warns.length === 0
      ? 'Nothing currently needs attention'
      : warns.length === 1
        ? 'One thing needs attention'
        : `${countWord(warns.length).replace(/^./, (c) => c.toUpperCase())} things need attention`;
  const unverified =
    unknowns.length === 0
      ? 'and all other checks returned evidence'
      : unknowns.length === 1
        ? 'and one could not be verified'
        : `and ${countWord(unknowns.length)} could not be verified`;
  return `It rates <strong>${escapeHtml(word)}</strong> on our automated checks. ${attention}, ${unverified}.`;
}

function scannedAddress(listing: Listing): { href: string; note: string } {
  const href = listing.githubUrl || listing.url;
  const isGh = /github\.com/i.test(href);
  return {
    href,
    note: isGh
      ? 'This is a GitHub page, so website checks describe GitHub.'
      : 'Automated, passive checks of the public address below.',
  };
}

function detailPanel(row: (typeof EMAP_CHECKS)[number], c: CheckResult | undefined): string {
  const st = statusClass(checkStatus(c));
  const meter = meterCopy(c, st);
  const about = methodAbout(row.key, row.id);
  const pillar = row.pillar === 'security' ? 'Security check' : 'Trust check';
  const summary = safeCheckSummary(c).trim() || 'Not checked yet.';
  return `<div class="dp" id="d-${row.key}"><div class="dh"><i></i><div><p class="ey">${pillar}</p><h3>${escapeHtml(LONG_TITLES[row.key] || row.short)}</h3></div></div><p class="wy">${escapeHtml(summary)}</p>
<div class="mt2"><div class="covh"><span>${escapeHtml(meter.label)}</span><b>${escapeHtml(meter.points)}</b></div><div class="bar"><i style="width:${meter.pct}%"></i></div></div>
<h4>Evidence</h4>${evidenceDl(c?.evidence ?? {})}
<h4>About this check</h4><dl class="card ev lk2"><div><dt>We look for</dt><dd>${escapeHtml(about.look)}</dd></div><div><dt>We do not test</dt><dd>${escapeHtml(about.not)}</dd></div></dl></div>`;
}

function checkRow(row: (typeof EMAP_CHECKS)[number], c: CheckResult | undefined, selected: string): string {
  const st = statusClass(checkStatus(c));
  const expanded = selected === row.key;
  const pts = pointsLabel(c, st);
  return `<li class="it it-${row.key} ${st}"><button type="button" class="rw" aria-expanded="${expanded ? 'true' : 'false'}" aria-controls="d-${row.key}" data-pick="${row.key}"><i></i><span>${escapeHtml(LONG_TITLES[row.key] || row.short)}</span><em>${escapeHtml(pts)}</em>${ICON_CV}</button>
${detailPanel(row, c)}</li>`;
}

/** Inline behaviour from safety-report.html (check picker / accordion). */
export const SAFETY_REPORT_JS = `(() => {
  const sv = document.querySelector('.sv');
  if (!sv) return;
  document.querySelectorAll('[data-pick]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = b.dataset.pick;
      const close = innerWidth <= 900 && sv.classList.contains('s-' + k);
      const on = close ? '' : k;
      sv.className = 'sv s-' + on;
      document.querySelectorAll('.rw').forEach((r) => r.setAttribute('aria-expanded', r.dataset.pick === on ? 'true' : 'false'));
      if (b.classList.contains('c')) {
        const el = document.getElementById('checks');
        if (el) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    });
  });
})();`;

export function renderSafetyReportBody(
  origin: string,
  listing: Listing,
  pool: Listing[],
  opts?: { overviewHtml?: string },
): string {
  const base = origin.replace(/\/$/, '');
  const type = toolTypeForListing(listing);
  const typeLabel = toolTypeLabel(type);
  const report = listing.trust;
  const byId = new Map((report?.checks ?? []).map((c) => [c.id, c]));
  const trust = report?.trust.score;
  const sec = report?.security.score;
  const cov = report?.coverage;
  const trustDisp = trust == null ? 'n/a' : String(Math.round(trust));
  const secDisp = sec == null ? 'n/a' : String(Math.round(sec));
  const trustV = trust == null ? 0 : Math.round(trust);
  const secV = sec == null ? 0 : Math.round(sec);
  const covPct = cov == null ? 0 : Math.round(cov);
  const checked = formatChecked(report?.checkedAt);
  const selected = pickInitial(byId);

  const rows = EMAP_CHECKS.map((row) => ({
    row,
    c: byId.get(row.id),
    st: statusClass(checkStatus(byId.get(row.id))),
  }));
  const warns = rows.filter((r) => r.st === 'warn').map((r) => r.c!).filter(Boolean);
  const unknowns = rows.filter((r) => r.st === 'unknown').map((r) => r.c!).filter(Boolean);

  const mapButtons = EMAP_CHECKS.map((row) => {
    const st = statusClass(checkStatus(byId.get(row.id)));
    return `<button type="button" class="c ${row.key} ${st}" data-pick="${row.key}"><em>${escapeHtml(row.short)}</em><span class="vh">: ${statusWord(st)}</span></button>`;
  }).join('');

  const firstWarn = warns[0];
  const warnPoints = firstWarn ? `${firstWarn.points} of ${firstWarn.maxPoints} points` : '';
  const attentionCopy = (() => {
    if (!firstWarn) return '';
    if (firstWarn.id === 'data_retention') {
      const ev = firstWarn.evidence ?? {};
      if (ev.hasRetention === false) {
        return 'The privacy policy does not say how long data is kept.';
      }
      if (ev.hasDeletion === false) {
        return 'The privacy policy does not say how data can be deleted.';
      }
      if (ev.hasCollection === false) {
        return 'The privacy policy does not say what data is collected.';
      }
    }
    return clipAtWord(safeCheckSummary(firstWarn), 160);
  })();
  const attentionBlock = firstWarn
    ? `<section class="wd2 w-a"><div class="wh"><h2><i></i>Needs attention</h2><p>${escapeHtml(warnPoints)}</p></div><p class="bt">${escapeHtml(attentionCopy)}</p>${dataYnChips(firstWarn)}</section>`
    : `<section class="wd2 w-a"><div class="wh"><h2><i></i>Needs attention</h2><p>0 checks</p></div><p class="bt">No WARN findings on the latest scan.</p></section>`;

  const unknownShort: Record<string, string> = {
    train: 'Model training',
    perm: 'Permissions',
  };
  const unknownList =
    unknowns.length > 0
      ? `<ul class="uv">${unknowns
          .map((c) => {
            const row = EMAP_CHECKS.find((r) => r.id === c.id);
            const short =
              (row && unknownShort[row.key]) ||
              row?.short ||
              CHECK_TITLES[c.id] ||
              c.id;
            const summary = safeCheckSummary(c);
            // Design uses a short first clause for the summary widget.
            const brief = summary.split(/, so |\. /)[0]?.replace(/\.$/, '') || summary;
            return `<li><strong>${escapeHtml(short)}</strong><span>${escapeHtml(clipAtWord(brief, 90))}</span></li>`;
          })
          .join('')}</ul>`
      : `<ul class="uv"><li><strong>None</strong><span>Every check returned evidence on this scan.</span></li></ul>`;

  const scanned = scannedAddress(listing);

  const group = (title: string, items: typeof rows) => {
    if (!items.length) return '';
    return `<section><h3 class="gh">${escapeHtml(title)} · ${items.length}</h3><ul class="card rows">${items
      .map((it) => checkRow(it.row, it.c, selected))
      .join('')}</ul></section>`;
  };

  const alts = findAlternatives(listing, pool, 8).filter(isSafetyIndexable);
  const altCards = alts.length
    ? alts
        .map((l) => {
          const ty = toolTypeForListing(l);
          const t = l.trust?.trust.score;
          const s = l.trust?.security.score;
          return `<a class="at ${ty}" href="${base}/tools/${encodeURIComponent(l.slug)}/safety"><strong>${escapeHtml(l.name)}</strong><span class="ap"><span><b>${t == null ? 'n/a' : Math.round(t)}</b> Trust</span><span><b>${s == null ? 'n/a' : Math.round(s)}</b>Security</span></span></a>`;
        })
        .join('')
    : `<p class="nt2">No scanned alternatives with current evidence are available yet.</p>`;

  const designDefaults = [
    'No penetration test, authenticated scan or source-code audit was performed.',
    'Checks are passive: public pages, repositories, package metadata and published advisories only.',
    'Unknown evidence is never scored as Fail or Pass.',
    `Scores are not a certification, seal or insurance. Methodology v${TRUST_CHECK_VERSION}.`,
  ];
  const limItems = (
    report?.limitations?.length
      ? report.limitations.map((l) => l.replace(/\s*\u2014\s*/g, ' - '))
      : designDefaults
  ).slice(0, 4);
  const limHtml = limItems
    .map((l, i) => {
      let text = l;
      if (
        i === limItems.length - 1 &&
        /certification|insurance/i.test(text) &&
        !/Methodology/i.test(text)
      ) {
        text = text
          .replace(/seal,\s+or/i, 'seal or')
          .replace(/\.\s*$/, '')
          .concat(`. Methodology v${TRUST_CHECK_VERSION}.`);
      }
      return `<li>${escapeHtml(text)}</li>`;
    })
    .join('');

  const overview = opts?.overviewHtml ?? '';

  return `
<a class="bk" href="/directory">${ICON_BACK}Directory</a>
${overview}
<header class="tp"><div><p class="eye">SAFETY REPORT · ${escapeHtml(typeLabel.toUpperCase())}</p><h2>Is ${escapeHtml(listing.name)} safe?</h2><p class="sub">${verdictSub(listing, warns, unknowns)}</p></div>
<div class="tb2"><a class="btn" href="/methodology">How scoring works</a></div></header>
<div class="bn">
<section class="wd2 w-s" aria-label="Scores"><div class="rgs"><div class="slab ${type}" style="--v:${trustV}"><span>Trust</span><b>${escapeHtml(trustDisp)}</b></div><div class="slab sc${sec == null ? ' none' : ''}" style="--v:${secV}"><span>Security</span><b>${escapeHtml(sec == null ? 'Not scored' : secDisp)}</b></div></div><div class="sr2">${statusPillHtml(listing)}<div class="cov "><div class="covh"><span>Evidence</span><b>${covPct}% coverage</b></div><div class="bar" role="img" aria-label="Evidence coverage ${covPct} percent. Below 60 percent is limited evidence."><i style="width:${covPct}%"></i><u></u></div></div></div></section>
<section class="wd2 w-m"><div class="wh"><h2>What the scores are made of</h2><p>Bigger blocks count for more</p></div><div class="halves"><span>Security</span><span>Trust</span></div><div class="map" role="group" aria-label="Open a check. Block size shows how much each check counts.">${mapButtons}</div></section>
${attentionBlock}
<section class="wd2 w-u"><div class="wh"><h2><i></i>Could not verify</h2><p>${unknowns.length} check${unknowns.length === 1 ? '' : 's'}</p></div>${unknownList}</section>
<section class="wd2 w-c"><div class="wh"><h2>What we scanned</h2><p>${escapeHtml(checked)}</p></div><p class="ad"><a href="${escapeHtml(scanned.href)}" target="_blank" rel="noopener">${breakUrl(scanned.href)}</a></p><p class="nt2">${escapeHtml(scanned.note)}</p></section>
</div>
<section class="ck2" id="checks"><div class="sh"><div><h2>All 13 checks</h2><p>Select a check to see the evidence behind it</p></div></div>
<div class="sv s-${selected}"><div class="ls2">
${group('High concern', rows.filter((r) => r.st === 'fail'))}
${group('Needs attention', rows.filter((r) => r.st === 'warn'))}
${group('Not checked', rows.filter((r) => r.st === 'unknown'))}
${group('Passed', rows.filter((r) => r.st === 'pass'))}
</div></div></section>
<section class="alts"><div class="sh"><div><h2>Similar tools</h2><p>Ranked by Security Score, then Trust Score</p></div></div><div class="ag">${altCards}</div></section>
<section class="lim"><h2>What this report does not cover</h2><ul>${limHtml}</ul></section>
<script>${SAFETY_REPORT_JS}</script>
`;
}
