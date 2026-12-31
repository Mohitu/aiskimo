/**
 * Tool-type palette: iOS system colours (Round 23).
 * Depth on tags (legacy): Main ≥85, Mid 83–84, Pale <83.
 * UI now prefers pale tints for tiles/chips; full saturation is reserved for the #1 hero.
 */

import type { Listing } from './types';
import { listingUseTags } from './useTags';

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

/** Mid tints (~28% feel) for medium tiles / badges. */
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

/** Pale tints (~10–14% opacity fill) for chips, arch, directory tiles. */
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

/** Text on mid/pale fills. */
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

/** Text on main fills. */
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

/**
 * Category → type. More specific product types outrank generic ones.
 * `agent` is intentionally not used as a catch-all.
 */
const CATEGORY_WEIGHTS: Record<string, Partial<Record<ToolType, number>>> = {
  mcp: { mcp: 40 },
  security: { sec: 50 },
  coding: { code: 48 },
  devops: { code: 42 },
  voice: { media: 46 },
  image: { media: 46 },
  design: { media: 40 },
  search: { data: 44 },
  data: { data: 44 },
  llm: { plat: 42 },
  saas: { plat: 18, prod: 12 },
  'open-source': { plat: 10, code: 8 },
  other: { prod: 6 },
  agent: { agent: 28 },
  productivity: { prod: 36 },
};

const USE_TAG_WEIGHTS: Partial<Record<string, Partial<Record<ToolType, number>>>> = {
  programming: { code: 22 },
  security: { sec: 24 },
  design: { media: 18 },
  video: { media: 18 },
  data: { data: 20 },
  research: { data: 12, plat: 6 },
  productivity: { prod: 16 },
  writing: { prod: 10, plat: 6 },
  'customer-support': { prod: 10, agent: 8 },
  marketing: { prod: 8, media: 6 },
  education: { prod: 8 },
  gaming: { media: 8, prod: 4 },
};

const TEXT_RULES: Array<{ type: ToolType; weight: number; re: RegExp }> = [
  { type: 'sec', weight: 18, re: /\b(secur|cyber|vault|cve|auth|threat|malware|pentest)\b/i },
  { type: 'code', weight: 16, re: /\b(code|coding|ide|developer|devtools|lint|github|sdk|typescript|python)\b/i },
  { type: 'media', weight: 16, re: /\b(image|voice|audio|speech|video|vision|avatar|figma)\b/i },
  { type: 'data', weight: 14, re: /\b(search|rag|retriev|analytics|dataset|sql|warehouse|etl)\b/i },
  { type: 'plat', weight: 14, re: /\b(llm|foundation model|model hub|openai|anthropic|gemini|bedrock)\b/i },
  { type: 'mcp', weight: 20, re: /\b(mcp server|model context protocol|\bmcp\b)\b/i },
  { type: 'agent', weight: 12, re: /\b(ai agent|autonomous agent|agentic|multi-agent)\b/i },
  { type: 'prod', weight: 10, re: /\b(productivity|workflow|automation|notes|calendar|notion)\b/i },
];

function emptyScores(): Record<ToolType, number> {
  return {
    plat: 0,
    code: 0,
    agent: 0,
    mcp: 0,
    sec: 0,
    media: 0,
    data: 0,
    prod: 0,
  };
}

function addWeights(
  scores: Record<ToolType, number>,
  weights: Partial<Record<ToolType, number>> | undefined,
  scale = 1,
): void {
  if (!weights) return;
  for (const [k, v] of Object.entries(weights)) {
    if (v == null) continue;
    scores[k as ToolType] += v * scale;
  }
}

/**
 * Map a listing to exactly one tool type.
 * Agent is never the default: empty / weak signals fall through to `prod`.
 */
export function toolTypeForListing(listing: Listing): ToolType {
  const scores = emptyScores();

  // Listing kind — mcp is strong; agent is weak so categories can outrank it.
  if (listing.kind === 'mcp_server') scores.mcp += 35;
  else if (listing.kind === 'agent') scores.agent += 16;
  else scores.prod += 2;

  for (const c of listing.categories) {
    addWeights(scores, CATEGORY_WEIGHTS[c]);
  }

  for (const tag of listingUseTags(listing)) {
    addWeights(scores, USE_TAG_WEIGHTS[tag]);
  }

  const hay = `${listing.name} ${listing.description}`.toLowerCase();
  for (const rule of TEXT_RULES) {
    if (rule.re.test(hay)) scores[rule.type] += rule.weight;
  }

  // Prefer a specific secondary category over a bare mcp+open-source pair when present.
  // (keeps the MCP filter useful for servers that are only "mcp", while coding/security
  // MCP servers can show as code/sec for a mixed arch).
  if (listing.categories.includes('mcp')) {
    const specific = (['sec', 'code', 'media', 'data', 'plat', 'prod'] as ToolType[]).some(
      (t) => scores[t] >= 40,
    );
    if (!specific) scores.mcp += 25;
  }

  let best: ToolType = 'prod';
  let bestScore = -1;
  for (const t of TOOL_TYPES) {
    const s = scores[t];
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }

  // Guard: never emit agent from a near-zero score (e.g. kind=agent alone with no signal).
  if (best === 'agent' && bestScore < 20) return 'prod';
  if (bestScore <= 0) return 'prod';
  return best;
}

export function toolTypeLabel(type: ToolType): string {
  return TOOL_TYPE_LABELS[type];
}

/** Tag / brick depth class: hi (≥85), md (83–84), lo (<83). */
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
 * when scores are close. Within a score band, types rotate.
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
      // Prefer a different type than the previous pick when scores are within 2 pts.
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
