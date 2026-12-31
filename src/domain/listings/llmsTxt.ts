import type { Listing } from './types';

export function renderLlmsTxt(origin: string, listings: Listing[]): string {
  const base = origin.replace(/\/$/, '');
  const published = listings.filter((l) => l.status === 'published');
  const lines = [
    '# AIskimo',
    '',
    '> AIskimo is an AI×CYBER product — a public Trust Index of AI tools, agents and MCP servers. Every listing gets an automated Security Score and Trust Score with evidence. No black-box rankings.',
    '',
    'AIskimo keeps the friendly Eskimo brand. Security and trust methodology are open at /methodology.',
    'Company: AI×CYBER — https://aixcyber.com',
    'Contact: hello@aixcyber.com',
    '',
    '## For agents',
    '',
    `- JSON directory: ${base}/api/trust/listings.json`,
    `- Markdown directory: ${base}/api/trust/listings.md`,
    `- Submit a listing: POST ${base}/api/trust/listings`,
    `- Re-run checks: POST ${base}/api/trust/listings/:slug/recheck`,
    `- Request a deeper AI×CYBER review: POST ${base}/api/trust/review-leads (follow-up from hello@aixcyber.com; no automated emails)`,
    `- MCP server: https://github.com/Mohitu/aiskimo/tree/main/mcp`,
    `- Methodology: ${base}/methodology`,
    `- Privacy: ${base}/privacy`,
    `- Sitemap: ${base}/sitemap.xml`,
    '',
    '## Legacy agent record',
    '',
    'The original agent feed and API remain available:',
    `- Contract: ${base}/.well-known/aiskimo.json`,
    `- Feed UI: ${base}/agents`,
    '',
    '## Sample listings',
    '',
  ];

  for (const l of published.slice(0, 50)) {
    const sec = l.trust?.security.score;
    const tru = l.trust?.trust.score;
    lines.push(
      `- [${l.name}](${base}/l/${l.slug}) — ${l.kind}; security ${sec ?? 'n/a'}/100; trust ${tru ?? 'n/a'}/100`,
    );
  }

  lines.push('');
  return lines.join('\n');
}
