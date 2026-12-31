/** Canonical public tool page (merged listing + safety report). */
export function toolSafetyPath(slug: string): string {
  return `/tools/${encodeURIComponent(slug)}/safety`;
}

/** Absolute canonical URL for a tool page. */
export function toolSafetyUrl(origin: string, slug: string): string {
  const base = origin.replace(/\/$/, '');
  return `${base}${toolSafetyPath(slug)}`;
}

/**
 * Map legacy `/l/<slug>` HTML paths to the merged tool page.
 * Preserves the query string. Returns null when the path is not a listing HTML URL
 * (machine-readable `.md` / `.json` stay on `/l/`).
 */
export function listingHtmlRedirectLocation(
  path: string,
  search = '',
): string | null {
  const m = path.match(/^\/l\/([^/]+)$/);
  if (!m) return null;
  const raw = m[1]!;
  // Machine-readable twins stay on /l/<slug>.md and /l/<slug>.json.
  if (/\.(md|json)$/i.test(raw)) return null;
  const slug = decodeURIComponent(raw);
  const q = search && search !== '?' ? search : '';
  return `${toolSafetyPath(slug)}${q}`;
}
