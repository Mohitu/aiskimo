/**
 * Live AI stats visit classification + payload shape for GET /api/trust/visits.
 * Spec: design/v6 handoff START-HERE.md ("Live AI stats").
 *
 * Groups (one per request):
 * - mcp: /api/mcp
 * - api: /api/trust/* (except /api/trust/visits), llms.txt, llms-full.txt, openapi.json
 * - assistants: page requests from ChatGPT-User, Claude-User, and similar
 * - crawlers: GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, CCBot, and similar
 * - human: real-browser HTML page views that are not AI and not automated (never in total)
 *
 * Exclude AIskimo's own scanners and test browsers.
 */

export type VisitGroup = 'crawlers' | 'mcp' | 'assistants' | 'api' | 'human';

export type CheckVerdict = 'pass' | 'caution' | 'block' | 'unknown';

/** date, crawlers, mcp, assistants, api, human */
export type DayRow = [string, number, number, number, number, number];

export type BotRow = [string, string, number]; // ua name, vendor, count

export type ChecksBucket = Record<CheckVerdict, number>;

export type VisitsPayload = {
  total: number;
  days: DayRow[];
  hours: number[];
  bots: { '7': BotRow[]; '30': BotRow[] };
  checks: { '7': ChecksBucket; '30': ChecksBucket };
};

export const EMPTY_CHECKS = (): ChecksBucket => ({
  pass: 0,
  caution: 0,
  block: 0,
  unknown: 0,
});

export const SYDNEY_TZ = 'Australia/Sydney';

/** Named AI bots shown in the "Most active AI" list. */
export const KNOWN_AI_BOTS: Array<{ match: RegExp; name: string; vendor: string; kind: 'crawler' | 'assistant' }> = [
  { match: /gptbot/i, name: 'GPTBot', vendor: 'OpenAI', kind: 'crawler' },
  { match: /oai-searchbot/i, name: 'OAI-SearchBot', vendor: 'OpenAI', kind: 'crawler' },
  { match: /chatgpt-user/i, name: 'ChatGPT-User', vendor: 'OpenAI', kind: 'assistant' },
  { match: /claudebot/i, name: 'ClaudeBot', vendor: 'Anthropic', kind: 'crawler' },
  { match: /claude-user/i, name: 'Claude-User', vendor: 'Anthropic', kind: 'assistant' },
  { match: /anthropic-ai/i, name: 'anthropic-ai', vendor: 'Anthropic', kind: 'crawler' },
  { match: /perplexitybot/i, name: 'PerplexityBot', vendor: 'Perplexity', kind: 'crawler' },
  { match: /perplexity/i, name: 'Perplexity', vendor: 'Perplexity', kind: 'assistant' },
  { match: /ccbot/i, name: 'CCBot', vendor: 'Common Crawl', kind: 'crawler' },
  { match: /bytespider/i, name: 'Bytespider', vendor: 'ByteDance', kind: 'crawler' },
  { match: /cohere-ai/i, name: 'cohere-ai', vendor: 'Cohere', kind: 'crawler' },
  { match: /meta-externalagent/i, name: 'Meta-ExternalAgent', vendor: 'Meta', kind: 'crawler' },
  { match: /google-extended/i, name: 'Google-Extended', vendor: 'Google', kind: 'crawler' },
  { match: /amazonbot/i, name: 'Amazonbot', vendor: 'Amazon', kind: 'crawler' },
  { match: /diffbot/i, name: 'Diffbot', vendor: 'Diffbot', kind: 'crawler' },
  { match: /youbot/i, name: 'YouBot', vendor: 'You.com', kind: 'crawler' },
];

/** AIskimo's own scanners / health probes only — not generic clients like curl. */
const OWN_SCANNER =
  /aiskimo[-_ ]?(scan|bot|checker|monitor|fetch|probe)|trust[-_]?index[-_]?scanner|cloudflare-healthchecks/i;

const TEST_BROWSER =
  /aiskimo[-_]?test|smoke[-_]?test|playwright|puppeteer|headlesschrome|cypress|selenium|phantomjs|lighthouse|pagespeed|gtmetrix|webpagetest|pingdom|uptimerobot|statuscake/i;

export function isExcludedVisitor(ua: string): boolean {
  if (!ua || !ua.trim()) return true;
  return OWN_SCANNER.test(ua) || TEST_BROWSER.test(ua);
}

export function matchKnownBot(ua: string): (typeof KNOWN_AI_BOTS)[number] | null {
  for (const bot of KNOWN_AI_BOTS) {
    if (bot.match.test(ua)) return bot;
  }
  return null;
}

/** Sydney calendar date YYYY-MM-DD and hour 0-23 for an instant. */
export function sydneyParts(now: Date = new Date()): { day: string; hour: number } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: SYDNEY_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0; // some engines emit 24 for midnight
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour };
}

export function sydneyDayString(d: Date = new Date()): string {
  return sydneyParts(d).day;
}

/** Previous N Sydney calendar days (oldest first), excluding today when exclusive. */
export function sydneyDayRange(days: number, endExclusive: Date = new Date()): string[] {
  const out: string[] = [];
  // Walk back ~days+2 UTC days to cover TZ skew, then filter.
  const end = sydneyDayString(endExclusive);
  const cursor = new Date(endExclusive.getTime());
  for (let i = 0; i < days + 3 && out.length < days; i++) {
    const d = sydneyDayString(cursor);
    if (d < end && !out.includes(d)) out.push(d);
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return out.sort();
}

/** True for document/page routes (not API/assets) that can count as human visits. */
export function isHumanPagePath(path: string): boolean {
  const p = path.split('?')[0] || '/';
  if (p.startsWith('/api/') || p.startsWith('/mcp')) return false;
  if (
    p === '/llms.txt' ||
    p === '/llms-full.txt' ||
    p === '/openapi.json' ||
    p === '/server.json' ||
    p === '/favicon.ico' ||
    p === '/robots.txt' ||
    p === '/sitemap.xml'
  ) {
    return false;
  }
  if (/\.(js|css|map|png|jpe?g|gif|webp|svg|woff2?|ttf|ico|json|txt|xml)$/i.test(p)) return false;
  return true;
}

const AUTOMATED_UA =
  /bot|crawl|spider|slurp|facebookexternalhit|embedly|quora link preview|outbrain|pinterest|vkshare|whatsapp|telegram|discordbot|preview|monitor|uptime|wget|curl|python-requests|go-http|java\/|okhttp|httpclient|libwww|scrapy|feedfetcher|reader/i;

/**
 * Classify a request into one Live AI stats group, or null if it should not count.
 * Human visits are page views from real browsers that are not AI and not automated.
 */
export function classifyVisit(path: string, ua: string): { group: VisitGroup; bot: string | null; vendor: string | null } | null {
  if (isExcludedVisitor(ua)) return null;
  const p = path.split('?')[0] || '/';

  if (p === '/api/trust/visits') return null;

  if (p === '/api/mcp' || p.startsWith('/api/mcp/') || p === '/mcp' || p.startsWith('/mcp/')) {
    const bot = matchKnownBot(ua);
    return { group: 'mcp', bot: bot?.name ?? null, vendor: bot?.vendor ?? null };
  }

  if (
    p.startsWith('/api/trust/') ||
    p === '/llms.txt' ||
    p === '/llms-full.txt' ||
    p === '/openapi.json' ||
    p === '/server.json'
  ) {
    const bot = matchKnownBot(ua);
    return { group: 'api', bot: bot?.name ?? null, vendor: bot?.vendor ?? null };
  }

  const bot = matchKnownBot(ua);
  if (bot) {
    if (bot.kind === 'assistant') {
      return { group: 'assistants', bot: bot.name, vendor: bot.vendor };
    }
    return { group: 'crawlers', bot: bot.name, vendor: bot.vendor };
  }

  // Human: real-browser HTML pages only. Never AI, never automated.
  if (isHumanPagePath(p) && ua && !AUTOMATED_UA.test(ua) && /mozilla\/\d/i.test(ua)) {
    return { group: 'human', bot: null, vendor: null };
  }
  return null;
}

export function emptyPayload(): VisitsPayload {
  return {
    total: 0,
    days: [],
    hours: [0],
    bots: { '7': [], '30': [] },
    checks: { '7': EMPTY_CHECKS(), '30': EMPTY_CHECKS() },
  };
}

/** True when the client should leave sample mode (matches handoff script.js `ok`). */
export function isValidVisitsPayload(j: unknown): j is VisitsPayload {
  if (!j || typeof j !== 'object') return false;
  const o = j as VisitsPayload;
  return (
    Number.isFinite(o.total) &&
    Array.isArray(o.days) &&
    o.days.length > 0 &&
    o.days.every(
      (x) =>
        Array.isArray(x) &&
        x.length >= 5 &&
        x.length <= 6 &&
        typeof x[0] === 'string',
    ) &&
    Array.isArray(o.hours) &&
    o.hours.length > 0 &&
    !!o.bots &&
    !!o.checks &&
    !!o.checks[7] &&
    !!o.checks[30]
  );
}
