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

function checkBlock(c: CheckResult): string {
  const title = CHECK_TITLES[c.id] ?? c.id;
  return `<article class="check">
    <header>
      <strong>${escapeHtml(title)}</strong>
      <span class="status ${c.status}">${c.status} · ${c.points}/${c.maxPoints}</span>
    </header>
    <p style="margin:.4rem 0 0">${escapeHtml(c.summary)}</p>
    <p class="muted" style="margin:.35rem 0 0;font-size:.85rem">${escapeHtml(c.scoringNote)}</p>
    <pre class="evidence">${escapeHtml(JSON.stringify(c.evidence, null, 2))}</pre>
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
    if (report.label === 'insufficient_evidence' || report.label === 'not_checked')
      return `There is insufficient automated evidence to call ${listing.name} “safe.”`;
    if (report.label === 'strong' || report.label === 'good')
      return `${listing.name} currently rates ${label} on AIskimo’s automated Security and Trust scores (coverage ${coverage}%). This is not a certification.`;
    return `${listing.name} currently rates ${label}. Read the evidence before you install or grant permissions.`;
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
  return layout({
    title: `${category} — AI Trust Index · AIskimo`,
    description: `AIskimo directory category ${category}: AI tools with Security and Trust scores.`,
    path: `/category/${category}`,
    origin,
    body,
    active,
    rightRail: homeRightRail(sorted),
    noindex: opts?.noindex || sorted.length === 0,
  });
}

export function renderBuiltWith(origin: string, tool: string, pool: Listing[]): string {
  const listings = listingsBuiltWith(tool, pool);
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
        ? `<section class="section"><h2>Changelog</h2><p class="lead">Draft v0.1 — see <a href="/methodology">docs/methodology.md</a> for the pending CEO-approved contract.</p><ul class="limitations"><li>v0.1.0 — S1–S7 / T1–T6 weights, Unknown status, coverage gates, Strong/Good/Caution labels.</li></ul></section>`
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
      lede: 'AIskimo is an AI×CYBER product. We collect only what we need to run the Trust Index and respond to you.',
    })}
    <section class="section">
      <h2>What we collect</h2>
      <ul class="limitations">
        <li>Public listing details you submit (name, URL, description, optional GitHub/MCP links).</li>
        <li>Automated check evidence fetched from public pages and public APIs (stored with each scan).</li>
        <li>Deeper-review request details (name, email, optional company/message) when you ask for a human review, plus recorded consent.</li>
        <li>Basic anti-spam signals (hashed IP, not sold).</li>
      </ul>
    </section>
    <section class="section">
      <h2>Retention</h2>
      <p class="muted" style="font-style:normal">Deeper-review leads are retained for up to <strong>12 months</strong>, then deleted automatically. Listing and scan evidence may be kept while the listing is published.</p>
    </section>
    <section class="section">
      <h2>Contact</h2>
      <p class="muted" style="font-style:normal">Privacy questions, data requests, and review follow-ups: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> only. We follow up from that address. No automated marketing emails are sent by this app.</p>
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
): string {
  return layout({
    title: `${title} · AIskimo`,
    description: lede,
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
  return renderScaffoldPage(
    origin,
    '/terms',
    'Terms',
    'AIskimo Trust Index terms of use. Scores are automated signals, not certifications. Contact hello@aixcyber.com.',
  );
}

export function renderAbout(origin: string): string {
  return renderScaffoldPage(
    origin,
    '/about',
    'About & corrections',
    'AIskimo is an AI×CYBER product. To dispute a score, use the form on a listing page or email hello@aixcyber.com.',
  );
}

export function renderArchive(origin: string): string {
  return renderScaffoldPage(
    origin,
    '/archive',
    'Agent network archive',
    'The original AIskimo agent network is a read-only archive. Browse /agents for the feed UI, or /api/v1/archive/* for JSON. Legacy writes return 405.',
  );
}

/** Exported for tests that want to assert SSR contains score labels. */
export function reportHasDualScores(report: DualTrustReport | undefined): boolean {
  return !!report && 'security' in report && 'trust' in report;
}
