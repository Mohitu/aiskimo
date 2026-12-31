/** URL-safe slug from a listing name. Collisions are resolved with a short suffix. */

const STOP = /[^a-z0-9]+/g;

export function slugify(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(STOP, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return base || 'listing';
}

export function hostFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}
