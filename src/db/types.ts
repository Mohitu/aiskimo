import { bandForScore, buildDualReport, emptyReport } from '@/domain/trust/aggregate';
import {
  DEFAULT_LIMITATIONS,
  TRUST_CHECK_VERSION,
  labelText,
  type CombinedLabel,
  type DualTrustReport,
  type PillarScore,
} from '@/domain/trust/types';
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
  /** Present when catalogue queries LEFT JOIN trust_scans. */
  scan_version?: string | null;
  report?: unknown;
}

function iso(value: string | Date | null | undefined): string | undefined {
  if (value == null) return undefined;
  return typeof value === 'string' ? value : new Date(value).toISOString();
}

function slimPillar(
  pillar: PillarScore['pillar'],
  score: number | null,
  coverage: number,
): PillarScore {
  return {
    pillar,
    score,
    rawScore: score,
    points: 0,
    maxPoints: 0,
    coverage,
    band: bandForScore(score, coverage),
    summary: '',
    checks: [],
  };
}

/**
 * Build a catalogue-grade DualTrustReport from denormalised listing columns
 * (+ optional scan version) without loading trust_scans.report.
 */
export function slimTrustFromRow(row: ListingRow): DualTrustReport | undefined {
  const checkedAt = iso(row.last_checked_at);
  if (!row.latest_scan_id && row.combined_label == null && row.security_score == null && !checkedAt) {
    return undefined;
  }

  const versionMismatch = Boolean(row.scan_version && row.scan_version !== TRUST_CHECK_VERSION);
  if (versionMismatch) {
    const blank = emptyReport(checkedAt || new Date().toISOString());
    return {
      ...blank,
      stale: true,
      checkedAt: checkedAt || blank.checkedAt,
      lastChangedAt: iso(row.last_changed_at) || checkedAt,
      version: row.scan_version || 'unknown',
      limitations: [
        ...DEFAULT_LIMITATIONS,
        `Stored scan used methodology ${row.scan_version}; current is ${TRUST_CHECK_VERSION}. Scores hidden until rescan.`,
      ],
    };
  }

  const label = (row.combined_label as CombinedLabel | null) || 'not_checked';
  const coverage = row.coverage ?? 0;
  const security = slimPillar('security', row.security_score, coverage);
  const trust = slimPillar('trust', row.trust_score, coverage);
  return {
    security,
    trust,
    checks: [],
    label,
    labelText: labelText(label),
    coverage,
    stale: Boolean(row.stale),
    checkedAt: checkedAt || new Date().toISOString(),
    lastChangedAt: iso(row.last_changed_at) || checkedAt,
    limitations: [...DEFAULT_LIMITATIONS],
    methodologyPath: '/methodology',
    version: row.scan_version || TRUST_CHECK_VERSION,
  };
}

export function rowToListing(row: ListingRow, report?: DualTrustReport): Listing {
  const trust =
    report ??
    (row.report != null ? decodeScanReport(row.report) : undefined) ??
    slimTrustFromRow(row);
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
    createdAt: iso(row.created_at) || new Date(0).toISOString(),
    updatedAt: iso(row.updated_at) || new Date(0).toISOString(),
    trust,
  };
}

/**
 * Normalize stored scans for display.
 * Methodology version mismatches hide old numeric scores (Not checked + Stale)
 * until a rescan under the current contract persists.
 */
export function normalizeReport(report: DualTrustReport | undefined): DualTrustReport | undefined {
  if (!report) return undefined;
  // Prefer recomputing from stored checks so formula updates (e.g. Trust credibility)
  // apply immediately without waiting for a rescan.
  if (Array.isArray(report.checks) && report.checks.length > 0) {
    return buildDualReport(report.checks, report.checkedAt || new Date().toISOString(), {
      lastChangedAt: report.lastChangedAt,
      lastAttemptAt: report.lastAttemptAt,
      scanFailed: report.scanFailed,
      stale: report.stale ?? false,
      limitations: report.limitations,
    });
  }

  const versionMismatch = Boolean(report.version && report.version !== TRUST_CHECK_VERSION);
  if (versionMismatch) {
    const blank = emptyReport(report.checkedAt || new Date().toISOString());
    return {
      ...blank,
      stale: true,
      checkedAt: report.checkedAt,
      lastAttemptAt: report.lastAttemptAt,
      lastChangedAt: report.lastChangedAt,
      scanFailed: report.scanFailed,
      version: report.version || 'unknown',
      limitations: [
        ...(report.limitations?.length ? report.limitations : DEFAULT_LIMITATIONS),
        `Stored scan used methodology ${report.version}; current is ${TRUST_CHECK_VERSION}. Scores hidden until rescan.`,
      ],
    };
  }

  return report;
}

export function decodeScanReport(value: unknown): DualTrustReport | undefined {
  return normalizeReport(decodeJsonb<DualTrustReport>(value));
}
