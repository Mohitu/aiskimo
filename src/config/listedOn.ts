/**
 * Footer "Listed on" strip — CEO-approved directories only.
 * Hide the whole strip when every entry is disabled.
 * Glama: enable only after the connector exists (required before punkpeye PR).
 * Fazier: free listing may use https://fazier.com/ as a homepage backlink before the listing URL exists.
 */

export type ListedOnLink = {
  id: string;
  label: string;
  href: string;
  enabled: boolean;
};

export const LISTED_ON_LINKS: ListedOnLink[] = [
  {
    id: 'glama',
    label: 'Glama',
    // Expected connector URL once published under com.aiskimo / trust-index.
    href: 'https://glama.ai/mcp/connectors/com.aiskimo/trust-index',
    enabled: false,
  },
  {
    id: 'fazier',
    label: 'Fazier',
    href: 'https://fazier.com/',
    enabled: true,
  },
];

export function enabledListedOnLinks(): ListedOnLink[] {
  return LISTED_ON_LINKS.filter((l) => l.enabled && l.href.trim().length > 0);
}
