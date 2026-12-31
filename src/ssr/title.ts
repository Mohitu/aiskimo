/** Keep HTML <title> values within typical SERP display length. */
export function clipTitle(title: string, max = 60): string {
  const t = title.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const budget = Math.max(1, max - 1);
  const clipped = t.slice(0, budget);
  const lastSpace = clipped.lastIndexOf(' ');
  const atWord = lastSpace > Math.floor(budget * 0.55) ? clipped.slice(0, lastSpace) : clipped;
  return `${atWord.replace(/[.,;:|·\-/]+$/u, '').trimEnd()}…`;
}
