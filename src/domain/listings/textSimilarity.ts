import { stripHtmlToText } from '@/ssr/layout';

/** Jaccard similarity over word tokens of visible HTML text (0..1). */
export function visibleTextSimilarity(htmlA: string, htmlB: string): number {
  const tokenize = (html: string): Set<string> => {
    const plain = stripHtmlToText(html, 500_000).toLowerCase();
    const words = plain.split(/[^a-z0-9]+/i).filter((w) => w.length > 1);
    return new Set(words);
  };
  const a = tokenize(htmlA);
  const b = tokenize(htmlB);
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** Extract same-origin absolute or root-relative hrefs from HTML. */
export function extractHrefPaths(html: string): string[] {
  const out: string[] = [];
  const re = /href="([^"]+)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const href = m[1];
    if (href.startsWith('mailto:') || href.startsWith('http://') || href.startsWith('https://')) {
      try {
        const u = new URL(href);
        if (u.hostname && !u.hostname.includes('aiskimo') && u.hostname !== 'localhost') continue;
        out.push(u.pathname + u.search);
      } catch {
        /* skip */
      }
      continue;
    }
    if (href.startsWith('/')) out.push(href.split('#')[0]!);
  }
  return out;
}
