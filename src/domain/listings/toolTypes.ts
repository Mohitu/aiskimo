/**
 * Round 22 tool-type palette from Claude Design START-HERE.md.
 * Depth on tags: Main ≥85, Mid 83–84, Pale <83.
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

/** Main (deep) colours from the design handoff. */
export const TOOL_TYPE_COLORS: Record<ToolType, string> = {
  plat: '#12265C',
  code: '#2F6BE8',
  agent: '#6A4FEA',
  mcp: '#087F8C',
  sec: '#D42F6B',
  media: '#5CC9F8',
  data: '#4ADBB8',
  prod: '#9DB4FF',
};

export const TOOL_TYPE_MID: Record<ToolType, string> = {
  plat: '#CFDBFA',
  code: '#CFE0FF',
  agent: '#DFD8FF',
  mcp: '#BDEEF0',
  sec: '#FFD3E1',
  media: '#CDEFFF',
  data: '#C9F6E9',
  prod: '#E0E7FF',
};

export const TOOL_TYPE_PALE: Record<ToolType, string> = {
  plat: '#E9EFFD',
  code: '#EBF2FF',
  agent: '#F1EEFF',
  mcp: '#E3F8F9',
  sec: '#FFEDF3',
  media: '#E8F7FF',
  data: '#E6FBF5',
  prod: '#F0F3FF',
};

/** Text on mid/pale fills. */
export const TOOL_TYPE_INK: Record<ToolType, string> = {
  plat: '#12265C',
  code: '#1746A8',
  agent: '#4128B0',
  mcp: '#075A64',
  sec: '#94133F',
  media: '#0B4F73',
  data: '#07594A',
  prod: '#2C3F96',
};

/** Text on main fills (white except light pastel types). */
export const TOOL_TYPE_ON_MAIN: Record<ToolType, string> = {
  plat: '#FFFFFF',
  code: '#FFFFFF',
  agent: '#FFFFFF',
  mcp: '#FFFFFF',
  sec: '#FFFFFF',
  media: '#0B1F47',
  data: '#0B1F47',
  prod: '#0B1F47',
};

const CATEGORY_TO_TYPE: Record<string, ToolType> = {
  llm: 'plat',
  saas: 'plat',
  'open-source': 'plat',
  other: 'plat',
  coding: 'code',
  devops: 'code',
  agent: 'agent',
  mcp: 'mcp',
  security: 'sec',
  voice: 'media',
  image: 'media',
  design: 'media',
  search: 'data',
  data: 'data',
  productivity: 'prod',
};

export function toolTypeForListing(listing: Listing): ToolType {
  if (listing.kind === 'mcp_server') return 'mcp';
  if (listing.kind === 'agent') return 'agent';
  for (const c of listing.categories) {
    const mapped = CATEGORY_TO_TYPE[c];
    if (mapped) return mapped;
  }
  return 'prod';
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
