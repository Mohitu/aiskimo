import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing, ListingKind, ListingStatus, SubmitterKind } from '@/domain/listings/types';

export interface ListingRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  url: string;
  kind: ListingKind;
  categories: string[];
  github_url: string | null;
  mcp_endpoint: string | null;
  logo_url: string | null;
  built_with: string[];
  submitted_by: SubmitterKind;
  status: ListingStatus;
  host: string;
  created_at: string;
  updated_at: string;
  security_score: number | null;
  trust_score: number | null;
  last_checked_at: string | null;
  latest_scan_id: string | null;
}

export function rowToListing(row: ListingRow, report?: DualTrustReport): Listing {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    url: row.url,
    kind: row.kind,
    categories: row.categories ?? [],
    githubUrl: row.github_url ?? undefined,
    mcpEndpoint: row.mcp_endpoint ?? undefined,
    logoUrl: row.logo_url ?? undefined,
    builtWith: row.built_with ?? [],
    submittedBy: row.submitted_by,
    status: row.status,
    host: row.host,
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date(row.created_at).toISOString(),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date(row.updated_at).toISOString(),
    trust: report,
  };
}
