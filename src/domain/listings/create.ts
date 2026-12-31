import { hostFromUrl, slugify } from './slug';
import type { Listing, ListingSubmission } from './types';

export function buildListing(
  input: ListingSubmission,
  opts: {
    id: string;
    slug: string;
    now?: string;
    /** Human/agent web submissions stay pending until moderated. Seeds publish. */
    status?: Listing['status'];
    submittedBy?: Listing['submittedBy'];
  },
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
    // Never trust client-supplied submittedBy for authority.
    submittedBy: opts.submittedBy ?? 'human',
    status: opts.status ?? 'pending',
    createdAt: now,
    updatedAt: now,
    host: hostFromUrl(input.url.trim()),
    importSource: input.importSource?.trim() || undefined,
    importRef: input.importRef?.trim() || undefined,
    license: input.license?.trim() || undefined,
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
