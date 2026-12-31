import { LISTING_CATEGORIES, type ListingCategory } from './types';

const LABELS: Record<ListingCategory, string> = {
  mcp: 'MCP servers',
  agent: 'Agents',
  llm: 'LLMs',
  coding: 'Coding tools',
  security: 'Security tools',
  productivity: 'Productivity',
  search: 'Search',
  data: 'Data tools',
  devops: 'DevOps',
  design: 'Design tools',
  voice: 'Voice tools',
  image: 'Image tools',
  'open-source': 'Open source',
  saas: 'SaaS',
  other: 'Other',
};

export function categoryDisplayName(category: string): string {
  if ((LISTING_CATEGORIES as readonly string[]).includes(category)) {
    return LABELS[category as ListingCategory];
  }
  return category
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Singular attributive form for copy like "MCP server permissions" / "3 Agent listings". */
export function categoryAttributiveName(category: string): string {
  const known: Partial<Record<ListingCategory, string>> = {
    mcp: 'MCP server',
    agent: 'Agent',
    llm: 'LLM',
    coding: 'Coding tool',
    security: 'Security tool',
    productivity: 'Productivity',
    search: 'Search',
    data: 'Data tool',
    devops: 'DevOps',
    design: 'Design tool',
    voice: 'Voice tool',
    image: 'Image tool',
    'open-source': 'Open source',
    saas: 'SaaS',
    other: 'Other',
  };
  if ((LISTING_CATEGORIES as readonly string[]).includes(category)) {
    return known[category as ListingCategory] ?? categoryDisplayName(category);
  }
  const display = categoryDisplayName(category);
  if (display.endsWith('ies')) return `${display.slice(0, -3)}y`;
  if (display.endsWith('s') && !display.endsWith('ss')) return display.slice(0, -1);
  return display;
}
