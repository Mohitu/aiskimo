import { findAlternatives, listingsBuiltWith } from '@/domain/listings/alternatives';
import { LISTING_CATEGORIES, type Listing } from '@/domain/listings/types';
import { METHODOLOGY } from '@/domain/trust/methodology';
import type { CheckResult, DualTrustReport, PillarScore } from '@/domain/trust/types';
import { COMPANY_URL, escapeHtml, layout } from '@/ssr/layout';

function scoreCard(title: string, pillar: PillarScore | undefined): string {
  const band = pillar?.band ?? 'unscored';
  const num = pillar?.score == null ? '—' : String(pillar.score);
  return `<div class="score ${band}">
    <div class="label">${escapeHtml(title)}</div>
    <div class="num">${escapeHtml(num)}<span style="font-size:1rem;color:var(--muted)">/100</span></div>
    <div class="band">${escapeHtml(band)}</div>
    <p class="muted" style="margin:.6rem 0 0;font-size:.9rem">${escapeHtml(pillar?.summary ?? 'Not scored yet.')}</p>
    <p class="muted" style="margin:.35rem 0 0;font-size:.8rem;font-family:var(--mono)">${pillar ? `${pillar.points}/${pillar.maxPoints} points` : ''}</p>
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

function listingRow(l: Listing, origin: string): string {
  const sec = l.trust?.security.score;
  const tru = l.trust?.trust.score;
  return `<a class="row" href="${origin}/l/${encodeURIComponent(l.slug)}" style="color:inherit;text-decoration:none">
    <div>
      <h3>${escapeHtml(l.name)}</h3>
      <p>${escapeHtml(l.description.slice(0, 160))}${l.description.length > 160 ? '…' : ''}</p>
      <div class="pills">
        <span class="pill">${escapeHtml(l.kind)}</span>
        ${l.categories.map((c) => `<span class="pill">${escapeHtml(c)}</span>`).join('')}
      </div>
    </div>
    <div class="mini-scores" aria-label="Scores">
      <span>SEC ${sec ?? '—'}</span>
      <span>TRU ${tru ?? '—'}</span>
    </div>
  </a>`;
}

function deeperReviewCta(listing?: Listing): string {
  const slug = listing?.slug ? `<input type="hidden" name="listingSlug" value="${escapeHtml(listing.slug)}" />` : '';
  return `<section class="section" id="deeper-review">
    <h2>Request a deeper security review</h2>
    <p class="muted">Automated scores are a starting point. AI×CYBER can run a deeper review for buyers or vendors. Submit a lead — we store it in Hexdiv Postgres for manual follow-up. <strong>No email is sent by this app.</strong></p>
    <form class="form" method="post" action="/api/trust/review-leads">
      ${slug}
      <input type="hidden" name="source" value="${listing ? 'listing' : 'vendor'}" />
      <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
      <label>Name<input name="name" required minlength="2" /></label>
      <label>Email<input name="email" type="email" required /></label>
      <label>Company<input name="company" /></label>
      <label>What do you need?<textarea name="message" rows="4" placeholder="Scope, timeline, buyer vs vendor…"></textarea></label>
      <button class="btn btn-primary" type="submit">Request review via AI×CYBER</button>
      <p class="muted" style="margin:0;font-size:.8rem">Operated by <a href="${COMPANY_URL}">AI×CYBER</a>. We’ll follow up manually.</p>
    </form>
  </section>`;
}

export function renderHome(origin: string, listings: Listing[]): string {
  const top = [...listings]
    .filter((l) => l.status === 'published')
    .sort((a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1))
    .slice(0, 24);

  const body = `
    <section class="hero">
      <p class="muted" style="font-family:var(--mono);font-size:.78rem;letter-spacing:.06em;text-transform:uppercase;margin:0 0 .75rem">AIskimo · AI×CYBER</p>
      <h1>AIskimo</h1>
      <p class="lede">The Trust Index for AI tools, agents and MCP servers. Every listing gets a transparent <strong>Security Score</strong> and <strong>Trust Score</strong> — with evidence, not vibes.</p>
      <div class="cta-row">
        <a class="btn btn-primary" href="/submit">Submit a listing</a>
        <a class="btn btn-ghost" href="/methodology">Read the methodology</a>
        <a class="btn btn-ghost" href="${COMPANY_URL}">AI×CYBER</a>
      </div>
    </section>
    <section class="section">
      <h2>Directory</h2>
      <p class="muted">${listings.length} published listings · ranked here by Security Score</p>
      <div class="list" style="margin-top:1rem">
        ${top.map((l) => listingRow(l, origin)).join('') || '<p class="muted">No listings yet. Seed the emulator or submit one.</p>'}
      </div>
    </section>
    <section class="section">
      <h2>Categories</h2>
      <div class="pills">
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

export function renderListing(origin: string, listing: Listing, pool: Listing[]): string {
  const report = listing.trust;
  const alts = findAlternatives(listing, pool);
  const checked = report?.checkedAt
    ? new Date(report.checkedAt).toISOString()
    : 'Not checked yet';

  const securityChecks = (report?.checks ?? []).filter((c) => c.pillar === 'security');
  const trustChecks = (report?.checks ?? []).filter((c) => c.pillar === 'trust');

  const body = `
    <section class="hero" style="padding-bottom:1rem">
      <p class="muted" style="margin:0 0 .5rem"><a href="/">Trust Index</a> / ${escapeHtml(listing.kind)}</p>
      <h1 style="max-width:20ch">${escapeHtml(listing.name)}</h1>
      <p class="lede">${escapeHtml(listing.description)}</p>
      <div class="cta-row">
        <a class="btn btn-primary" href="${escapeHtml(listing.url)}" rel="noopener nofollow">Visit site</a>
        ${listing.githubUrl ? `<a class="btn btn-ghost" href="${escapeHtml(listing.githubUrl)}" rel="noopener">GitHub</a>` : ''}
        <a class="btn btn-ghost" href="/alternatives/${encodeURIComponent(listing.slug)}">Alternatives</a>
        <a class="btn btn-ghost" href="/badge/${encodeURIComponent(listing.slug)}.svg">Embed badge</a>
      </div>
      <div class="pills" style="margin-top:1rem">
        ${listing.categories.map((c) => `<a class="pill" href="/category/${encodeURIComponent(c)}">${escapeHtml(c)}</a>`).join('')}
        ${listing.builtWith.map((b) => `<a class="pill" href="/built-with/${encodeURIComponent(b)}">built with ${escapeHtml(b)}</a>`).join('')}
      </div>
    </section>

    <div class="scores">
      ${scoreCard('Security Score', report?.security)}
      ${scoreCard('Trust Score', report?.trust)}
    </div>
    <p class="muted" style="font-family:var(--mono);font-size:.8rem">Checked ${escapeHtml(checked)} · methodology v${escapeHtml(report?.version ?? '—')} · <a href="/methodology">How scoring works</a></p>

    <section class="section">
      <h2>Security breakdown</h2>
      <p class="muted">Technical signals only. Each point traces to evidence below.</p>
      ${securityChecks.map(checkBlock).join('') || '<p class="muted">No security checks stored yet.</p>'}
    </section>

    <section class="section">
      <h2>Trust breakdown</h2>
      <p class="muted">Privacy and transparency signals.</p>
      ${trustChecks.map(checkBlock).join('') || '<p class="muted">No trust checks stored yet.</p>'}
    </section>

    <section class="section">
      <h2>What we did not check</h2>
      <ul class="limitations">
        ${(report?.limitations ?? []).map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
      </ul>
    </section>

    <section class="section">
      <h2>Alternatives by score</h2>
      <p class="muted">Same category/kind, ranked by Security then Trust — not votes.</p>
      <div class="list" style="margin-top:1rem">
        ${alts.map((l) => listingRow(l, origin)).join('') || '<p class="muted">No alternatives yet.</p>'}
      </div>
    </section>

    ${deeperReviewCta(listing)}
  `;

  return layout({
    title: `${listing.name} — Security & Trust scores · AIskimo`,
    description: `${listing.name}: Security ${report?.security.score ?? 'n/a'}/100, Trust ${report?.trust.score ?? 'n/a'}/100. Evidence-backed checks by AIskimo, an AI×CYBER product.`,
    path: `/l/${listing.slug}`,
    origin,
    body,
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
    <section class="hero">
      <h1>Alternatives to ${escapeHtml(listing.name)}</h1>
      <p class="lede">Ranked by AIskimo Security Score then Trust Score using the same automated checks — not anonymous votes.</p>
      <a class="btn btn-ghost" href="/l/${encodeURIComponent(listing.slug)}">Back to ${escapeHtml(listing.name)}</a>
    </section>
    <div class="list">${alts.map((l) => listingRow(l, origin)).join('') || '<p class="muted">No alternatives yet.</p>'}</div>
  `;
  return layout({
    title: `Alternatives to ${listing.name} · AIskimo`,
    description: `AI tools and MCP servers comparable to ${listing.name}, ranked by explainable Security and Trust scores.`,
    path: `/alternatives/${listing.slug}`,
    origin,
    body,
  });
}

export function renderCategory(origin: string, category: string, listings: Listing[]): string {
  const sorted = [...listings].sort(
    (a, b) => (b.trust?.security.score ?? -1) - (a.trust?.security.score ?? -1),
  );
  const body = `
    <section class="hero">
      <h1>${escapeHtml(category)}</h1>
      <p class="lede">${sorted.length} listings in this category, ordered by Security Score.</p>
    </section>
    <div class="list">${sorted.map((l) => listingRow(l, origin)).join('') || '<p class="muted">Nothing in this category yet.</p>'}</div>
  `;
  return layout({
    title: `${category} — AI Trust Index · AIskimo`,
    description: `AIskimo directory category ${category}: AI tools with Security and Trust scores.`,
    path: `/category/${category}`,
    origin,
    body,
  });
}

export function renderBuiltWith(origin: string, tool: string, pool: Listing[]): string {
  const listings = listingsBuiltWith(tool, pool);
  const body = `
    <section class="hero">
      <h1>Built with ${escapeHtml(tool)}</h1>
      <p class="lede">Listings that declare ${escapeHtml(tool)} in their stack, with AIskimo scores.</p>
    </section>
    <div class="list">${listings.map((l) => listingRow(l, origin)).join('') || '<p class="muted">No listings yet.</p>'}</div>
  `;
  return layout({
    title: `Built with ${tool} · AIskimo`,
    description: `AI tools and agents built with ${tool}, scored by AIskimo.`,
    path: `/built-with/${tool}`,
    origin,
    body,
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
    <section class="hero">
      <p class="muted" style="font-family:var(--mono);font-size:.78rem;letter-spacing:.06em;text-transform:uppercase">Methodology v${escapeHtml(METHODOLOGY.version)}</p>
      <h1>${escapeHtml(METHODOLOGY.title)}</h1>
      <p class="lede">${escapeHtml(METHODOLOGY.intro)}</p>
      <p class="muted">${escapeHtml(METHODOLOGY.productLine)} · <a href="${COMPANY_URL}">${COMPANY_URL}</a></p>
    </section>

    <section class="section">
      <h2>How points become scores</h2>
      <ul class="limitations">
        ${METHODOLOGY.scoringRules.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>

    <section class="section">
      <h2>Security Score</h2>
      <p class="muted">${escapeHtml(METHODOLOGY.securityIntro)}</p>
      ${security.map(docCheck).join('')}
    </section>

    <section class="section">
      <h2>Trust Score</h2>
      <p class="muted">${escapeHtml(METHODOLOGY.trustIntro)}</p>
      ${trust.map(docCheck).join('')}
    </section>

    <section class="section">
      <h2>Out of scope</h2>
      <ul class="limitations">
        ${METHODOLOGY.notCovered.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>

    <section class="section">
      <h2>Deeper reviews</h2>
      <p class="muted">${escapeHtml(METHODOLOGY.deeperReview)}</p>
    </section>
    ${deeperReviewCta()}
  `;

  return layout({
    title: 'Methodology — Security & Trust scores · AIskimo',
    description:
      'How AIskimo calculates Security Score and Trust Score. Weights, evidence, and what is not checked. An AI×CYBER product.',
    path: '/methodology',
    origin,
    body,
  });
}

export function renderSubmit(origin: string): string {
  const body = `
    <section class="hero">
      <h1>Submit a listing</h1>
      <p class="lede">Add an AI tool, agent or MCP server. We run automated Security and Trust checks on submit. Agents can also submit via JSON API or MCP.</p>
    </section>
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
      <button class="btn btn-primary" type="submit">Submit &amp; run checks</button>
    </form>
    <p class="muted" style="margin-top:1rem">Prefer machines? <code>POST /api/trust/listings</code> or use the MCP server. See <a href="/llms.txt">llms.txt</a>.</p>
  `;
  return layout({
    title: 'Submit a listing · AIskimo',
    description: 'Submit an AI tool, agent or MCP server for Security and Trust scoring.',
    path: '/submit',
    origin,
    body,
  });
}

export function renderNotFound(origin: string, path: string): string {
  return layout({
    title: 'Not found · AIskimo',
    description: 'Page not found',
    path,
    origin,
    body: `<section class="hero"><h1>Not found</h1><p class="lede">No page at ${escapeHtml(path)}.</p><a class="btn btn-primary" href="/">Back home</a></section>`,
  });
}

export function renderBadgeSvg(listing: Listing): string {
  const sec = listing.trust?.security.score;
  const tru = listing.trust?.trust.score;
  const name = listing.name.slice(0, 28);
  // Colours match `src/theme/tokens.ts` (navy / blueSoft / surface).
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="64" viewBox="0 0 320 64" role="img">
  <title>Security checked by AIskimo · AI×CYBER</title>
  <rect width="320" height="64" rx="12" fill="#0E1B3D"/>
  <text x="16" y="26" fill="#FFFFFF" font-family="Instrument Sans, Arial, sans-serif" font-size="13" font-weight="600">${escapeHtml(name)}</text>
  <text x="16" y="46" fill="#E9F0FE" font-family="JetBrains Mono, monospace" font-size="11">SEC ${sec ?? '—'} · TRU ${tru ?? '—'}</text>
  <text x="198" y="28" fill="#A3ADB8" font-family="Instrument Sans, Arial, sans-serif" font-size="10">Security checked by</text>
  <text x="198" y="44" fill="#FFFFFF" font-family="Instrument Serif, Georgia, serif" font-size="12">AIskimo · AI×CYBER</text>
</svg>`;
}

export function listingsMarkdown(origin: string, listings: Listing[]): string {
  const lines = [
    '# AIskimo Trust Index',
    '',
    'AIskimo, an AI×CYBER product. Security Score and Trust Score with evidence.',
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
