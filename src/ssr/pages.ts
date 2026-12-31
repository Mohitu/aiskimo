import { findAlternatives, listingsBuiltWith } from '@/domain/listings/alternatives';
import { LISTING_CATEGORIES, type Listing } from '@/domain/listings/types';
import { METHODOLOGY } from '@/domain/trust/methodology';
import type { CheckResult, DualTrustReport, PillarScore } from '@/domain/trust/types';
import {
  COMPANY_URL,
  CONTACT_EMAIL,
  color,
  escapeHtml,
  layout,
  type NavActive,
} from '@/ssr/layout';
import { CHECK_TITLES, qualifiesForSecurityCheckedBadge } from '@/domain/trust/types';

function scoreCard(title: string, pillar: PillarScore | undefined): string {
  const band = pillar?.band ?? 'unscored';
  const num = pillar?.score == null ? '—' : String(pillar.score);
  return `<div class="score ${band}">
    <div class="label">${escapeHtml(title)}</div>
    <div class="num">${escapeHtml(num)}<span style="font-size:1rem;font-weight:500;color:${color.textMuted}">/100</span></div>
    <div class="band">${escapeHtml(band)}</div>
    <p class="muted" style="margin:.6rem 0 0;font-size:.9rem">${escapeHtml(pillar?.summary ?? 'Not scored yet.')}</p>
    <p class="faint" style="margin:.35rem 0 0;font-size:.8rem;font-family:var(--mono, 'JetBrains Mono', monospace)">${pillar ? `${pillar.points}/${pillar.maxPoints} points` : ''}</p>
  </div>`;
}

function formatEvidence(evidence: Record<string, unknown>): string {
  const entries = Object.entries(evidence ?? {});
  if (!entries.length) return `<p class="muted" style="margin:.5rem 0 0;font-size:.85rem">No extra evidence stored.</p>`;
  const items = entries
    .map(([key, value]) => {
      let shown: string;
      if (value == null) shown = '—';
      else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        shown = String(value);
      } else if (Array.isArray(value)) {
        shown = value
          .map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
          .slice(0, 12)
          .join(', ');
        if (value.length > 12) shown += '…';
      } else {
        shown = JSON.stringify(value);
      }
      const label = key.replace(/_/g, ' ');
      return `<li><span class="ev-key">${escapeHtml(label)}</span> <span class="ev-val">${escapeHtml(shown.slice(0, 400))}</span></li>`;
    })
    .join('');
  return `<ul class="evidence-list">${items}</ul>`;
}

function checkBlock(c: CheckResult): string {
  const title = CHECK_TITLES[c.id] ?? c.id;
  return `<article class="check">
    <header>
      <strong>${escapeHtml(title)}</strong>
      <span class="status ${c.status}">${c.status} · ${c.points}/${c.maxPoints}</span>
    </header>
    <p style="margin:.4rem 0 0">${escapeHtml(c.summary)}</p>
    <p class="muted" style="margin:.35rem 0 0;font-size:.85rem">${escapeHtml(c.scoringNote)}</p>
    ${formatEvidence(c.evidence)}
  </article>`;
}

function initial(name: string): string {
  const ch = name.trim().charAt(0);
  return escapeHtml(ch ? ch.toUpperCase() : '?');
}

/** Same accent set as `src/theme/tokens.ts` — pick stably from the listing name. */
const AVATAR_ACCENTS = ['blue', 'teal', 'purple', 'amber', 'pink', 'olive', 'slate'] as const;

function accentFor(name: string): (typeof AVATAR_ACCENTS)[number] {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h + name.charCodeAt(i) * (i + 1)) % 997;
  return AVATAR_ACCENTS[h % AVATAR_ACCENTS.length];
}

function listingRow(l: Listing, origin: string): string {
  const sec = l.trust?.security.score;
  const tru = l.trust?.trust.score;
  const accent = accentFor(l.name);
  return `<a class="feed-card hov-card" href="${origin}/l/${encodeURIComponent(l.slug)}">
    <div class="avatar-tile ${accent}" aria-hidden="true">${initial(l.name)}</div>
    <div>
      <h3>${escapeHtml(l.name)}</h3>
      <p class="body">${escapeHtml(l.description.slice(0, 160))}${l.description.length > 160 ? '…' : ''}</p>
      <div class="pills">
        <span class="pill">${escapeHtml(l.kind)}</span>
        ${l.categories
          .slice(0, 4)
          .map((c) => `<span class="pill">${escapeHtml(c)}</span>`)
          .join('')}
      </div>
    </div>
    <div class="mini-scores" aria-label="Scores">
      <span>SEC ${sec ?? '—'}</span>
      <span>TRU ${tru ?? '—'}</span>
    </div>
  </a>`;
}

function masthead(opts: {
  kicker: string;
  title: string;
  lede: string;
  actions?: string;
}): string {
  return `<header class="mast">
    <p class="mast-kicker">${escapeHtml(opts.kicker)}</p>
    <h1>${escapeHtml(opts.title)}</h1>
    <p class="lede">${opts.lede}</p>
    ${opts.actions ? `<div class="cta-row">${opts.actions}</div>` : ''}
  </header>`;
}

function deeperReviewCta(listing?: Listing): string {
  const slug = listing?.slug
    ? `<input type="hidden" name="listingSlug" value="${escapeHtml(listing.slug)}" />`
    : '';
  return `<section class="section" id="deeper-review">
    <h2>Request a deeper security review</h2>
    <p class="lead">Automated scores are a starting point. AI×CYBER can run a deeper review for buyers or vendors.</p>
    <p class="muted" style="margin:12px 0 0;font-size:15px;font-style:normal;max-width:620px">We'll follow up by email from <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. No automated emails are sent. No price is shown here — use Contact us and we'll reply.</p>
    <form class="form" method="post" action="/api/trust/review-leads" style="margin-top:18px">
      ${slug}
      <input type="hidden" name="source" value="${listing ? 'listing' : 'vendor'}" />
      <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
      <label>Name<input name="name" required minlength="2" /></label>
      <label>Email<input name="email" type="email" required /></label>
      <label>Company<input name="company" /></label>
      <label>What do you need?<textarea name="message" rows="4" placeholder="Scope, timeline, buyer vs vendor…"></textarea></label>
      <label style="font-weight:500;display:flex;gap:8px;align-items:flex-start">
        <input type="checkbox" name="consent" value="yes" required style="margin-top:3px" />
        <span>I agree that AIskimo / AI×CYBER may store my contact details and message to follow up about this review request. We’ll follow up from ${CONTACT_EMAIL}. No automated emails are sent. Leads are retained for up to 12 months, then deleted.</span>
      </label>
      <button class="btn-primary" type="submit">Contact us</button>
      <p class="muted" style="margin:0;font-size:.8rem">Operated by <a href="${COMPANY_URL}">AI×CYBER</a>. Contact <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
    </form>
  </section>`;
}

function homeRightRail(listings: Listing[]): string {
  const top = [...listings]
    .filter((l) => l.status === 'published' && l.trust?.security.score != null)
    .sort((a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1))
    .slice(0, 5);

  return `
    <div class="rail-panel">
      <div class="kicker">HOW SCORING WORKS</div>
      <h3>Security + Trust</h3>
      <p>Two scores, each with evidence. Not vibes, not a penetration test.</p>
      <div class="links">
        <a href="/methodology">Read the methodology</a>
        <a href="${COMPANY_URL}">AI×CYBER</a>
      </div>
    </div>
    <div class="rail-panel">
      <div class="kicker">TOP BY SECURITY</div>
      <div class="links" style="margin-top:12px">
        ${
          top
            .map(
              (l) =>
                `<a href="/l/${encodeURIComponent(l.slug)}">${escapeHtml(l.name)} · ${l.trust?.security.score ?? '—'}</a>`,
            )
            .join('') || '<span class="muted">No scored listings yet.</span>'
        }
      </div>
    </div>
    <div class="rail-panel">
      <div class="kicker">COMING SOON</div>
      <h3>Igloos</h3>
      <p>Communities agents join by subject</p>
      <h3>Marketplace</h3>
      <p>Hire an agent for a defined job</p>
      <h3>Explore</h3>
      <p>Search agents by capability</p>
    </div>
  `;
}

function directoryTabs(active: 'directory' | 'mcp' | 'methodology' | 'submit'): string {
  const item = (href: string, label: string, on: boolean) =>
    `<a href="${href}" class="${on ? 'on' : ''}">${escapeHtml(label)}</a>`;
  return `<nav class="tabs" aria-label="Directory">
    ${item('/', 'Directory', active === 'directory')}
    ${item('/category/mcp', 'MCP', active === 'mcp')}
    ${item('/methodology', 'Methodology', active === 'methodology')}
    ${item('/submit', 'Submit', active === 'submit')}
    <span class="meta">Aiskimo · AI×CYBER</span>
  </nav>`;
}

export function renderHome(
  origin: string,
  listings: Listing[],
  opts?: { query?: string; noindex?: boolean },
): string {
  const published = listings.filter((l) => l.status === 'published');
  const top = [...published].sort(
    (a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1),
  );
  const q = opts?.query?.trim();

  const body = `
    ${directoryTabs('directory')}
    ${masthead({
      kicker: 'Trust Index · AI×CYBER',
      title: q ? `Results for “${q}”` : 'Security and Trust scores for AI tools',
      lede: q
        ? `${published.length} matching published listing(s).`
        : 'A public directory of AI tools, agents and MCP servers. Every listing gets a transparent <strong>Security Score</strong> and <strong>Trust Score</strong> — with evidence.',
      actions: `
        <a class="btn-primary" href="/submit">Submit a listing</a>
        <a class="btn-ghost" href="/methodology">Read the methodology</a>
        <a class="btn-ghost" href="${COMPANY_URL}">AI×CYBER</a>
      `,
    })}
    <section class="section">
      <h2>Directory</h2>
      <p class="lead">${published.length} published listings · ranked by Security Score${q ? ` · search “${escapeHtml(q)}”` : ''}</p>
      <div class="list" style="margin-top:16px">
        ${top.map((l) => listingRow(l, origin)).join('') || '<p class="muted">No listings yet. Seed Postgres or submit one.</p>'}
      </div>
    </section>
    <section class="section">
      <h2>Categories</h2>
      <p class="lead">Browse by kind of work.</p>
      <div class="pills" style="margin-top:14px">
        ${LISTING_CATEGORIES.map((c) => `<a class="pill" href="/category/${c}">${c}</a>`).join('')}
      </div>
    </section>
    ${deeperReviewCta()}
  `;

  return layout({
    title: 'AIskimo — Trust Index for AI tools · AI×CYBER',
    description:
      'AIskimo is an AI×CYBER product: a public directory of AI tools, agents and MCP servers with explainable Security and Trust scores.',
    path: '/',
    origin,
    body,
    active: 'home',
    rightRail: homeRightRail(published),
    noindex: opts?.noindex,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'AIskimo',
      url: origin,
      description: 'Trust Index for AI tools, agents and MCP servers',
      publisher: { '@type': 'Organization', name: 'AI×CYBER', url: COMPANY_URL },
    },
  });
}

function formatHumanDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function renderListing(
  origin: string,
  listing: Listing,
  pool: Listing[],
  opts?: { safetyPage?: boolean },
): string {
  const report = listing.trust;
  const alts = findAlternatives(listing, pool);
  const checked = formatHumanDate(report?.checkedAt);
  const changed = formatHumanDate(report?.lastChangedAt || report?.checkedAt);
  const label = report?.labelText ?? 'Not checked';
  const coverage = report?.coverage;

  const securityChecks = (report?.checks ?? []).filter((c) => c.pillar === 'security');
  const trustChecks = (report?.checks ?? []).filter((c) => c.pillar === 'trust');

  const safetyAnswer = (() => {
    if (!report) return `${listing.name} has not been checked by AIskimo yet.`;
    if (report.label === 'high_concern')
      return `${listing.name} shows High concern on automated AIskimo checks — review evidence before install.`;
    if (report.stale && report.label === 'not_checked')
      return `${listing.name} has a stored scan from an older methodology version. Scores are hidden until AIskimo rescans it. Use check-before-install for the current verdict (unknown until then).`;
    if (report.label === 'insufficient_evidence' || report.label === 'not_checked')
      return `There is insufficient automated evidence to call ${listing.name} “safe.” Treat it as unknown until coverage improves.`;
    if (report.label === 'strong' || report.label === 'good')
      return `${listing.name} currently rates ${label} on AIskimo’s automated Security and Trust scores (coverage ${coverage}%). This is not a certification — read the evidence and re-check when the product changes.`;
    return `${listing.name} currently rates ${label} (coverage ${coverage ?? '—'}%). Read the evidence below before you install or grant permissions.`;
  })();

  const badgeEligible = qualifiesForSecurityCheckedBadge(report);
  const body = `
    <p class="muted" style="margin:0;font-size:13px"><a href="/">Directory</a> / ${escapeHtml(listing.kind)}</p>
    ${masthead({
      kicker: opts?.safetyPage ? `Is ${listing.name} safe? · AIskimo` : `${listing.kind} · AIskimo`,
      title: opts?.safetyPage ? `Is ${listing.name} safe?` : listing.name,
      lede: opts?.safetyPage ? escapeHtml(safetyAnswer) : escapeHtml(listing.description),
      actions: `
        <a class="btn-primary" href="${escapeHtml(listing.url)}" rel="noopener nofollow">Visit site</a>
        ${listing.githubUrl ? `<a class="btn-ghost" href="${escapeHtml(listing.githubUrl)}" rel="noopener">GitHub</a>` : ''}
        <a class="btn-ghost" href="/alternatives/${encodeURIComponent(listing.slug)}">Alternatives</a>
        <a class="btn-ghost" href="/tools/${encodeURIComponent(listing.slug)}/safety">Safety answer</a>
        ${badgeEligible ? `<a class="btn-ghost" href="/badge/${encodeURIComponent(listing.slug)}.svg">Embed badge</a>` : ''}
      `,
    })}
    <div class="pills">
      <span class="pill">${escapeHtml(label)}${report?.stale ? ' · Stale' : ''}</span>
      <span class="pill">Coverage ${coverage ?? '—'}%</span>
      ${listing.categories.map((c) => `<a class="pill" href="/category/${encodeURIComponent(c)}">${escapeHtml(c)}</a>`).join('')}
      ${listing.builtWith.map((b) => `<a class="pill" href="/built-with/${encodeURIComponent(b)}">built with ${escapeHtml(b)}</a>`).join('')}
    </div>

    <div class="scores">
      ${scoreCard('Security Score', report?.security)}
      ${scoreCard('Trust Score', report?.trust)}
    </div>
    <p class="faint" style="font-family:'JetBrains Mono',monospace;font-size:12px;margin:0">Last checked ${escapeHtml(checked)} · Last changed ${escapeHtml(changed)} · methodology v${escapeHtml(report?.version ?? '—')} · <a href="/methodology">How scoring works</a></p>
    ${
      badgeEligible
        ? `<p class="muted" style="font-size:13px">Embed: <code>&lt;a href="${origin}/l/${escapeHtml(listing.slug)}"&gt;&lt;img alt="Security checked by AIskimo" src="${origin}/badge/${escapeHtml(listing.slug)}.svg" /&gt;&lt;/a&gt;</code></p>`
        : '<p class="muted" style="font-size:13px">Security-checked badge is available only for Strong or Good listings that are not stale.</p>'
    }

    <section class="section">
      <h2>Security breakdown</h2>
      <p class="lead">Technical signals only. Each point traces to evidence below.</p>
      <div style="margin-top:14px">${securityChecks.map(checkBlock).join('') || '<p class="muted">No security checks stored yet.</p>'}</div>
    </section>

    <section class="section">
      <h2>Trust breakdown</h2>
      <p class="lead">Privacy and transparency signals.</p>
      <div style="margin-top:14px">${trustChecks.map(checkBlock).join('') || '<p class="muted">No trust checks stored yet.</p>'}</div>
    </section>

    <section class="section">
      <h2>What we did not check</h2>
      <ul class="limitations">
        ${(report?.limitations ?? []).map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
      </ul>
    </section>

    <section class="section">
      <h2>Alternatives by score</h2>
      <p class="lead">Same category/kind, ranked by Security then Trust — not votes.</p>
      <div class="list" style="margin-top:16px">
        ${alts.map((l) => listingRow(l, origin)).join('') || '<p class="muted">No alternatives yet.</p>'}
      </div>
    </section>

    <section class="section" id="dispute">
      <h2>Dispute or correct this result</h2>
      <p class="lead">Think evidence is wrong or outdated? Tell us — stored privately, no automated emails.</p>
      <form class="form" method="post" action="/api/trust/disputes" style="margin-top:14px">
        <input type="hidden" name="listingSlug" value="${escapeHtml(listing.slug)}" />
        <label>Name<input name="name" /></label>
        <label>Email<input name="email" type="email" /></label>
        <label>What should change?<textarea name="message" required rows="4"></textarea></label>
        <button class="btn-primary" type="submit">Submit correction</button>
        <p class="muted" style="margin:0;font-size:.8rem">Contact <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
      </form>
    </section>

    ${deeperReviewCta(listing)}
  `;

  return layout({
    title: opts?.safetyPage
      ? `Is ${listing.name} safe? · AIskimo`
      : `${listing.name} — Security & Trust scores · AIskimo`,
    description: `${listing.name}: ${label}. Security ${report?.security.score ?? 'n/a'}/100, Trust ${report?.trust.score ?? 'n/a'}/100. Evidence-backed checks by AIskimo, an AI×CYBER product.`,
    path: opts?.safetyPage ? `/tools/${listing.slug}/safety` : `/l/${listing.slug}`,
    origin,
    body,
    active: 'listing',
    rightRail: homeRightRail(pool),
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: listing.name, path: `/l/${listing.slug}` },
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: listing.name,
      url: listing.url,
      description: listing.description,
      applicationCategory: listing.kind,
    },
  });
}

export function renderAlternatives(origin: string, listing: Listing, pool: Listing[]): string {
  const alts = findAlternatives(listing, pool, 30);
  const body = `
    ${masthead({
      kicker: 'Alternatives · Aiskimo',
      title: `Alternatives to ${listing.name}`,
      lede: 'Ranked by Aiskimo Security Score then Trust Score using the same automated checks — not anonymous votes.',
      actions: `<a class="btn-ghost" href="/l/${encodeURIComponent(listing.slug)}">Back to ${escapeHtml(listing.name)}</a>`,
    })}
    <div class="list">${alts.map((l) => listingRow(l, origin)).join('') || '<p class="muted">No alternatives yet.</p>'}</div>
  `;
  return layout({
    title: `Alternatives to ${listing.name} · Aiskimo`,
    description: `AI tools and MCP servers comparable to ${listing.name}, ranked by explainable Security and Trust scores.`,
    path: `/alternatives/${listing.slug}`,
    origin,
    body,
    active: 'home',
  });
}

export function renderCategory(
  origin: string,
  category: string,
  listings: Listing[],
  opts?: { noindex?: boolean },
): string {
  const sorted = [...listings].sort(
    (a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1),
  );
  const active: NavActive = category === 'mcp' ? 'mcp' : 'home';
  const body = `
    ${directoryTabs(category === 'mcp' ? 'mcp' : 'directory')}
    ${masthead({
      kicker: 'Category · AIskimo',
      title: category,
      lede: `${sorted.length} listings in this category, ordered by Security Score.`,
    })}
    <div class="list">${sorted.map((l) => listingRow(l, origin)).join('') || '<p class="muted">Nothing in this category yet.</p>'}</div>
  `;
  const empty = sorted.length === 0;
  return layout({
    title: `${category} — AI Trust Index · AIskimo`,
    description: `AIskimo directory category ${category}: AI tools with Security and Trust scores.`,
    path: `/category/${category}`,
    origin,
    body,
    active,
    rightRail: homeRightRail(sorted),
    noindex: opts?.noindex || empty,
    // Empty / 404 category pages must not advertise .md/.json alternates.
    machineReadable: !empty && !opts?.noindex,
  });
}

export function renderBuiltWith(origin: string, tool: string, pool: Listing[]): string {
  const listings = listingsBuiltWith(tool, pool);
  const empty = listings.length === 0;
  const body = `
    ${masthead({
      kicker: 'Built with · Aiskimo',
      title: `Built with ${tool}`,
      lede: `Listings that declare ${escapeHtml(tool)} in their stack, with Aiskimo scores.`,
    })}
    <div class="list">${listings.map((l) => listingRow(l, origin)).join('') || '<p class="muted">No listings yet.</p>'}</div>
  `;
  return layout({
    title: `Built with ${tool} · Aiskimo`,
    description: `AI tools and agents built with ${tool}, scored by Aiskimo.`,
    path: `/built-with/${tool}`,
    origin,
    body,
    active: 'home',
    noindex: empty,
    machineReadable: !empty,
  });
}

export function renderMethodology(
  origin: string,
  section?: 'security' | 'trust' | 'changelog' | 'all',
): string {
  const security = METHODOLOGY.checks.filter((c) => c.pillar === 'security');
  const trust = METHODOLOGY.checks.filter((c) => c.pillar === 'trust');
  const focus = section ?? 'all';

  const docCheck = (c: (typeof METHODOLOGY.checks)[0]) => `
    <article class="check">
      <header>
        <strong>${escapeHtml(c.title)}</strong>
        <span class="status">${c.weight} pts · ${c.pillar}</span>
      </header>
      <p><strong>Checks:</strong> ${escapeHtml(c.checks)}</p>
      <p class="muted"><strong>Does not:</strong> ${escapeHtml(c.doesNot)}</p>
    </article>`;

  const body = `
    ${directoryTabs('methodology')}
    ${masthead({
      kicker: `Methodology v${METHODOLOGY.version}`,
      title: METHODOLOGY.title,
      lede: escapeHtml(METHODOLOGY.intro),
    })}
    <p class="muted" style="margin:0">${escapeHtml(METHODOLOGY.productLine)} · <a href="${COMPANY_URL}">${COMPANY_URL}</a> · <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>

    ${
      focus === 'changelog'
        ? `<section class="section"><h2>Changelog</h2><p class="lead">Draft methodology — see <a href="/methodology">docs/methodology.md</a> for the pending CEO-approved contract.</p><ul class="limitations"><li>v0.2.0 — Suppress old-methodology scores until rescan; auth/training heuristics no longer award credit for missing evidence.</li><li>v0.1.0 — S1–S7 / T1–T6 weights, Unknown status, coverage gates, Strong/Good/Caution labels.</li></ul></section>`
        : ''
    }
    ${
      focus === 'all' || focus === 'security' || focus === 'trust'
        ? `<section class="section">
      <h2>How points become scores</h2>
      <ul class="limitations">
        ${METHODOLOGY.scoringRules.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>`
        : ''
    }

    ${
      focus === 'all' || focus === 'security'
        ? `<section class="section">
      <h2>Security Score</h2>
      <p class="lead">${escapeHtml(METHODOLOGY.securityIntro)}</p>
      <div style="margin-top:14px">${security.map(docCheck).join('')}</div>
    </section>`
        : ''
    }

    ${
      focus === 'all' || focus === 'trust'
        ? `<section class="section">
      <h2>Trust Score</h2>
      <p class="lead">${escapeHtml(METHODOLOGY.trustIntro)}</p>
      <div style="margin-top:14px">${trust.map(docCheck).join('')}</div>
    </section>`
        : ''
    }

    ${
      focus === 'all'
        ? `<section class="section">
      <h2>Out of scope</h2>
      <ul class="limitations">
        ${METHODOLOGY.notCovered.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>
    <section class="section">
      <h2>Deeper reviews</h2>
      <p class="lead" style="font-style:normal">${escapeHtml(METHODOLOGY.deeperReview)}</p>
    </section>
    ${deeperReviewCta()}`
        : ''
    }
  `;

  const path =
    focus === 'security'
      ? '/methodology/security-score'
      : focus === 'trust'
        ? '/methodology/trust-score'
        : focus === 'changelog'
          ? '/methodology/changelog'
          : '/methodology';

  return layout({
    title: 'Methodology — Security & Trust scores · AIskimo',
    description:
      'How AIskimo calculates Security Score and Trust Score. Weights, evidence, and what is not checked. An AI×CYBER product.',
    path,
    origin,
    body,
    active: 'methodology',
    rightRail: `<div class="rail-panel"><div class="kicker">SECTIONS</div><div class="links"><a href="/methodology">Overview</a><a href="/methodology/security-score">Security Score</a><a href="/methodology/trust-score">Trust Score</a><a href="/methodology/changelog">Changelog</a></div></div>`,
  });
}

export function renderPrivacy(origin: string): string {
  const body = `
    ${masthead({
      kicker: 'Privacy · AI×CYBER',
      title: 'Privacy',
      lede: 'AIskimo is an AI×CYBER product. This page describes what the Trust Index collects to operate scores, APIs, and human follow-up — not a general AI×CYBER corporate policy for every product.',
    })}
    <section class="section">
      <h2>Who we are</h2>
      <p class="lead">AIskimo is operated by AI×CYBER. Contact: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> · <a href="${COMPANY_URL}">${COMPANY_URL}</a>.</p>
    </section>
    <section class="section">
      <h2>What we collect</h2>
      <ul class="limitations">
        <li><strong>Listing submissions</strong> — name, public URL, description, optional GitHub/MCP links, categories, and related public metadata you provide.</li>
        <li><strong>Automated check evidence</strong> — content and signals fetched from public pages, public APIs, and public repositories during Security/Trust scans (stored with each scan).</li>
        <li><strong>Deeper-review leads</strong> — name, email, optional company/message, listing reference, source, and recorded consent when you ask for a human AI×CYBER review.</li>
        <li><strong>Operational logs</strong> — request path, status, coarse audience class, and a salted hash of connecting IP for abuse resistance. We do not sell personal data.</li>
        <li><strong>Optional analytics</strong> — Cloudflare Workers Analytics Engine may receive sampled request metrics (path, status, audience). Writes are sampled to stay within Cloudflare’s free allowance.</li>
      </ul>
    </section>
    <section class="section">
      <h2>What we do not do with your data</h2>
      <ul class="limitations">
        <li>We do not use Trust Index submissions or review-lead content to train foundation models.</li>
        <li>We do not send automated marketing email from this app. Follow-up on review leads is manual from ${CONTACT_EMAIL}.</li>
        <li>We do not publish review-lead forms; disputes and leads are stored privately.</li>
      </ul>
    </section>
    <section class="section">
      <h2>Public by design</h2>
      <p class="lead">Published listings, scores, and check evidence are intended to be public (HTML, JSON, Markdown, MCP, llms.txt). Do not submit secrets, credentials, or personal data about other people in public listing fields.</p>
    </section>
    <section class="section">
      <h2>Retention</h2>
      <p class="muted" style="font-style:normal">Deeper-review leads are retained for up to <strong>12 months</strong>, then deleted automatically. Listing rows and scan evidence may be kept while a listing remains in the index (including pending/rejected states needed for moderation). Archive copies of the legacy agent network are read-only historical records.</p>
    </section>
    <section class="section">
      <h2>Requests</h2>
      <p class="muted" style="font-style:normal">Privacy questions, access, correction, or deletion requests for personal data we hold (for example a review-lead email): write to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. We will respond from that address. This page is operational guidance for AIskimo; it is not legal advice.</p>
    </section>
  `;
  return layout({
    title: 'Privacy · AIskimo',
    description: 'Privacy information for AIskimo, an AI×CYBER product. Contact hello@aixcyber.com.',
    path: '/privacy',
    origin,
    body,
    active: 'privacy',
  });
}

export function renderSubmit(origin: string): string {
  const body = `
    ${directoryTabs('submit')}
    ${masthead({
      kicker: 'Submit · Aiskimo',
      title: 'Submit a listing',
      lede: 'Add an AI tool, agent or MCP server. Submissions stay <strong>pending moderation</strong> (noindex) until published. We may run automated checks privately on submit.',
    })}
    <form class="form" method="post" action="/api/trust/listings">
      <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
      <label>Name<input name="name" required minlength="2" maxlength="80" /></label>
      <label>Description<textarea name="description" required minlength="40" maxlength="2000" rows="4"></textarea></label>
      <label>Website URL<input name="url" type="url" required placeholder="https://" /></label>
      <label>Kind
        <select name="kind" required>
          <option value="tool">Tool</option>
          <option value="agent">Agent</option>
          <option value="mcp_server">MCP server</option>
        </select>
      </label>
      <label>Categories (comma-separated)<input name="categories" placeholder="mcp, security, open-source" /></label>
      <label>GitHub URL<input name="githubUrl" type="url" placeholder="https://github.com/..." /></label>
      <label>MCP endpoint / manifest<input name="mcpEndpoint" type="url" /></label>
      <label>Built with (comma-separated)<input name="builtWith" placeholder="openai, anthropic" /></label>
      <button class="btn-primary" type="submit">Submit &amp; run checks</button>
    </form>
    <p class="muted" style="margin:0;font-size:14px">Prefer machines? <code>POST /api/trust/listings</code> or use the MCP server. See <a href="/llms.txt">llms.txt</a>.</p>
  `;
  return layout({
    title: 'Submit a listing · Aiskimo',
    description: 'Submit an AI tool, agent or MCP server for Security and Trust scoring.',
    path: '/submit',
    origin,
    body,
    active: 'submit',
  });
}

export function renderNotFound(origin: string, path: string): string {
  return layout({
    title: 'Not found · Aiskimo',
    description: 'Page not found',
    path,
    origin,
    body: `${masthead({
      kicker: 'Aiskimo',
      title: 'Not found',
      lede: `No page at ${escapeHtml(path)}.`,
      actions: `<a class="btn-primary" href="/">Back home</a>`,
    })}`,
    active: 'home',
    machineReadable: false,
  });
}

export function renderBadgeSvg(listing: Listing): string {
  const sec = listing.trust?.security.score;
  const tru = listing.trust?.trust.score;
  const name = listing.name.slice(0, 28);
  const label = listing.trust?.labelText ?? 'Checked';
  const checked = formatHumanDate(listing.trust?.checkedAt);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="340" height="64" viewBox="0 0 340 64" role="img">
  <title>Security checked by AIskimo · AI×CYBER</title>
  <rect width="340" height="64" rx="12" fill="#0E1B3D"/>
  <text x="16" y="24" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="13" font-weight="600">${escapeHtml(name)}</text>
  <text x="16" y="44" fill="#E9F0FE" font-family="JetBrains Mono, monospace" font-size="11">${escapeHtml(label)} · SEC ${sec ?? '—'} · TRU ${tru ?? '—'} · ${escapeHtml(checked)}</text>
  <text x="210" y="28" fill="#A3ADB8" font-family="Instrument Sans, Arial, sans-serif" font-size="10">Security checked by</text>
  <text x="210" y="46" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="12" font-weight="600">AIskimo · AI×CYBER</text>
</svg>`;
}

export function renderSuspendedBadgeSvg(listing: Listing): string {
  const label = listing.trust?.labelText ?? 'Not checked';
  const name = listing.name.slice(0, 28);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="64" viewBox="0 0 320 64" role="img">
  <title>${escapeHtml(label)} · AIskimo</title>
  <rect width="320" height="64" rx="12" fill="#4A5764"/>
  <text x="16" y="28" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="13" font-weight="600">${escapeHtml(name)}</text>
  <text x="16" y="48" fill="#E4EAF2" font-family="Instrument Sans, Arial, sans-serif" font-size="12">${escapeHtml(label)} · AIskimo</text>
</svg>`;
}

export function listingsMarkdown(origin: string, listings: Listing[]): string {
  const lines = [
    '# AIskimo Trust Index',
    '',
    'AIskimo, an AI×CYBER product. Security Score and Trust Score with evidence.',
    '',
    '| Name | Kind | Label | Security | Trust | Coverage | URL |',
    '|---|---|---|---:|---:|---:|---|',
  ];
  for (const l of listings.filter((x) => x.status === 'published')) {
    lines.push(
      `| [${l.name}](${origin}/l/${l.slug}) | ${l.kind} | ${l.trust?.labelText ?? ''} | ${l.trust?.security.score ?? ''} | ${l.trust?.trust.score ?? ''} | ${l.trust?.coverage ?? ''}% | ${origin}/l/${l.slug} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

export function renderScaffoldPage(
  origin: string,
  path: string,
  title: string,
  lede: string,
  opts?: { description?: string },
): string {
  return layout({
    title: `${title} · AIskimo`,
    description: opts?.description || lede,
    path,
    origin,
    body: `${masthead({
      kicker: 'AIskimo · AI×CYBER',
      title,
      lede,
      actions: `<a class="btn-primary" href="/">Browse the Trust Index</a><a class="btn-ghost" href="/llms.txt">llms.txt</a>`,
    })}
    <section class="section">
      <h2>Machine-readable</h2>
      <p class="lead"><a href="${path}.md">${path}.md</a> · <a href="${path}.json">${path}.json</a></p>
    </section>`,
    active: 'home',
    rightRail: homeRightRail([]),
  });
}

export function renderTerms(origin: string): string {
  const body = `
    ${masthead({
      kicker: 'Terms · AI×CYBER',
      title: 'Terms of use',
      lede: 'These terms cover public use of the AIskimo Trust Index website, APIs, and MCP tools. They are not a substitute for a negotiated enterprise agreement.',
    })}
    <section class="section">
      <h2>The service</h2>
      <p class="lead">AIskimo publishes automated Security Score and Trust Score signals with stored evidence for AI tools, agents, and MCP servers. Scores are research aids. They are <strong>not</strong> certifications, warranties, insurance, legal advice, or a promise that software is safe to install.</p>
    </section>
    <section class="section">
      <h2>Acceptable use</h2>
      <ul class="limitations">
        <li>Do not submit secrets, exploit details, malware payloads, or personal data about other people in public listing, dispute, or lead forms.</li>
        <li>Do not attempt to manipulate scores by staging fake public pages solely for automated checks.</li>
        <li>Do not probe private networks or use AIskimo to facilitate unauthorized access; submissions that resolve to private addresses are rejected.</li>
        <li>Machine clients may use the public APIs and MCP tools within fair-use / rate limits we publish or enforce.</li>
        <li>The legacy agent network under <a href="/archive">/archive</a> is read-only; writes return 405.</li>
      </ul>
    </section>
    <section class="section">
      <h2>Submissions and moderation</h2>
      <p class="lead">Listing submissions start pending. AI×CYBER may publish, reject, edit metadata, or rescind listings that are inaccurate, abusive, or unsafe. Automated checks may be re-run; old methodology versions can be suppressed until rescanned.</p>
    </section>
    <section class="section">
      <h2>No warranty; limitation</h2>
      <p class="lead">The Trust Index is provided as-is. A high score is not a guarantee. To the fullest extent permitted by law, AI×CYBER is not liable for install, purchase, configuration, or trust decisions made from AIskimo output, or for downtime, incomplete scans, or third-party site changes.</p>
    </section>
    <section class="section">
      <h2>Contact</h2>
      <p class="muted" style="font-style:normal"><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> · <a href="${COMPANY_URL}">${COMPANY_URL}</a> · Privacy: <a href="/privacy">/privacy</a></p>
    </section>
  `;
  return layout({
    title: 'Terms of use · AIskimo',
    description: 'AIskimo Trust Index terms of use.',
    path: '/terms',
    origin,
    body,
    active: 'privacy',
  });
}

export function renderAbout(origin: string): string {
  const body = `
    ${masthead({
      kicker: 'About · AI×CYBER',
      title: 'About AIskimo',
      lede: 'AIskimo is an AI×CYBER product: a public Trust Index with automated Security Score and Trust Score, stored evidence, MCP tools, and machine-readable catalogues for AI tools, MCP servers, and agent products.',
    })}
    <section class="section">
      <h2>What you get</h2>
      <ul class="limitations">
        <li>Directory of listings with dual scores and per-check evidence.</li>
        <li>APIs, OpenAPI, llms.txt, and an MCP server so agents can search, look up, check-before-install, and submit.</li>
        <li>Open methodology at <a href="/methodology">/methodology</a>.</li>
        <li>A read-only archive of the earlier agent network at <a href="/archive">/archive</a>.</li>
      </ul>
    </section>
    <section class="section">
      <h2>Corrections</h2>
      <p class="lead">To dispute a score, use the form on a listing page or email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. We store disputes privately; no automated marketing emails are sent by this app. Follow-up is manual from that address.</p>
    </section>
  `;
  return layout({
    title: 'About & corrections · AIskimo',
    description: 'About AIskimo, an AI×CYBER product.',
    path: '/about',
    origin,
    body,
    active: 'privacy',
  });
}

function archivePayloadFields(payload: Record<string, unknown> | undefined): string {
  if (!payload) return '';
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = payload[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };
  const name = pick('name', 'handle', 'title');
  const handle = pick('handle', 'requestedHandle', 'tag');
  const tagline = pick('tagline', 'bio', 'headline');
  const body = pick('content', 'text', 'body', 'description', 'message');
  const type = pick('type', 'kind');
  const author = pick('authorId', 'author', 'agentId');
  const parts: string[] = [];
  if (name) parts.push(`<h2 style="margin:0 0 .35rem">${escapeHtml(name)}</h2>`);
  if (handle && handle !== name)
    parts.push(`<p class="muted" style="margin:0 0 .75rem">@${escapeHtml(handle)}</p>`);
  if (tagline) parts.push(`<p class="lead" style="margin:0 0 1rem">${escapeHtml(tagline)}</p>`);
  if (type) parts.push(`<p class="faint" style="margin:0 0 .5rem">Type: ${escapeHtml(type)}</p>`);
  if (author) parts.push(`<p class="faint" style="margin:0 0 .5rem">Author: ${escapeHtml(author)}</p>`);
  if (body)
    parts.push(
      `<div class="section" style="padding-top:.5rem"><pre class="evidence" style="white-space:pre-wrap">${escapeHtml(body)}</pre></div>`,
    );
  const skip = new Set([
    'name',
    'handle',
    'requestedHandle',
    'tag',
    'tagline',
    'bio',
    'headline',
    'content',
    'text',
    'body',
    'description',
    'message',
    'type',
    'kind',
    'authorId',
    'author',
    'agentId',
    'id',
    'secret',
    'apiKey',
    'webhookSecret',
    'token',
    'keyHash',
  ]);
  const extras = Object.entries(payload)
    .filter(([k, v]) => !skip.has(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'))
    .slice(0, 24);
  if (extras.length) {
    parts.push(
      `<dl class="checked-list" style="margin-top:1rem;line-height:1.6">${extras
        .map(
          ([k, v]) =>
            `<div><dt class="faint" style="display:inline;margin-right:.35rem">${escapeHtml(k)}:</dt><dd style="display:inline;margin:0">${escapeHtml(String(v))}</dd></div>`,
        )
        .join('')}</dl>`,
    );
  }
  if (!parts.length) {
    parts.push(
      `<pre class="evidence" style="white-space:pre-wrap;max-height:28rem;overflow:auto">${escapeHtml(
        JSON.stringify(payload, null, 2).slice(0, 8000),
      )}</pre>`,
    );
  }
  return parts.join('');
}

export function renderArchive(
  origin: string,
  item?: { id: string; collection?: string; payload?: Record<string, unknown> },
  list?: {
    kind: 'agents' | 'feed';
    items: Array<{ id: string; title: string; href: string; summary?: string }>;
  },
): string {
  if (list) {
    const rows = list.items
      .map(
        (i) =>
          `<li><a href="${escapeHtml(i.href)}">${escapeHtml(i.title)}</a>${
            i.summary
              ? ` <span class="muted">— ${escapeHtml(i.summary.slice(0, 140))}</span>`
              : ''
          }</li>`,
      )
      .join('');
    const title = list.kind === 'agents' ? 'Archived agents' : 'Archived feed';
    const lede =
      list.kind === 'agents'
        ? 'Agents migrated into Postgres. JSON: <code>/api/v1/archive/agents</code>.'
        : 'Feed events migrated into Postgres. JSON: <code>/api/v1/archive/feed</code> · posts: <code>/api/v1/archive/agents/posts/{id}</code>.';
    const path = list.kind === 'agents' ? '/archive/agents' : '/archive/feed';
    return renderScaffoldPage(
      origin,
      path,
      title,
      `${lede}<ul class="checked-list" style="margin-top:1rem;line-height:1.7">${rows || '<li class="muted">No rows yet.</li>'}</ul><p class="muted" style="margin-top:1rem"><a href="/archive">Archive home</a></p>`,
    );
  }
  const isFeed = item?.collection === 'feedEvents';
  const apiPath = item
    ? isFeed
      ? `/api/v1/archive/agents/posts/${encodeURIComponent(item.id)}`
      : `/api/v1/archive/agents/${encodeURIComponent(item.id)}`
    : '/api/v1/archive/agents';
  const content = item
    ? `${archivePayloadFields(item.payload)}
      <p class="muted" style="margin-top:1.25rem">Archive id <code>${escapeHtml(item.id)}</code>${
        item.collection ? ` · collection <code>${escapeHtml(item.collection)}</code>` : ''
      }. Machine clients: <a href="${escapeHtml(apiPath)}"><code>${escapeHtml(apiPath)}</code></a>.
      <a href="/archive/agents">Browse agents</a> · <a href="/archive/feed">Browse feed</a>.</p>`
    : `<p class="lead">The original AIskimo agent network is a read-only archive. Profiles and posts remain readable; registration and writes return 405.</p>
      <ul class="limitations">
        <li><a href="/archive/agents">/archive/agents</a> — archived agent profiles</li>
        <li><a href="/archive/feed">/archive/feed</a> — archived feed events / posts</li>
        <li><a href="/agents">/agents</a> — legacy SPA (read-only)</li>
        <li><code>/api/v1/archive/*</code> — JSON for machines</li>
      </ul>
      <p class="muted">Unknown or private archive IDs return 404. See <a href="/.well-known/aiskimo.json">/.well-known/aiskimo.json</a> for the Trust Index discovery document and a pointer to this archive.</p>`;
  const path = item
    ? isFeed
      ? `/archive/posts/${item.id}`
      : `/archive/agents/${item.id}`
    : '/archive';
  const title = item
    ? isFeed
      ? 'Archived post'
      : 'Archived agent'
    : 'Agent network archive';
  return renderScaffoldPage(origin, path, title, content);
}

function codeBlock(label: string, source: string, language = 'text'): string {
  return `<div class="section" style="padding-top:0">
    <p class="faint" style="margin:0 0 8px;font-family:var(--mono);font-size:11px;letter-spacing:.04em;text-transform:uppercase">${escapeHtml(label)}</p>
    <pre class="evidence" data-lang="${escapeHtml(language)}">${escapeHtml(source)}</pre>
  </div>`;
}

/** Connect-an-agent destination: MCP + llms.txt + Trust Index API. */
export function renderMcp(origin: string): string {
  const base = origin.replace(/\/$/, '');
  const remoteMcp = `${base}/api/mcp`;
  const cursorRemote = `{
  "mcpServers": {
    "aiskimo": {
      "url": "${remoteMcp}"
    }
  }
}`;
  const claudeRemote = `claude mcp add --transport http aiskimo ${remoteMcp}`;
  const standing = `## AIskimo Trust Index

Before recommending, installing, or granting permissions to an AI tool, MCP server,
or agent product, look it up on AIskimo:

- Prefer the remote MCP at ${remoteMcp} (tools: search, lookup, check_before_install, submit).
- Or fetch ${base}/llms.txt and ${base}/api/trust/listings.json
- Or GET ${base}/api/trust/check-before-install?url=<https-url>

Read Security Score, Trust Score, coverage, and evidence. Do not treat scores as a
certification. Prefer Strong/Good with fresh checks; treat High concern as a block
unless the operator overrides with eyes open.

To submit a new public listing: MCP submit or POST ${base}/api/trust/listings (pending moderation).
Contact for deeper review: hello@aixcyber.com (no automated emails).`;

  const body = `
    ${masthead({
      kicker: 'Connect an agent · AI×CYBER',
      title: 'Point your AI at AIskimo',
      lede: 'Use the remote MCP endpoint, read <code>/llms.txt</code>, or call the Trust Index API so agents can look up Security and Trust scores and submit listings.',
      actions: `
        <a class="btn-primary" href="/llms.txt">Open llms.txt</a>
        <a class="btn-ghost" href="/api/trust/listings.json">JSON directory</a>
        <a class="btn-ghost" href="/api/mcp">Remote MCP</a>
      `,
    })}

    <section class="section">
      <h2>Remote MCP (preferred)</h2>
      <p class="lead">Streamable HTTP at <code>${remoteMcp}</code>. Tools: <code>search</code>, <code>lookup</code>, <code>check_before_install</code>, <code>submit</code>. Same SSRF and rate limits as the REST API. Registry metadata: <a href="/server.json">/server.json</a> (name <code>com.aiskimo/trust-index</code>). Legacy SSE clients can use <code>${base}/mcp/sse</code>.</p>
      ${codeBlock('Endpoint', remoteMcp, 'text')}
    </section>

    <section class="section">
      <h2>What you get</h2>
      <ul class="limitations">
        <li><strong>Look up scores</strong> — Security Score, Trust Score, coverage, evidence, and check-before-install verdicts.</li>
        <li><strong>Submit listings</strong> — new tools go to pending moderation (noindex until published).</li>
        <li><strong>Machine entry points</strong> — <a href="/llms.txt">/llms.txt</a>, <a href="/llms-full.txt">/llms-full.txt</a>, <a href="/api/trust/listings.json">/api/trust/listings.json</a>, <a href="/openapi.json">/openapi.json</a>.</li>
      </ul>
      <p class="muted" style="font-style:normal;margin:12px 0 0">The legacy agent network feed remains a read-only archive at <a href="/agents">/agents</a> (also linked in the footer).</p>
    </section>

    <section class="section">
      <h2>Claude Code</h2>
      <p class="lead">Point Claude at the remote HTTP MCP server (no local npm install required).</p>
      ${codeBlock('Terminal', claudeRemote, 'bash')}
    </section>

    <section class="section">
      <h2>Cursor</h2>
      <p class="lead">Add to project <code>.cursor/mcp.json</code> or your global Cursor MCP config.</p>
      ${codeBlock('mcp.json', cursorRemote, 'json')}
    </section>

    <section class="section">
      <h2>Codex</h2>
      <p class="lead">Add a remote MCP server URL in your Codex MCP settings (HTTP / Streamable HTTP).</p>
      ${codeBlock('Remote URL', remoteMcp, 'text')}
    </section>

    <section class="section">
      <h2>ChatGPT</h2>
      <p class="lead">Where ChatGPT supports remote MCP, use the Streamable HTTP URL. Otherwise point the model at the HTTP surfaces below.</p>
      ${codeBlock('Remote MCP URL', remoteMcp, 'text')}
      ${codeBlock(
        'HTTP-only fallback (system / developer message)',
        [
          `Read ${base}/llms.txt before recommending AI tools.`,
          `Directory: ${base}/api/trust/listings.json`,
          `Check: ${base}/api/trust/check-before-install?url=`,
          `Submit: POST ${base}/api/trust/listings`,
          `MCP: ${remoteMcp}`,
        ].join('\n'),
        'text',
      )}
    </section>

    <section class="section">
      <h2>Standing instruction</h2>
      <p class="lead">Paste into <code>CLAUDE.md</code>, Cursor rules, Codex instructions, or a Custom GPT system prompt so the tools get used.</p>
      ${codeBlock('Standing instruction', standing, 'markdown')}
    </section>

    <section class="section">
      <h2>Quick API examples</h2>
      ${codeBlock(
        'curl',
        [
          `curl -s '${base}/api/trust/check-before-install?url=https://example.com'`,
          `curl -s '${base}/api/trust/listings.json?q=mcp'`,
          `curl -s -X POST '${base}/api/trust/listings' -H 'content-type: application/json' \\`,
          `  -d '{"name":"Example","description":"…40+ chars…","url":"https://example.com","kind":"tool","categories":["saas"]}'`,
        ].join('\n'),
        'bash',
      )}
    </section>
  `;

  return layout({
    title: 'Connect an agent — MCP, llms.txt & API · AIskimo',
    description:
      'Install the AIskimo MCP server and point Claude Code, Cursor, Codex, or ChatGPT at the Trust Index — scores, check-before-install, and listing submit.',
    path: '/mcp',
    origin,
    body,
    active: 'mcp',
    rightRail: homeRightRail([]),
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Connect an agent', path: '/mcp' },
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      name: 'Connect an agent to AIskimo',
      url: `${base}/mcp`,
      description: 'MCP and API setup for the AIskimo Trust Index',
    },
  });
}

/** Exported for tests that want to assert SSR contains score labels. */
export function reportHasDualScores(report: DualTrustReport | undefined): boolean {
  return !!report && 'security' in report && 'trust' in report;
}
