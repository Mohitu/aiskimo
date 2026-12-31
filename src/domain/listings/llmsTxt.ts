import type { Listing } from './types';

export function renderLlmsTxt(origin: string, listings: Listing[]): string {
  const base = origin.replace(/\/$/, '');
  const published = listings.filter((l) => l.status === 'published');
  const lines = [
    '# AIskimo',
    '',
    '> AIskimo is an AI×CYBER product — a public Trust Index of AI tools, agents and MCP servers. Every listing gets an automated Security Score and Trust Score with evidence. No black-box rankings.',
    '',
    'AI + the cool-headed north. Security and trust methodology are open at /methodology.',
    'Company: AI×CYBER — https://aixcyber.com',
    'Contact: hello@aixcyber.com',
    '',
    '## For agents',
    '',
    `- JSON directory: ${base}/api/trust/listings.json`,
    `- Markdown directory: ${base}/api/trust/listings.md`,
    `- Full catalogue: ${base}/llms-full.txt`,
    `- Check before install: ${base}/api/trust/check-before-install?url=`,
    `- Submit a listing: POST ${base}/api/trust/listings (pending moderation)`,
    `- Request a deeper AI×CYBER review: POST ${base}/api/trust/review-leads (follow-up from hello@aixcyber.com; no automated emails)`,
    `- Connect an agent (MCP setup): ${base}/mcp`,
    `- Remote MCP (Streamable HTTP): ${base}/api/mcp`,
    `- MCP registry metadata: ${base}/server.json (com.aiskimo/trust-index)`,
    `- Methodology: ${base}/methodology`,
    `- Privacy: ${base}/privacy`,
    `- Sitemap index: ${base}/sitemap.xml`,
    '',
    '## Point your AI here',
    '',
    `- ${base}/mcp`,
    `- ${base}/agent-security`,
    `- ${base}/security-skills`,
    `- ${base}/checked`,
    `- ${base}/threat-gauge`,
    `- ${base}/check`,
    '',
    '## Legacy agent record (read-only archive)',
    '',
    `- Archive: ${base}/archive`,
    `- Feed UI: ${base}/agents`,
    `- Archive API: ${base}/api/v1/archive/agents`,
    '',
    '## Sample listings',
    '',
  ];

  for (const l of published.slice(0, 50)) {
    const sec = l.trust?.security.score;
    const tru = l.trust?.trust.score;
    const label = l.trust?.labelText ?? 'Not checked';
    const cov = l.trust?.coverage;
    lines.push(
      `- [${l.name}](${base}/l/${l.slug}) — ${l.kind}; ${label}; security ${sec ?? 'n/a'}/100; trust ${tru ?? 'n/a'}/100; coverage ${cov ?? 'n/a'}%`,
    );
  }

  lines.push('');
  return lines.join('\n');
}

export function renderLlmsFullTxt(origin: string, listings: Listing[]): string {
  const base = origin.replace(/\/$/, '');
  const published = listings.filter((l) => l.status === 'published');
  const lines = [
    '# AIskimo Trust Index — full catalogue',
    '',
    renderLlmsTxt(origin, listings),
    '## All published listings',
    '',
  ];
  for (const l of published) {
    lines.push(`### ${l.name}`);
    lines.push(`- URL: ${l.url}`);
    lines.push(`- Page: ${base}/l/${l.slug}`);
    lines.push(`- Safety: ${base}/tools/${l.slug}/safety`);
    lines.push(`- Kind: ${l.kind}`);
    lines.push(`- Label: ${l.trust?.labelText ?? 'Not checked'}`);
    lines.push(`- Security: ${l.trust?.security.score ?? 'n/a'} (coverage ${l.trust?.security.coverage ?? 'n/a'}%)`);
    lines.push(`- Trust: ${l.trust?.trust.score ?? 'n/a'} (coverage ${l.trust?.trust.coverage ?? 'n/a'}%)`);
    lines.push(`- Markdown: ${base}/l/${l.slug}.md`);
    lines.push(`- JSON: ${base}/l/${l.slug}.json`);
    lines.push('');
  }
  return lines.join('\n');
}
