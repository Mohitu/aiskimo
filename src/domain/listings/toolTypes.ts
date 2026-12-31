/**
 * Tool-type palette: iOS system colours (Round 23).
 * Classification is purpose-first. MCP is only used when the listing is
 * actually an MCP server and no stronger product purpose wins.
 */

import type { Listing } from './types';

export const TOOL_TYPES = [
  'plat',
  'code',
  'agent',
  'mcp',
  'sec',
  'media',
  'data',
  'prod',
] as const;

export type ToolType = (typeof TOOL_TYPES)[number];

export const TOOL_TYPE_LABELS: Record<ToolType, string> = {
  plat: 'Models and platforms',
  code: 'Coding tools',
  agent: 'Agents',
  mcp: 'MCP servers',
  sec: 'Security tools',
  media: 'Voice and image',
  data: 'Search and data',
  prod: 'Productivity',
};

/** iOS system colours (main / saturated). */
export const TOOL_TYPE_COLORS: Record<ToolType, string> = {
  plat: '#5856D6',
  code: '#007AFF',
  agent: '#AF52DE',
  mcp: '#30B0C7',
  sec: '#FF2D55',
  media: '#FF9500',
  data: '#34C759',
  prod: '#00C7BE',
};

export const TOOL_TYPE_MID: Record<ToolType, string> = {
  plat: '#EEEDFB',
  code: '#E5F1FF',
  agent: '#F6EAFB',
  mcp: '#E5F6F9',
  sec: '#FFE6EC',
  media: '#FFF1E0',
  data: '#E8F8EC',
  prod: '#E0F9F7',
};

export const TOOL_TYPE_PALE: Record<ToolType, string> = {
  plat: '#F3F2FC',
  code: '#F0F7FF',
  agent: '#F9F3FC',
  mcp: '#F0F9FB',
  sec: '#FFF2F5',
  media: '#FFF7ED',
  data: '#F1FAF3',
  prod: '#EFFAFA',
};

export const TOOL_TYPE_INK: Record<ToolType, string> = {
  plat: '#1D1D1F',
  code: '#1D1D1F',
  agent: '#1D1D1F',
  mcp: '#1D1D1F',
  sec: '#1D1D1F',
  media: '#1D1D1F',
  data: '#1D1D1F',
  prod: '#1D1D1F',
};

export const TOOL_TYPE_ON_MAIN: Record<ToolType, string> = {
  plat: '#FFFFFF',
  code: '#FFFFFF',
  agent: '#FFFFFF',
  mcp: '#FFFFFF',
  sec: '#FFFFFF',
  media: '#1D1D1F',
  data: '#1D1D1F',
  prod: '#1D1D1F',
};

/** Purpose types — everything except mcp. */
const PURPOSE_TYPES: ToolType[] = ['sec', 'agent', 'code', 'media', 'data', 'plat', 'prod'];

const CATEGORY_WEIGHTS: Record<string, Partial<Record<ToolType, number>>> = {
  security: { sec: 55 },
  coding: { code: 50 },
  devops: { code: 36, plat: 18 },
  voice: { media: 50 },
  image: { media: 50 },
  design: { media: 42 },
  search: { data: 48 },
  data: { data: 48 },
  llm: { plat: 40 },
  saas: { plat: 12, prod: 10 },
  'open-source': { code: 6, plat: 6 },
  other: { prod: 4 },
  agent: { agent: 52 },
  productivity: { prod: 48 },
  // mcp category alone is an MCP-identity hint, not a purpose.
  mcp: {},
};

type TextRule = { type: ToolType; weight: number; re: RegExp };

/** Strong purpose cues from name + description. Order within a type does not matter. */
const PURPOSE_RULES: TextRule[] = [
  // Security / guardrails / scanners
  {
    type: 'sec',
    weight: 56,
    re: /\b(guardrail|nemo guardrails|security scanner|cybersecurity|threat detect|malware|pentest|secure.?ai|policy enforc|cve\b|authz|secrets? vault)\b/i,
  },
  // Avoid matching AIskimo boilerplate "security and trust" scores copy.
  { type: 'sec', weight: 40, re: /\bsecurity\b(?!\s+and\s+trust)/i },

  // Agents / agent frameworks / builders
  {
    type: 'agent',
    weight: 58,
    re: /\b(autonomous agent|ai agent|agent framework|agent builder|multi-?agent|agent team|swarmclaw|swarm|botpress|crewai|autogen|conversational agent|chatbot platform)\b/i,
  },
  { type: 'agent', weight: 36, re: /\bagentic\b/i },
  { type: 'agent', weight: 34, re: /\bagents?\b(?!\s*protocol)/i },

  // Coding assistants / SDKs / devtools
  {
    type: 'code',
    weight: 52,
    re: /\b(coding assistant|code editor|pair programm|copilot|devtools?|ide\b|sdk\b|linter|typescript|python sdk|developer tool)\b/i,
  },
  { type: 'code', weight: 36, re: /\b(coding|codebase|github|gitlab|pull request|refactor)\b/i },

  // Media
  {
    type: 'media',
    weight: 52,
    re: /\b(image generat|text-to-image|text to image|video generat|text-to-video|speech|tts\b|voice clone|audio model|diffusion|midjourney|stable diffusion)\b/i,
  },
  { type: 'media', weight: 36, re: /\b(image|video|audio|voice|avatar|figma|vision model)\b/i },

  // Data / RAG / vector / DB
  {
    type: 'data',
    weight: 52,
    re: /\b(vector database|vector store|rag\b|retriev(?:al|e)|embedding|pinecone|weaviate|chromadb|knowledge base|etl\b|data warehouse)\b/i,
  },
  { type: 'data', weight: 36, re: /\b(search engine|web search|dataset|analytics|sql\b|postgres|mongodb)\b/i },

  // Platforms / hosting / sandboxes / orchestration infra
  {
    type: 'plat',
    weight: 54,
    re: /\b(sandbox|code sandbox|cloud host|model hub|foundation model|kubernetes|kubestellar|orchestration platform|infrastructure|runtime for ai|llm api|bedrock|vertex ai)\b/i,
  },
  {
    type: 'plat',
    weight: 40,
    re: /\b(\be2b\b|huggingface|model hosting|gpu cloud|serverless (?:ai|gpu)|ai platform|ml platform)\b/i,
  },
  { type: 'plat', weight: 28, re: /\b(openai|anthropic|gemini|claude|chatgpt)\b/i },

  // Productivity / writing / office
  {
    type: 'prod',
    weight: 48,
    re: /\b(productivity|note.?taking|docs editor|office suite|writing assistant|grammar|notion|calendar|spreadsheet|workflow automation)\b/i,
  },
  { type: 'prod', weight: 30, re: /\b(writing|notes|todo\b|meeting notes|crm\b)\b/i },
];

/** True MCP identity — not "tools" / "integrations" alone. */
const MCP_NAME_DESC_RE = /\b(model context protocol|\bmcp\b)/i;

function emptyScores(): Record<ToolType, number> {
  return { plat: 0, code: 0, agent: 0, mcp: 0, sec: 0, media: 0, data: 0, prod: 0 };
}

function addWeights(
  scores: Record<ToolType, number>,
  weights: Partial<Record<ToolType, number>> | undefined,
): void {
  if (!weights) return;
  for (const [k, v] of Object.entries(weights)) {
    if (v == null) continue;
    scores[k as ToolType] += v;
  }
}

function haystack(listing: Listing): string {
  return `${listing.name} ${listing.description}`;
}

/** Listing is an MCP server by kind, category, or explicit MCP wording. */
export function listingHasMcpIdentity(listing: Listing): boolean {
  if (listing.kind === 'mcp_server') return true;
  if (listing.categories.includes('mcp')) return true;
  return MCP_NAME_DESC_RE.test(haystack(listing));
}

function bestType(scores: Record<ToolType, number>, candidates: readonly ToolType[]): ToolType | null {
  let best: ToolType | null = null;
  let bestScore = 0;
  for (const t of candidates) {
    const s = scores[t];
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }
  return bestScore > 0 ? best : null;
}

/**
 * Map a listing to exactly one tool type.
 * Purpose (agent/code/plat/…) wins over a bare MCP identity when signals are clear.
 * MCP is reserved for real MCP servers without a stronger product purpose.
 * Never defaults to agent or mcp — weak/empty signals → prod.
 */
export function toolTypeForListing(listing: Listing): ToolType {
  const scores = emptyScores();
  const hay = haystack(listing);

  for (const c of listing.categories) {
    addWeights(scores, CATEGORY_WEIGHTS[c]);
  }

  for (const rule of PURPOSE_RULES) {
    if (rule.re.test(hay)) scores[rule.type] += rule.weight;
  }

  // Coding assistants that also expose agentic workflows stay `code`
  // (Cursor-style: categories often include both coding and agent).
  if (listing.categories.includes('coding') && listing.categories.includes('agent')) {
    scores.code += 28;
    scores.agent = Math.max(0, scores.agent - 20);
  }

  // Content/category purpose only — kind is applied after so bare kind=agent cannot win.
  const purpose = bestType(scores, PURPOSE_TYPES);
  const purposeScore = purpose ? scores[purpose] : 0;

  // Strong purpose always wins (Botpress/agent frameworks, e2b/plat, NeMo/sec, …).
  if (purpose && purposeScore >= 36) {
    return purpose;
  }

  const isMcp = listingHasMcpIdentity(listing);
  if (isMcp) {
    // Medium purpose still beats a generic MCP wrapper listing.
    if (purpose && purposeScore >= 24) return purpose;
    return 'mcp';
  }

  if (purpose && purposeScore >= 20) return purpose;

  // Soft kind prior only when categories/text left us empty.
  if (listing.kind === 'agent' && listing.categories.includes('agent')) return 'agent';

  return 'prod';
}

export function toolTypeLabel(type: ToolType): string {
  return TOOL_TYPE_LABELS[type];
}

export function toolTypeDepth(trustScore: number | null | undefined): 'hi' | 'md' | 'lo' {
  const score = trustScore ?? -1;
  if (score >= 85) return 'hi';
  if (score >= 83) return 'md';
  return 'lo';
}

/** @deprecated Prefer CSS variables via type class + depth. */
export function toolTypeFill(type: ToolType, trustScore: number | null | undefined): string {
  const depth = toolTypeDepth(trustScore);
  if (depth === 'hi') return TOOL_TYPE_COLORS[type];
  if (depth === 'md') return TOOL_TYPE_MID[type];
  return TOOL_TYPE_PALE[type];
}

export type ToolTypeSurface = {
  background: string;
  color: string;
  solid: boolean;
};

export function toolTypeSurface(
  type: ToolType,
  trustScore: number | null | undefined,
): ToolTypeSurface {
  const depth = toolTypeDepth(trustScore);
  if (depth === 'hi') {
    return { background: TOOL_TYPE_COLORS[type], color: TOOL_TYPE_ON_MAIN[type], solid: true };
  }
  if (depth === 'md') {
    return { background: TOOL_TYPE_MID[type], color: TOOL_TYPE_INK[type], solid: false };
  }
  return { background: TOOL_TYPE_PALE[type], color: TOOL_TYPE_INK[type], solid: false };
}

/**
 * Stable score-order with type interleaving so the same colour does not cluster
 * when scores are close.
 */
export function interleaveByToolType<T extends { listing: Listing; score: number }>(
  ranked: T[],
): T[] {
  if (ranked.length <= 1) return ranked.slice();
  const byType = new Map<ToolType, T[]>();
  for (const t of TOOL_TYPES) byType.set(t, []);
  for (const item of ranked) {
    const type = toolTypeForListing(item.listing);
    byType.get(type)!.push(item);
  }
  for (const list of byType.values()) {
    list.sort((a, b) => b.score - a.score);
  }

  const out: T[] = [];
  const pointers = Object.fromEntries(TOOL_TYPES.map((t) => [t, 0])) as Record<ToolType, number>;
  let last: ToolType | null = null;

  while (out.length < ranked.length) {
    let pick: ToolType | null = null;
    let pickScore = -Infinity;
    for (const t of TOOL_TYPES) {
      const list = byType.get(t)!;
      const idx = pointers[t];
      if (idx >= list.length) continue;
      const candidate = list[idx]!;
      const diversityBoost = last && t === last ? -2.5 : 0;
      const adj = candidate.score + diversityBoost;
      if (adj > pickScore || (adj === pickScore && t !== last)) {
        pickScore = adj;
        pick = t;
      }
    }
    if (!pick) break;
    out.push(byType.get(pick)![pointers[pick]!]!);
    pointers[pick] += 1;
    last = pick;
  }
  return out;
}
