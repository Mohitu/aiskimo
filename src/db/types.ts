import { buildDualReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing, ListingKind, ListingStatus, SubmitterKind } from '@/domain/listings/types';
import { decodeJsonb, decodeTextArray } from './decode';

export interface ListingRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  url: string;
  kind: ListingKind;
  categories: string[] | string;
  github_url: string | null;
  mcp_endpoint: string | null;
  logo_url: string | null;
  built_with: string[] | string;
  submitted_by: SubmitterKind;
  status: ListingStatus;
  host: string;
  created_at: string | Date;
  updated_at: string | Date;
  security_score: number | null;
  trust_score: number | null;
  last_checked_at: string | Date | null;
  last_changed_at?: string | Date | null;
  latest_scan_id: string | null;
  combined_label?: string | null;
  coverage?: number | null;
  stale?: boolean | null;
}

export function rowToListing(row: ListingRow, report?: DualTrustReport): Listing {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    url: row.url,
    kind: row.kind,
    categories: decodeTextArray(row.categories),
    githubUrl: row.github_url ?? undefined,
    mcpEndpoint: row.mcp_endpoint ?? undefined,
    logoUrl: row.logo_url ?? undefined,
    builtWith: decodeTextArray(row.built_with),
    submittedBy: row.submitted_by,
    status: row.status,
    host: row.host,
    createdAt:
      typeof row.created_at === 'string' ? row.created_at : new Date(row.created_at).toISOString(),
    updatedAt:
      typeof row.updated_at === 'string' ? row.updated_at : new Date(row.updated_at).toISOString(),
    trust: report ?? decodeJsonb<DualTrustReport>((row as { report?: unknown }).report),
  };
}

/** Ensure older scans gain methodology v0.1 labels/coverage without a full recheck. */
export function normalizeReport(report: DualTrustReport | undefined): DualTrustReport | undefined {
  if (!report) return undefined;
  if (report.label && typeof report.coverage === 'number' && Array.isArray(report.checks)) {
    return report;
  }
  if (!Array.isArray(report.checks) || report.checks.length === 0) return report;
  return buildDualReport(report.checks, report.checkedAt || new Date().toISOString(), {
    lastChangedAt: report.lastChangedAt,
    lastAttemptAt: report.lastAttemptAt,
    scanFailed: report.scanFailed,
  });
}

export function decodeScanReport(value: unknown): DualTrustReport | undefined {
  return normalizeReport(decodeJsonb<DualTrustReport>(value));
}
