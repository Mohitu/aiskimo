import { hostFromUrl, slugify } from './slug';
import type { Listing, ListingSubmission } from './types';

export function buildListing(
  input: ListingSubmission,
  opts: { id: string; slug: string; now?: string },
): Listing {
  const now = opts.now ?? new Date().toISOString();
  return {
    id: opts.id,
    slug: opts.slug,
    name: input.name.trim(),
    description: input.description.trim(),
    url: input.url.trim(),
    kind: input.kind,
    categories: [...new Set(input.categories ?? [])],
    githubUrl: input.githubUrl?.trim() || undefined,
    mcpEndpoint: input.mcpEndpoint?.trim() || undefined,
    builtWith: [...new Set((input.builtWith ?? []).map((b) => b.trim().toLowerCase()).filter(Boolean))],
    submittedBy: input.submittedBy ?? 'human',
    status: 'published',
    createdAt: now,
    updatedAt: now,
    host: hostFromUrl(input.url.trim()),
  };
}

export function nextSlug(name: string, taken: Set<string>): string {
  const base = slugify(name);
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}
