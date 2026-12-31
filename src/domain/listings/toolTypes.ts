/**
 * Round 21 tool-type palette: 8 types mapped from listing categories/kinds.
 * Tint depth reflects Trust score; white-text tints are AA-checked.
 */

import type { Listing } from './types';

export const TOOL_TYPES = [
  'models',
  'coding',
  'agents',
  'mcp',
  'security',
  'media',
  'search',
  'productivity',
] as const;

export type ToolType = (typeof TOOL_TYPES)[number];

export const TOOL_TYPE_LABELS: Record<ToolType, string> = {
  models: 'Models and platforms',
  coding: 'Coding tools',
  agents: 'Agents',
  mcp: 'MCP servers',
  security: 'Security tools',
  media: 'Voice and image',
  search: 'Search and data',
  productivity: 'Productivity',
};

/** Solid base colours from the Round 21 mockup (white text passes AA). */
export const TOOL_TYPE_COLORS: Record<ToolType, string> = {
  models: '#0E1B3D',
  coding: '#2459CC',
  agents: '#5637BE',
  mcp: '#0A6E75',
  security: '#A92558',
  media: '#8F560B',
  search: '#44691A',
  productivity: '#4A5764',
};

/**
 * Mid / low Trust tint steps that still pass WCAG AA for white text (≥4.5:1).
 * Lighter surface tints use dark ink instead (see {@link toolTypeSurface}).
 */
export const TOOL_TYPE_TINTS: Record<ToolType, { mid: string; low: string }> = {
  models: { mid: '#1A2A52', low: '#243660' },
  coding: { mid: '#2E68D4', low: '#3A74D9' },
  agents: { mid: '#6644C8', low: '#7554D0' },
  mcp: { mid: '#0C7E86', low: '#0F8E97' },
  security: { mid: '#B82E63', low: '#C43A6E' },
  media: { mid: '#9E6314', low: '#AD701C' },
  search: { mid: '#517822', low: '#5E862C' },
  productivity: { mid: '#566473', low: '#637180' },
};

/** Soft surface fills for white/medium tiles (dark ink text). */
export const TOOL_TYPE_SOFT: Record<ToolType, string> = {
  models: '#E8ECF4',
  coding: '#E8EFFC',
  agents: '#EEE8FA',
  mcp: '#E6F4F5',
  security: '#F9E8EF',
  media: '#F8EFDF',
  search: '#EEF3E4',
  productivity: '#EEF0F2',
};

const CATEGORY_TO_TYPE: Record<string, ToolType> = {
  llm: 'models',
  saas: 'models',
  'open-source': 'models',
  other: 'models',
  coding: 'coding',
  devops: 'coding',
  agent: 'agents',
  mcp: 'mcp',
  security: 'security',
  voice: 'media',
  image: 'media',
  design: 'media',
  search: 'search',
  data: 'search',
  productivity: 'productivity',
};

export function toolTypeForListing(listing: Listing): ToolType {
  if (listing.kind === 'mcp_server') return 'mcp';
  if (listing.kind === 'agent') return 'agents';
  for (const c of listing.categories) {
    const mapped = CATEGORY_TO_TYPE[c];
    if (mapped) return mapped;
  }
  return 'productivity';
}

export function toolTypeLabel(type: ToolType): string {
  return TOOL_TYPE_LABELS[type];
}

/** Trust score → depth: high uses base, mid/low use AA-safe tints. */
export function toolTypeFill(type: ToolType, trustScore: number | null | undefined): string {
  const score = trustScore ?? -1;
  if (score >= 70) return TOOL_TYPE_COLORS[type];
  if (score >= 50) return TOOL_TYPE_TINTS[type].mid;
  return TOOL_TYPE_TINTS[type].low;
}

export type ToolTypeSurface = {
  background: string;
  color: string;
  /** True when background is a solid type colour (white text). */
  solid: boolean;
};

/**
 * Surface for compact directory pills / small tiles.
 * High Trust → solid type colour + white; lower → soft tint + dark ink.
 */
export function toolTypeSurface(
  type: ToolType,
  trustScore: number | null | undefined,
): ToolTypeSurface {
  const score = trustScore ?? -1;
  if (score >= 60) {
    return {
      background: toolTypeFill(type, trustScore),
      color: '#ffffff',
      solid: true,
    };
  }
  return {
    background: TOOL_TYPE_SOFT[type],
    color: '#10151c',
    solid: false,
  };
}
