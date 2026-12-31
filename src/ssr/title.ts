/** Keep HTML <title> values within typical SERP display length. */
export function clipTitle(title: string, max = 60): string {
  const t = title.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;

  // Always keep ", page N | Brand" so pagination titles stay unique after clipping.
  const pageSuffix = t.match(/(, page \d+ \| [^\|]+)$/i);
  if (pageSuffix) {
    const suffix = pageSuffix[1]!;
    // Reserve one char for the ellipsis inside the max budget.
    const headMax = Math.max(8, max - suffix.length - 1);
    const head = t.slice(0, t.length - suffix.length).trimEnd();
    if (`${head}${suffix}`.length <= max) return `${head}${suffix}`;
    const clipped = head.slice(0, headMax);
    const lastSpace = clipped.lastIndexOf(' ');
    const atWord =
      lastSpace > Math.floor(headMax * 0.55) ? clipped.slice(0, lastSpace) : clipped;
    const trimmed = atWord.replace(/[.,;:|·\-/]+$/u, '').trimEnd();
    // Prefer keeping the full page suffix even if that means a slightly shorter head.
    const out = `${trimmed}…${suffix}`;
    if (out.length <= max) return out;
    const tighterHead = Math.max(4, max - suffix.length - 1);
    return `${trimmed.slice(0, tighterHead).trimEnd()}…${suffix}`;
  }

  const budget = Math.max(1, max - 1);
  const clipped = t.slice(0, budget);
  const lastSpace = clipped.lastIndexOf(' ');
  const atWord = lastSpace > Math.floor(budget * 0.55) ? clipped.slice(0, lastSpace) : clipped;
  return `${atWord.replace(/[.,;:|·\-/]+$/u, '').trimEnd()}…`;
}
