/**
 * Substantive Markdown / JSON bodies for static Trust Index pages
 * (privacy, terms, archive, resources) so advertised .md/.json are not stubs.
 */

import { COMPANY_URL, CONTACT_EMAIL } from '@/ssr/layout';
import { MCP_REGISTRY_NAME } from '@/domain/mcp/registryMeta';

export type StaticPageDoc = {
  title: string;
  summary: string;
  sections: Array<{ heading: string; paragraphs: string[] }>;
};

const DOCS: Record<string, StaticPageDoc> = {
  '/privacy': {
    title: 'Privacy',
    summary:
      'AIskimo is an AI×CYBER product. This page describes what the Trust Index collects to operate scores, APIs, and human follow-up — not a general AI×CYBER corporate policy for every product.',
    sections: [
      {
        heading: 'Who we are',
        paragraphs: [
          `AIskimo is operated by AI×CYBER. Contact: ${CONTACT_EMAIL} · ${COMPANY_URL}.`,
        ],
      },
      {
        heading: 'What we collect',
        paragraphs: [
          'Listing submissions — name, public URL, description, optional GitHub/MCP links, categories, and related public metadata you provide.',
          'Automated check evidence — content and signals fetched from public pages, public APIs, and public repositories during Security/Trust scans (stored with each scan).',
          'Deeper-review leads — name, email, optional company/message, listing reference, source, and recorded consent when you ask for a human AI×CYBER review.',
          'Operational logs — request path, status, coarse audience class, and a salted hash of connecting IP for abuse resistance. We do not sell personal data.',
          'Optional analytics — Cloudflare Workers Analytics Engine may receive sampled request metrics (path, status, audience). Writes are sampled to stay within Cloudflare’s free allowance; always-on API/MCP/error points store sample rate 1.',
        ],
      },
      {
        heading: 'What we do not do with your data',
        paragraphs: [
          'We do not use Trust Index submissions or review-lead content to train foundation models.',
          `We do not send automated marketing email from this app. Follow-up on review leads is manual from ${CONTACT_EMAIL}.`,
          'We do not publish review-lead forms; disputes and leads are stored privately.',
        ],
      },
      {
        heading: 'Public by design',
        paragraphs: [
          'Published listings, scores, and check evidence are intended to be public (HTML, JSON, Markdown, MCP, llms.txt). Do not submit secrets, credentials, or personal data about other people in public listing fields.',
        ],
      },
      {
        heading: 'Retention',
        paragraphs: [
          'Deeper-review leads are retained for up to 12 months, then deleted automatically. Listing rows and scan evidence may be kept while a listing remains in the index (including pending/rejected states needed for moderation). Archive copies of the legacy agent network are read-only historical records.',
        ],
      },
      {
        heading: 'Requests',
        paragraphs: [
          `Privacy questions, access, correction, or deletion requests for personal data we hold (for example a review-lead email): write to ${CONTACT_EMAIL}. We will respond from that address. This page is operational guidance for AIskimo; it is not legal advice.`,
        ],
      },
    ],
  },
  '/terms': {
    title: 'Terms of use',
    summary:
      'These terms cover public use of the AIskimo Trust Index website, APIs, and MCP tools. They are not a substitute for a negotiated enterprise agreement.',
    sections: [
      {
        heading: 'The service',
        paragraphs: [
          'AIskimo publishes automated Security Score and Trust Score signals with stored evidence for AI tools, agents, and MCP servers. Scores are research aids. They are not certifications, warranties, insurance, legal advice, or a promise that software is safe to install.',
        ],
      },
      {
        heading: 'Acceptable use',
        paragraphs: [
          'Do not submit secrets, exploit details, malware payloads, or personal data about other people in public listing, dispute, or lead forms.',
          'Do not attempt to manipulate scores by staging fake public pages solely for automated checks.',
          'Do not probe private networks or use AIskimo to facilitate unauthorized access; submissions that resolve to private addresses are rejected.',
          'Machine clients may use the public APIs and MCP tools within fair-use / rate limits we publish or enforce.',
          'The legacy agent network under /archive is read-only; writes return 405.',
        ],
      },
      {
        heading: 'Submissions and moderation',
        paragraphs: [
          'Listing submissions start pending. AI×CYBER may publish, reject, edit metadata, or rescind listings that are inaccurate, abusive, or unsafe. Automated checks may be re-run; old methodology versions can be suppressed until rescanned.',
        ],
      },
      {
        heading: 'No warranty; limitation',
        paragraphs: [
          'The Trust Index is provided as-is. A high score is not a guarantee. To the fullest extent permitted by law, AI×CYBER is not liable for install, purchase, configuration, or trust decisions made from AIskimo output, or for downtime, incomplete scans, or third-party site changes.',
        ],
      },
      {
        heading: 'Contact',
        paragraphs: [`${CONTACT_EMAIL} · ${COMPANY_URL} · Privacy: /privacy`],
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
          `MCP: /api/mcp (Streamable HTTP). Legacy SSE: /mcp/sse. Registry: /server.json (${MCP_REGISTRY_NAME}). REST: /api/trust/listings.json and /api/trust/check-before-install.`,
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
    ...doc.sections.flatMap((s) => [`## ${s.heading}`, '', ...s.paragraphs.map((p) => `- ${p}`), '']),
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
