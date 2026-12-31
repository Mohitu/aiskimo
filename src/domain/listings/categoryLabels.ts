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
