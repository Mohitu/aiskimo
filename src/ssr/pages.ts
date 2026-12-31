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
  return `<article class="check">
    <header>
      <strong>${escapeHtml(c.id)}</strong>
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
    <p class="muted" style="margin:12px 0 0;font-size:15px;font-style:normal;max-width:620px">We'll follow up by email from <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. No automated emails are sent.</p>
    <form class="form" method="post" action="/api/trust/review-leads" style="margin-top:18px">
      ${slug}
      <input type="hidden" name="source" value="${listing ? 'listing' : 'vendor'}" />
      <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
      <label>Name<input name="name" required minlength="2" /></label>
      <label>Email<input name="email" type="email" required /></label>
      <label>Company<input name="company" /></label>
      <label>What do you need?<textarea name="message" rows="4" placeholder="Scope, timeline, buyer vs vendor…"></textarea></label>
      <button class="btn-primary" type="submit">Request review via AI×CYBER</button>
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

export function renderHome(origin: string, listings: Listing[]): string {
  const published = listings.filter((l) => l.status === 'published');
  const top = [...published].sort(
    (a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1),
  );

  const body = `
    ${directoryTabs('directory')}
    ${masthead({
      kicker: 'Trust Index · AI×CYBER',
      title: 'Security and Trust scores for AI tools',
      lede: 'A public directory of AI tools, agents and MCP servers. Every listing gets a transparent <strong>Security Score</strong> and <strong>Trust Score</strong> — with evidence.',
      actions: `
        <a class="btn-primary" href="/submit">Submit a listing</a>
        <a class="btn-ghost" href="/methodology">Read the methodology</a>
        <a class="btn-ghost" href="${COMPANY_URL}">AI×CYBER</a>
      `,
    })}
    <section class="section">
      <h2>Directory</h2>
      <p class="lead">${published.length} published listings · ranked by Security Score</p>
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
    title: 'Aiskimo — Trust Index for AI tools · AI×CYBER',
    description:
      'Aiskimo is an AI×CYBER product: a public directory of AI tools, agents and MCP servers with explainable Security and Trust scores.',
    path: '/',
    origin,
    body,
    active: 'home',
    rightRail: homeRightRail(published),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Aiskimo',
      url: origin,
      description: 'Trust Index for AI tools, agents and MCP servers',
      publisher: { '@type': 'Organization', name: 'AI×CYBER', url: COMPANY_URL },
    },
  });
}

export function renderListing(origin: string, listing: Listing, pool: Listing[]): string {
  const report = listing.trust;
  const alts = findAlternatives(listing, pool);
  const checked = report?.checkedAt
    ? new Date(report.checkedAt).toISOString()
    : 'Not checked yet';

  const securityChecks = (report?.checks ?? []).filter((c) => c.pillar === 'security');
  const trustChecks = (report?.checks ?? []).filter((c) => c.pillar === 'trust');

  const body = `
    <p class="muted" style="margin:0;font-size:13px"><a href="/">Directory</a> / ${escapeHtml(listing.kind)}</p>
    ${masthead({
      kicker: `${listing.kind} · Aiskimo`,
      title: listing.name,
      lede: escapeHtml(listing.description),
      actions: `
        <a class="btn-primary" href="${escapeHtml(listing.url)}" rel="noopener nofollow">Visit site</a>
        ${listing.githubUrl ? `<a class="btn-ghost" href="${escapeHtml(listing.githubUrl)}" rel="noopener">GitHub</a>` : ''}
        <a class="btn-ghost" href="/alternatives/${encodeURIComponent(listing.slug)}">Alternatives</a>
        <a class="btn-ghost" href="/badge/${encodeURIComponent(listing.slug)}.svg">Embed badge</a>
      `,
    })}
    <div class="pills">
      ${listing.categories.map((c) => `<a class="pill" href="/category/${encodeURIComponent(c)}">${escapeHtml(c)}</a>`).join('')}
      ${listing.builtWith.map((b) => `<a class="pill" href="/built-with/${encodeURIComponent(b)}">built with ${escapeHtml(b)}</a>`).join('')}
    </div>

    <div class="scores">
      ${scoreCard('Security Score', report?.security)}
      ${scoreCard('Trust Score', report?.trust)}
    </div>
    <p class="faint" style="font-family:'JetBrains Mono',monospace;font-size:12px;margin:0">Checked ${escapeHtml(checked)} · methodology v${escapeHtml(report?.version ?? '—')} · <a href="/methodology">How scoring works</a></p>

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

    ${deeperReviewCta(listing)}
  `;

  return layout({
    title: `${listing.name} — Security & Trust scores · Aiskimo`,
    description: `${listing.name}: Security ${report?.security.score ?? 'n/a'}/100, Trust ${report?.trust.score ?? 'n/a'}/100. Evidence-backed checks by Aiskimo, an AI×CYBER product.`,
    path: `/l/${listing.slug}`,
    origin,
    body,
    active: 'listing',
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

export function renderCategory(origin: string, category: string, listings: Listing[]): string {
  const sorted = [...listings].sort(
    (a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1),
  );
  const active: NavActive = category === 'mcp' ? 'mcp' : 'home';
  const body = `
    ${directoryTabs(category === 'mcp' ? 'mcp' : 'directory')}
    ${masthead({
      kicker: 'Category · Aiskimo',
      title: category,
      lede: `${sorted.length} listings in this category, ordered by Security Score.`,
    })}
    <div class="list">${sorted.map((l) => listingRow(l, origin)).join('') || '<p class="muted">Nothing in this category yet.</p>'}</div>
  `;
  return layout({
    title: `${category} — AI Trust Index · Aiskimo`,
    description: `Aiskimo directory category ${category}: AI tools with Security and Trust scores.`,
    path: `/category/${category}`,
    origin,
    body,
    active,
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

export function renderMethodology(origin: string): string {
  const security = METHODOLOGY.checks.filter((c) => c.pillar === 'security');
  const trust = METHODOLOGY.checks.filter((c) => c.pillar === 'trust');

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

    <section class="section">
      <h2>How points become scores</h2>
      <ul class="limitations">
        ${METHODOLOGY.scoringRules.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>

    <section class="section">
      <h2>Security Score</h2>
      <p class="lead">${escapeHtml(METHODOLOGY.securityIntro)}</p>
      <div style="margin-top:14px">${security.map(docCheck).join('')}</div>
    </section>

    <section class="section">
      <h2>Trust Score</h2>
      <p class="lead">${escapeHtml(METHODOLOGY.trustIntro)}</p>
      <div style="margin-top:14px">${trust.map(docCheck).join('')}</div>
    </section>

    <section class="section">
      <h2>Out of scope</h2>
      <ul class="limitations">
        ${METHODOLOGY.notCovered.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>

    <section class="section">
      <h2>Deeper reviews</h2>
      <p class="lead" style="font-style:normal">${escapeHtml(METHODOLOGY.deeperReview)}</p>
    </section>
    ${deeperReviewCta()}
  `;

  return layout({
    title: 'Methodology — Security & Trust scores · Aiskimo',
    description:
      'How Aiskimo calculates Security Score and Trust Score. Weights, evidence, and what is not checked. An AI×CYBER product.',
    path: '/methodology',
    origin,
    body,
    active: 'methodology',
  });
}

export function renderPrivacy(origin: string): string {
  const body = `
    ${masthead({
      kicker: 'Privacy · AI×CYBER',
      title: 'Privacy',
      lede: 'Aiskimo is an AI×CYBER product. We collect only what we need to run the Trust Index and respond to you.',
    })}
    <section class="section">
      <h2>What we collect</h2>
      <ul class="limitations">
        <li>Public listing details you submit (name, URL, description, optional GitHub/MCP links).</li>
        <li>Automated check evidence fetched from public pages and public APIs (stored with each scan).</li>
        <li>Deeper-review request details (name, email, optional company/message) when you ask for a human review.</li>
        <li>Basic anti-spam signals (hashed, not sold).</li>
      </ul>
    </section>
    <section class="section">
      <h2>Contact</h2>
      <p class="muted" style="font-style:normal">Privacy questions, data requests, and review follow-ups: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. We follow up from that address. No automated marketing emails are sent by this app.</p>
    </section>
  `;
  return layout({
    title: 'Privacy · Aiskimo',
    description: 'Privacy information for Aiskimo, an AI×CYBER product. Contact hello@aixcyber.com.',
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
      lede: 'Add an AI tool, agent or MCP server. We run automated Security and Trust checks on submit. Agents can also submit via JSON API or MCP.',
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
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="64" viewBox="0 0 320 64" role="img">
  <title>Security checked by Aiskimo · AI×CYBER</title>
  <rect width="320" height="64" rx="12" fill="#0E1B3D"/>
  <text x="16" y="26" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="13" font-weight="600">${escapeHtml(name)}</text>
  <text x="16" y="46" fill="#E9F0FE" font-family="JetBrains Mono, monospace" font-size="11">SEC ${sec ?? '—'} · TRU ${tru ?? '—'}</text>
  <text x="198" y="28" fill="#A3ADB8" font-family="Instrument Sans, Arial, sans-serif" font-size="10">Security checked by</text>
  <text x="198" y="44" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="12" font-weight="600">Aiskimo · AI×CYBER</text>
</svg>`;
}

export function listingsMarkdown(origin: string, listings: Listing[]): string {
  const lines = [
    '# Aiskimo Trust Index',
    '',
    'Aiskimo, an AI×CYBER product. Security Score and Trust Score with evidence.',
    '',
    '| Name | Kind | Security | Trust | URL |',
    '|---|---|---:|---:|---|',
  ];
  for (const l of listings.filter((x) => x.status === 'published')) {
    lines.push(
      `| [${l.name}](${origin}/l/${l.slug}) | ${l.kind} | ${l.trust?.security.score ?? ''} | ${l.trust?.trust.score ?? ''} | ${origin}/l/${l.slug} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

/** Exported for tests that want to assert SSR contains score labels. */
export function reportHasDualScores(report: DualTrustReport | undefined): boolean {
  return !!report && 'security' in report && 'trust' in report;
}
