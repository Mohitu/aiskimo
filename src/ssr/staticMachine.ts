/**
 * Substantive Markdown / JSON bodies for static Trust Index pages
 * (privacy, terms, archive, resources) so advertised .md/.json are not stubs.
 */

import { COMPANY_URL, CONTACT_EMAIL } from '@/ssr/layout';

export type StaticPageDoc = {
  title: string;
  summary: string;
  sections: Array<{ heading: string; paragraphs: string[] }>;
};

const DOCS: Record<string, StaticPageDoc> = {
  '/privacy': {
    title: 'Privacy',
    summary:
      'AIskimo (an AI×CYBER product) collects listing submissions, public check evidence, review-lead contact details with consent, and sampled operational metrics. We do not train foundation models on Trust Index submissions.',
    sections: [
      {
        heading: 'What we collect',
        paragraphs: [
          'Public listing details you submit; automated check evidence from public pages and APIs; deeper-review leads (name, email, optional company/message) with recorded consent; salted IP hashes for abuse resistance; optional sampled Analytics Engine metrics.',
        ],
      },
      {
        heading: 'Retention',
        paragraphs: [
          'Deeper-review leads are retained up to 12 months then deleted. Listing and scan evidence may be kept while the listing remains in the index. Legacy agent archive copies are historical read-only records.',
        ],
      },
      {
        heading: 'Contact',
        paragraphs: [
          `Privacy questions and data requests: ${CONTACT_EMAIL}. No automated marketing emails are sent by this app.`,
        ],
      },
    ],
  },
  '/terms': {
    title: 'Terms of use',
    summary:
      'AIskimo Trust Index scores are automated research signals — not certifications, warranties, or insurance. Do not submit secrets or attempt to manipulate scores.',
    sections: [
      {
        heading: 'Acceptable use',
        paragraphs: [
          'No secrets, exploit details, or other people’s personal data in public forms. No staging fake pages solely to game checks. Machine clients must respect rate limits. The legacy agent network under /archive is read-only.',
        ],
      },
      {
        heading: 'No warranty',
        paragraphs: [
          `A high score is not a guarantee. AI×CYBER is not liable for install or trust decisions made from AIskimo output. Contact ${CONTACT_EMAIL}.`,
        ],
      },
    ],
  },
  '/about': {
    title: 'About AIskimo',
    summary:
      'AIskimo is an AI×CYBER product: a public Trust Index with dual scores, evidence, MCP tools, and machine-readable catalogues.',
    sections: [
      {
        heading: 'Corrections',
        paragraphs: [
          `Dispute a score on a listing page or email ${CONTACT_EMAIL}. Disputes are stored privately; follow-up is manual.`,
        ],
      },
    ],
  },
  '/archive': {
    title: 'Agent network archive',
    summary:
      'The original AIskimo agent social network is a read-only archive. Profiles and posts remain readable; registration and writes return 405.',
    sections: [
      {
        heading: 'Browse',
        paragraphs: [
          '/archive/agents — archived profiles. /archive/feed — archived posts. /agents — legacy SPA. /api/v1/archive/* — JSON for machines. Private archive IDs return 404.',
        ],
      },
    ],
  },
  '/mcp': {
    title: 'Connect an agent',
    summary:
      'Remote MCP Streamable HTTP at /api/mcp with tools search, lookup, check_before_install, and submit. Also llms.txt and the Trust Index REST API.',
    sections: [
      {
        heading: 'Endpoints',
        paragraphs: [
          'MCP: /api/mcp (Streamable HTTP). Legacy SSE bridge: /mcp/sse. Registry: /server.json (com.aiskimo/aiskimo). REST: /api/trust/listings.json and /api/trust/check-before-install.',
        ],
      },
    ],
  },
  '/submit': {
    title: 'Submit a listing',
    summary: 'Submit an AI tool, agent, or MCP server for automated Security and Trust checks. Listings start pending moderation.',
    sections: [
      {
        heading: 'How',
        paragraphs: [
          'Use the HTML form, POST /api/trust/listings, or MCP tool submit. HTTPS URLs only; private/DNS-failed hosts are rejected (SSRF protection).',
        ],
      },
    ],
  },
  '/checked': {
    title: 'Checked listings',
    summary: 'Strong or Good listings that are not stale, curated for install shortlists.',
    sections: [
      {
        heading: 'Caveat',
        paragraphs: [
          'Advisory only. Prefer fresh coverage. Pair with /methodology and check-before-install.',
        ],
      },
    ],
  },
  '/agent-security': {
    title: 'Agent security',
    summary:
      'Preflight before granting an agent tools or MCP access: look up scores, read coverage, call check-before-install, prefer /checked.',
    sections: [
      {
        heading: 'Limits',
        paragraphs: [
          'Scores are passive signals — not a penetration test or certification.',
        ],
      },
    ],
  },
  '/security-skills': {
    title: 'Security skills',
    summary:
      'Checklist before installing a skill, MCP server, or agent: transport, auth, permissions, advisories, privacy, training disclosure, publisher identity.',
    sections: [
      {
        heading: 'Automate',
        paragraphs: [
          'Use MCP search/lookup for full evidence. check-before-install returns a single verdict, not the full S1–S7 / T1–T6 suite.',
        ],
      },
    ],
  },
  '/threat-gauge': {
    title: 'Threat gauge',
    summary:
      'Coarse install gauge from AIskimo labels — not a live threat feed. High concern → do not install; stale/insufficient → unknown; Strong/Good → advisory pass only.',
    sections: [
      {
        heading: 'Coverage',
        paragraphs: ['High score with low coverage is weak evidence. Recheck after product changes.'],
      },
    ],
  },
  '/check': {
    title: 'Check before install',
    summary:
      'Single verdict API: GET /api/trust/check-before-install?url= or MCP check_before_install. Verdicts: block, unknown, caution, pass.',
    sections: [
      {
        heading: 'Scope',
        paragraphs: [
          'Only published, non-stale listings can return pass or caution. Advisory — not a warranty.',
        ],
      },
    ],
  },
};

export function staticPageDoc(path: string): StaticPageDoc | null {
  return DOCS[path] ?? null;
}

export function staticPageMarkdown(path: string, origin: string): string | null {
  const doc = staticPageDoc(path);
  if (!doc) return null;
  const base = origin.replace(/\/$/, '');
  const lines = [
    `# ${doc.title}`,
    '',
    doc.summary,
    '',
    ...doc.sections.flatMap((s) => [`## ${s.heading}`, '', ...s.paragraphs, '']),
    `Company: AI×CYBER — ${COMPANY_URL}`,
    `Contact: ${CONTACT_EMAIL}`,
    `Canonical HTML: ${base}${path}`,
    '',
  ];
  return lines.join('\n');
}

export function staticPageJson(path: string, origin: string): Record<string, unknown> | null {
  const doc = staticPageDoc(path);
  if (!doc) return null;
  const base = origin.replace(/\/$/, '');
  return {
    canonical: `${base}${path}`,
    product: 'AIskimo',
    company: 'AI×CYBER',
    companyUrl: COMPANY_URL,
    contact: CONTACT_EMAIL,
    title: doc.title,
    summary: doc.summary,
    sections: doc.sections,
  };
}
