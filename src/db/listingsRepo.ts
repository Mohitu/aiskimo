/**
 * Trust Index persistence against Hexdiv Postgres.
 */

import { buildListing, nextSlug } from '@/domain/listings/create';
import { validateReviewLead, validateSubmission } from '@/domain/listings/validate';
import type {
  Listing,
  ListingSubmission,
  ReviewLead,
  ReviewLeadSubmission,
} from '@/domain/listings/types';
import { runTrustChecks } from '@/domain/trust/checks';
import { TRUST_CHECK_VERSION, type DualTrustReport } from '@/domain/trust/types';
import { assertPublicHttpsUrlResolved, type DnsLookup } from '@/domain/ssrf/publicUrl';
import { deterministicScanId, randomId, sha256Hex } from './crypto';
import { decodeNumberArray, decodeTextArray, encodeJsonbParam, encodePgArray } from './decode';
import type { Sql } from './sql';
import { decodeScanReport, rowToListing, type ListingRow } from './types';

/** Optional DNS resolver injected by the Worker / CI. */
let defaultDnsLookup: DnsLookup | undefined;

export function setDefaultDnsLookup(lookup: DnsLookup | undefined): void {
  defaultDnsLookup = lookup;
}

export class RateLimitedError extends Error {
  constructor(message = 'rate_limited') {
    super(message);
    this.name = 'RateLimitedError';
  }
}

async function clientKey(ip?: string): Promise<string> {
  return (await sha256Hex(`${ip ?? ''}|rate`)).slice(0, 32);
}

async function loadReport(sql: Sql, scanId: string | null): Promise<DualTrustReport | undefined> {
  if (!scanId) return undefined;
  const { rows } = await sql.query<{ report: unknown }>(
    'SELECT report FROM trust_scans WHERE id = $1',
    [scanId],
  );
  return decodeScanReport(rows[0]?.report);
}

/**
 * Catalogue SELECT: prefer listings.latest_scan_id, else newest scan by checked_at
 * (robust when duplicate scan rows exist from older overlapping rescans).
 * Scores/coverage/label come from denormalised listing columns — never N+1 report loads.
 */
const LATEST_SCAN_JOIN = `
  LEFT JOIN LATERAL (
    SELECT s0.id, s0.version, s0.report
    FROM trust_scans s0
    WHERE s0.listing_id = l.id
    ORDER BY
      CASE WHEN s0.id = l.latest_scan_id THEN 0 ELSE 1 END,
      s0.checked_at DESC NULLS LAST,
      s0.id DESC
    LIMIT 1
  ) s ON true`;

const CATALOGUE_FROM = `
  FROM listings l
  ${LATEST_SCAN_JOIN}`;

const CATALOGUE_COLUMNS = `
  l.id, l.slug, l.name, l.description, l.url, l.kind, l.categories,
  l.github_url, l.mcp_endpoint, l.logo_url, l.built_with, l.submitted_by,
  l.status, l.host, l.import_source, l.import_ref, l.license,
  l.created_at, l.updated_at,
  l.security_score, l.trust_score, l.last_checked_at, l.last_changed_at,
  l.latest_scan_id, l.coverage, l.combined_label, l.stale,
  s.version AS scan_version,
  s.report`;

/**
 * Credible ranking: Security score present + coverage ≥ 60 first, then Trust,
 * Security, coverage. Matches `sortByTrustScore` / isRankQualified.
 */
const RANK_ORDER_BY = `CASE
         WHEN l.security_score IS NOT NULL
          AND COALESCE(l.coverage, 0) >= 60
          AND COALESCE(l.combined_label, '') NOT IN ('insufficient_evidence', 'not_checked')
         THEN 0
         ELSE 1
       END,
       l.trust_score DESC NULLS LAST,
       l.security_score DESC NULLS LAST,
       l.coverage DESC NULLS LAST,
       l.updated_at DESC`;

function rowsToCatalogue(rows: ListingRow[]): Listing[] {
  // row.report is joined from the latest scan so mosaic tiles can show real findings.
  return rows.map((row) => rowToListing(row));
}

/**
 * Published listings ranked by Trust Score.
 * Pass `null` (or omit via listAllPublished) for an uncapped catalogue used by
 * alternatives / built-with / sitemap-adjacent pages.
 * Always a single set-based query (no per-listing report lookups).
 */
export async function listPublished(sql: Sql, limit: number | null = 500): Promise<Listing[]> {
  const { rows } =
    limit == null
      ? await sql.query<ListingRow>(
          `SELECT ${CATALOGUE_COLUMNS}
           ${CATALOGUE_FROM}
           WHERE l.status = 'published'
           ORDER BY ${RANK_ORDER_BY}`,
        )
      : await sql.query<ListingRow>(
          `SELECT ${CATALOGUE_COLUMNS}
           ${CATALOGUE_FROM}
           WHERE l.status = 'published'
           ORDER BY ${RANK_ORDER_BY}
           LIMIT $1`,
          [limit],
        );
  return rowsToCatalogue(rows);
}

/** Uncapped published catalogue (alternatives, built-with, safety/listing peers). */
export async function listAllPublished(sql: Sql): Promise<Listing[]> {
  return listPublished(sql, null);
}

/** Lightweight typeahead index: id / name / slug (+ trust + kind) for all published listings. */
export type SuggestIndexItem = {
  id: string;
  slug: string;
  name: string;
  trust: number | null;
  kind: string;
  categories: string[];
};

export async function listSuggestIndex(sql: Sql): Promise<SuggestIndexItem[]> {
  const { rows } = await sql.query<{
    id: string;
    slug: string;
    name: string;
    trust_score: number | null;
    kind: string;
    categories: string[] | string;
  }>(
    `SELECT l.id, l.slug, l.name, l.trust_score, l.kind, l.categories
     FROM listings l
     WHERE l.status = 'published'
     ORDER BY ${RANK_ORDER_BY}`,
  );
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    trust: r.trust_score,
    kind: r.kind,
    categories: decodeTextArray(r.categories),
  }));
}

/** Cheap catalogue version stamp for in-isolate memo keys. */
export async function catalogueVersionStamp(sql: Sql): Promise<string> {
  const { rows } = await sql.query<{ stamp: string | null }>(
    `SELECT COALESCE(
       EXTRACT(EPOCH FROM MAX(GREATEST(updated_at, COALESCE(last_checked_at, updated_at))))::text,
       '0'
     ) AS stamp
     FROM listings
     WHERE status = 'published'`,
  );
  return rows[0]?.stamp ?? '0';
}

export async function countPublished(sql: Sql): Promise<number> {
  const { rows } = await sql.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM listings WHERE status = 'published'`,
  );
  return Number(rows[0]?.n ?? 0);
}

/** 1-based page of published listings ranked by Trust Score. */
export async function listPublishedPage(
  sql: Sql,
  page: number,
  pageSize: number,
): Promise<{ listings: Listing[]; total: number }> {
  const offset = Math.max(0, (page - 1) * pageSize);
  const { rows } = await sql.query<ListingRow & { total_count: string }>(
    `SELECT ${CATALOGUE_COLUMNS},
            count(*) OVER()::text AS total_count
     ${CATALOGUE_FROM}
     WHERE l.status = 'published'
     ORDER BY ${RANK_ORDER_BY}
     LIMIT $1 OFFSET $2`,
    [pageSize, offset],
  );
  const total = Number(rows[0]?.total_count ?? 0);
  return { listings: rowsToCatalogue(rows), total };
}

export async function searchPublished(
  sql: Sql,
  query: string,
  limit = 100,
): Promise<Listing[]> {
  const q = query.trim().toLowerCase();
  if (!q) return listPublished(sql, limit);
  const { rows } = await sql.query<ListingRow>(
    `SELECT ${CATALOGUE_COLUMNS}
     ${CATALOGUE_FROM}
     WHERE l.status = 'published'
       AND (
         lower(l.name) LIKE $1
         OR lower(l.description) LIKE $1
         OR lower(l.host) LIKE $1
         OR EXISTS (SELECT 1 FROM unnest(l.categories) c WHERE lower(c) LIKE $1)
       )
     ORDER BY ${RANK_ORDER_BY}
     LIMIT $2`,
    [`%${q}%`, limit],
  );
  return rowsToCatalogue(rows);
}

/** One listing with full scan report (single JOIN — no separate report query). */
export async function getBySlug(sql: Sql, slug: string): Promise<Listing | null> {
  const { rows } = await sql.query<ListingRow>(
    `SELECT l.*, s.report, s.version AS scan_version
     FROM listings l
     ${LATEST_SCAN_JOIN}
     WHERE l.slug = $1
     LIMIT 1`,
    [slug],
  );
  if (!rows[0]) return null;
  return rowToListing(rows[0], decodeScanReport(rows[0].report));
}

/** Published listings for a slug set (modal TOOLS lazy-load). Caps at 150. */
export async function listPublishedBySlugs(sql: Sql, slugs: string[]): Promise<Listing[]> {
  const unique = [...new Set(slugs.map((s) => s.trim()).filter(Boolean))].slice(0, 150);
  if (!unique.length) return [];
  const { rows } = await sql.query<ListingRow>(
    `SELECT l.*, s.report, s.version AS scan_version
     FROM listings l
     ${LATEST_SCAN_JOIN}
     WHERE l.status = 'published' AND l.slug = ANY($1::text[])`,
    // Workers use fetch_types:false — JS arrays are not encoded as Postgres arrays.
    [encodePgArray(unique, 'text')],
  );
  return rows.map((r) => rowToListing(r, decodeScanReport(r.report)));
}

export async function listByCategory(sql: Sql, category: string, limit = 200): Promise<Listing[]> {
  const { rows } = await sql.query<ListingRow>(
    `SELECT ${CATALOGUE_COLUMNS}
     ${CATALOGUE_FROM}
     WHERE l.status = 'published' AND $1 = ANY(l.categories)
     ORDER BY ${RANK_ORDER_BY}
     LIMIT $2`,
    [category, limit],
  );
  return rowsToCatalogue(rows);
}

export async function countByCategory(sql: Sql, category: string): Promise<number> {
  const { rows } = await sql.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM listings
     WHERE status = 'published' AND $1 = ANY(categories)`,
    [category],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function listByCategoryPage(
  sql: Sql,
  category: string,
  page: number,
  pageSize: number,
): Promise<{ listings: Listing[]; total: number }> {
  const offset = Math.max(0, (page - 1) * pageSize);
  const { rows } = await sql.query<ListingRow & { total_count: string }>(
    `SELECT ${CATALOGUE_COLUMNS},
            count(*) OVER()::text AS total_count
     ${CATALOGUE_FROM}
     WHERE l.status = 'published' AND $1 = ANY(l.categories)
     ORDER BY ${RANK_ORDER_BY}
     LIMIT $2 OFFSET $3`,
    [category, pageSize, offset],
  );
  const total = Number(rows[0]?.total_count ?? 0);
  return { listings: rowsToCatalogue(rows), total };
}

/** Paginated built-with listings (set-based; no full-catalogue scan). */
export async function listByBuiltWithPage(
  sql: Sql,
  tool: string,
  page: number,
  pageSize: number,
): Promise<{ listings: Listing[]; total: number }> {
  const key = tool.trim().toLowerCase();
  const offset = Math.max(0, (page - 1) * pageSize);
  const { rows } = await sql.query<ListingRow & { total_count: string }>(
    `SELECT ${CATALOGUE_COLUMNS},
            count(*) OVER()::text AS total_count
     ${CATALOGUE_FROM}
     WHERE l.status = 'published'
       AND EXISTS (
         SELECT 1 FROM unnest(l.built_with) AS bw(val)
         WHERE lower(bw.val) = $1
       )
     ORDER BY ${RANK_ORDER_BY}
     LIMIT $2 OFFSET $3`,
    [key, pageSize, offset],
  );
  const total = Number(rows[0]?.total_count ?? 0);
  return { listings: rowsToCatalogue(rows), total };
}

/**
 * Hydrate a page of listings by precomputed ordered ids (KV list index).
 * Preserves caller id order; skips missing ids. Single set-based query.
 */
export async function listByIdsOrdered(sql: Sql, ids: string[]): Promise<Listing[]> {
  if (ids.length === 0) return [];
  const { rows } = await sql.query<ListingRow>(
    `SELECT ${CATALOGUE_COLUMNS}
     ${CATALOGUE_FROM}
     WHERE l.status = 'published' AND l.id = ANY($1::text[])`,
    [encodePgArray(ids, 'text')],
  );
  const byId = new Map(rowsToCatalogue(rows).map((l) => [l.id, l]));
  const out: Listing[] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (row) out.push(row);
  }
  return out;
}

async function takenSlugs(sql: Sql): Promise<Set<string>> {
  const { rows } = await sql.query<{ slug: string }>('SELECT slug FROM listings');
  return new Set(rows.map((r) => r.slug));
}

async function assertRateLimit(sql: Sql, key: string, maxPerHour: number): Promise<void> {
  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;
  const { rows } = await sql.query<{ stamps: unknown }>(
    'SELECT stamps FROM submit_rate_limits WHERE key = $1',
    [key],
  );
  const recent = decodeNumberArray(rows[0]?.stamps).filter((t) => t > hourAgo);
  if (recent.length >= maxPerHour) throw new RateLimitedError();
  recent.push(now);
  // postgres.js fetch_types:false cannot bind JS arrays — send a bigint[] literal.
  await sql.query(
    `INSERT INTO submit_rate_limits (key, stamps, updated_at)
     VALUES ($1, $2::bigint[], NOW())
     ON CONFLICT (key) DO UPDATE SET stamps = EXCLUDED.stamps, updated_at = NOW()`,
    [key, encodePgArray(recent, 'bigint')],
  );
}

/** Public rate-limit helper for admin routes (e.g. rebuild-cache). */
export async function assertIpRateLimit(
  sql: Sql,
  key: string,
  maxPerHour: number,
): Promise<void> {
  await assertRateLimit(sql, key, maxPerHour);
}

export function isRateLimited(err: unknown): boolean {
  return err instanceof RateLimitedError || (err instanceof Error && err.message === 'rate_limited');
}

async function writeScanRows(sql: Sql, listing: Listing, report: DualTrustReport, scanId: string) {
  const reportJson = encodeJsonbParam(report);
  const limitationsJson = encodeJsonbParam(report.limitations);

  // Idempotent upsert: same listing+version+UTC day reuses the scan id.
  await sql.query(
    `INSERT INTO trust_scans (
      id, listing_id, checked_at, version,
      security_score, trust_score,
      security_points, security_max_points, trust_points, trust_max_points,
      security_band, trust_band, security_summary, trust_summary,
      limitations, methodology_path, report, coverage, combined_label, stale
    ) VALUES (
      $1,$2,$3::timestamptz,$4,
      $5,$6,
      $7,$8,$9,$10,
      $11,$12,$13,$14,
      $15::jsonb,$16,$17::jsonb,$18,$19,$20
    )
    ON CONFLICT (id) DO UPDATE SET
      checked_at = EXCLUDED.checked_at,
      security_score = EXCLUDED.security_score,
      trust_score = EXCLUDED.trust_score,
      security_points = EXCLUDED.security_points,
      security_max_points = EXCLUDED.security_max_points,
      trust_points = EXCLUDED.trust_points,
      trust_max_points = EXCLUDED.trust_max_points,
      security_band = EXCLUDED.security_band,
      trust_band = EXCLUDED.trust_band,
      security_summary = EXCLUDED.security_summary,
      trust_summary = EXCLUDED.trust_summary,
      limitations = EXCLUDED.limitations,
      methodology_path = EXCLUDED.methodology_path,
      report = EXCLUDED.report,
      coverage = EXCLUDED.coverage,
      combined_label = EXCLUDED.combined_label,
      stale = EXCLUDED.stale`,
    [
      scanId,
      listing.id,
      report.checkedAt,
      report.version,
      report.security.score,
      report.trust.score,
      report.security.points,
      report.security.maxPoints,
      report.trust.points,
      report.trust.maxPoints,
      report.security.band,
      report.trust.band,
      report.security.summary,
      report.trust.summary,
      limitationsJson,
      report.methodologyPath,
      reportJson,
      report.coverage,
      report.label,
      report.stale,
    ],
  );

  await sql.query(`DELETE FROM trust_check_results WHERE scan_id = $1`, [scanId]);

  for (const c of report.checks) {
    await sql.query(
      `INSERT INTO trust_check_results (
        scan_id, check_id, pillar, status, summary, evidence, points, max_points, scoring_note
      ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9)`,
      [
        scanId,
        c.id,
        c.pillar,
        c.status,
        c.summary,
        encodeJsonbParam(c.evidence),
        c.points,
        c.maxPoints,
        c.scoringNote,
      ],
    );
  }

  await sql.query(
    `UPDATE listings SET
      security_score = $2,
      trust_score = $3,
      last_checked_at = $4::timestamptz,
      last_changed_at = COALESCE($7::timestamptz, $4::timestamptz),
      latest_scan_id = $5,
      updated_at = $4::timestamptz,
      coverage = $6,
      combined_label = $8,
      stale = $9
     WHERE id = $1`,
    [
      listing.id,
      report.security.score,
      report.trust.score,
      report.checkedAt,
      scanId,
      report.coverage,
      report.lastChangedAt ?? report.checkedAt,
      report.label,
      report.stale,
    ],
  );
}

export async function storeScan(
  sql: Sql,
  listing: Listing,
  report: DualTrustReport,
): Promise<string> {
  const scanId = await deterministicScanId(
    listing.id,
    report.version || 'unknown',
    report.checkedAt || new Date().toISOString(),
  );

  // postgres.js rejects raw BEGIN once the pool has been used — require a real
  // transaction helper (sql.begin / reserved client). Never silently no-op.
  if (typeof sql.transaction !== 'function') {
    throw new Error(
      'storeScan requires sql.transaction(); raw BEGIN is unsafe with postgres.js pools',
    );
  }
  await sql.transaction(async (tx) => {
    await writeScanRows(tx, listing, report, scanId);
  });

  return scanId;
}

export async function runAndStoreChecks(
  sql: Sql,
  listing: Listing,
  deps?: {
    fetch?: typeof fetch;
    dnsLookup?: import('@/domain/ssrf/publicUrl').DnsLookup;
    githubToken?: string;
  },
): Promise<DualTrustReport> {
  const attemptedAt = new Date().toISOString();
  let report: DualTrustReport;
  try {
    report = await runTrustChecks(
      {
        url: listing.url,
        kind: listing.kind,
        githubUrl: listing.githubUrl,
        mcpEndpoint: listing.mcpEndpoint,
        name: listing.name,
      },
      {
        fetch: deps?.fetch ?? fetch,
        dnsLookup: deps?.dnsLookup,
        githubToken: deps?.githubToken ?? (typeof process !== 'undefined' ? process.env.GITHUB_TOKEN : undefined),
      },
    );
  } catch (err) {
    // Network/check failure: retain last successful result for callers that already have one.
    await sql
      .query(
        `UPDATE listings SET
           updated_at = NOW(),
           last_changed_at = COALESCE(last_changed_at, last_checked_at)
         WHERE id = $1`,
        [listing.id],
      )
      .catch(() => undefined);
    console.error('trust check failed; retaining last successful scan', listing.slug, err);
    if (listing.trust) {
      return {
        ...listing.trust,
        lastAttemptAt: attemptedAt,
        scanFailed: true,
      };
    }
    throw err;
  }

  report.lastAttemptAt = attemptedAt;
  report.lastChangedAt = report.lastChangedAt ?? report.checkedAt;
  // Persistence failures must surface — never report success without a saved scan.
  await storeScan(sql, listing, report);
  return report;
}

/** Publish a pending listing after moderator review. */
export async function publishListing(
  sql: Sql,
  slug: string,
): Promise<{ ok: true; listing: Listing } | { ok: false; status: number; error: unknown }> {
  const listing = await getBySlug(sql, slug);
  if (!listing) return { ok: false, status: 404, error: { code: 'not_found' } };
  await sql.query(
    `UPDATE listings SET status = 'published', updated_at = NOW() WHERE id = $1`,
    [listing.id],
  );
  await sql.query(
    `UPDATE listing_submissions SET status = 'approved'
     WHERE listing_id = $1 AND status = 'pending_moderation'`,
    [listing.id],
  );
  return { ok: true, listing: { ...listing, status: 'published' } };
}

/**
 * Rescan published listings due under methodology cadence (default ≥7 days).
 * Failed scans keep the previous successful report.
 */
export async function rescanDueListings(
  sql: Sql,
  opts: { limit?: number; olderThanDays?: number; githubToken?: string } = {},
): Promise<{ attempted: number; updated: number; failed: number; skippedDup: number }> {
  const limit = opts.limit ?? 25;
  const days = opts.olderThanDays ?? 7;
  const { rows } = await sql.query<ListingRow>(
    `SELECT l.* FROM listings l
     ${LATEST_SCAN_JOIN}
     WHERE l.status = 'published'
       AND (
         l.last_checked_at IS NULL
         OR l.last_checked_at < NOW() - ($1::text || ' days')::interval
         OR l.combined_label IS NULL
         OR l.stale = true
         OR s.id IS NULL
         OR s.version IS DISTINCT FROM $3
       )
     ORDER BY
       CASE WHEN l.stale OR s.version IS DISTINCT FROM $3 THEN 0 ELSE 1 END,
       l.last_checked_at ASC NULLS FIRST
     LIMIT $2`,
    [String(days), limit, TRUST_CHECK_VERSION],
  );
  let updated = 0;
  let failed = 0;
  let skippedDup = 0;
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) {
      skippedDup += 1;
      continue;
    }
    seen.add(row.id);
    const listing = rowToListing(row, await loadReport(sql, row.latest_scan_id));
    try {
      const report = await runAndStoreChecks(sql, listing, {
        dnsLookup: defaultDnsLookup,
        githubToken: opts.githubToken,
      });
      if (report.scanFailed) failed += 1;
      else updated += 1;
    } catch {
      failed += 1;
    }
  }
  return { attempted: seen.size, updated, failed, skippedDup };
}

export async function submitListing(
  sql: Sql,
  input: ListingSubmission,
  meta: { ip?: string; userAgent?: string; runChecks?: boolean; asSeed?: boolean },
): Promise<{ ok: true; listing: Listing } | { ok: false; status: number; error: unknown }> {
  const issues = validateSubmission(input);
  if (issues.length) {
    return { ok: false, status: 422, error: { code: 'validation_failed', issues } };
  }

  try {
    await assertPublicHttpsUrlResolved(input.url, 'url', defaultDnsLookup);
    if (input.githubUrl) {
      await assertPublicHttpsUrlResolved(input.githubUrl, 'githubUrl', defaultDnsLookup);
    }
    if (input.mcpEndpoint) {
      await assertPublicHttpsUrlResolved(input.mcpEndpoint, 'mcpEndpoint', defaultDnsLookup);
    }
  } catch (err) {
    return {
      ok: false,
      status: 422,
      error: { code: 'ssrf_blocked', message: String(err) },
    };
  }

  const hash = await clientKey(meta.ip);
  try {
    await assertRateLimit(sql, `submit:${hash}`, 10);
  } catch (err) {
    if (isRateLimited(err)) {
      return {
        ok: false,
        status: 429,
        error: { code: 'rate_limited', message: 'Too many submissions from this client. Try later.' },
      };
    }
    throw err;
  }

  const existing = await sql.query<ListingRow>('SELECT * FROM listings WHERE url = $1 LIMIT 1', [
    input.url.trim(),
  ]);
  if (existing.rows[0]) {
    // Never leak pending (or any) listing fields to unauthenticated submitters.
    const status = existing.rows[0].status;
    return {
      ok: false,
      status: 409,
      error: {
        code: 'duplicate',
        message:
          status === 'published'
            ? 'already listed'
            : 'already submitted, pending review',
      },
    };
  }

  const slug = nextSlug(input.name, await takenSlugs(sql));
  const id = randomId('lst');
  const listing = buildListing(input, {
    id,
    slug,
    status: meta.asSeed ? 'published' : 'pending',
    submittedBy: meta.asSeed ? 'seed' : input.submittedBy === 'agent' ? 'agent' : 'human',
  });

  await sql.query(
    `INSERT INTO listings (
      id, slug, name, description, url, kind, categories, github_url, mcp_endpoint,
      logo_url, built_with, submitted_by, status, host, created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7::text[],$8,$9,
      $10,$11::text[],$12,$13,$14,$15::timestamptz,$16::timestamptz
    )`,
    [
      listing.id,
      listing.slug,
      listing.name,
      listing.description,
      listing.url,
      listing.kind,
      encodePgArray(listing.categories, 'text'),
      listing.githubUrl ?? null,
      listing.mcpEndpoint ?? null,
      listing.logoUrl ?? null,
      encodePgArray(listing.builtWith, 'text'),
      listing.submittedBy,
      listing.status,
      listing.host,
      listing.createdAt,
      listing.updatedAt,
    ],
  );

  await sql.query(
    `INSERT INTO listing_submissions (id, payload, client_hash, status, listing_id)
     VALUES ($1,$2::jsonb,$3,'pending_moderation',$4)`,
    [randomId('sub'), encodeJsonbParam({ ...input, submittedBy: undefined }), hash, listing.id],
  );

  // Pending listings may still be scored privately; they stay noindex until published.
  if (meta.runChecks !== false) {
    try {
      listing.trust = await runAndStoreChecks(sql, listing, { dnsLookup: defaultDnsLookup });
    } catch (err) {
      console.error('trust check or scan persist failed', err);
    }
  }

  return { ok: true, listing };
}

export async function recheckListing(
  sql: Sql,
  slug: string,
  meta?: { ip?: string; githubToken?: string },
): Promise<
  { ok: true; listing: Listing; report: DualTrustReport } | { ok: false; status: number; error: unknown }
> {
  const listing = await getBySlug(sql, slug);
  if (!listing) return { ok: false, status: 404, error: { code: 'not_found' } };
  const hash = await clientKey(meta?.ip);
  try {
    await assertRateLimit(sql, `recheck:${hash}`, 3);
  } catch (err) {
    if (isRateLimited(err)) {
      return {
        ok: false,
        status: 429,
        error: { code: 'rate_limited', message: 'Too many rechecks from this IP.' },
      };
    }
    throw err;
  }
  try {
    await assertPublicHttpsUrlResolved(listing.url, 'url', defaultDnsLookup);
  } catch {
    return { ok: false, status: 422, error: { code: 'ssrf_blocked' } };
  }
  try {
    const report = await runAndStoreChecks(sql, listing, {
      dnsLookup: defaultDnsLookup,
      githubToken: meta?.githubToken,
    });
    return { ok: true, listing: { ...listing, trust: report }, report };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: {
        code: 'scan_persist_failed',
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

export async function submitReviewLead(
  sql: Sql,
  input: ReviewLeadSubmission,
  meta: {
    ip?: string;
    userAgent?: string;
    consentVersion?: string;
    consentText?: string;
  },
): Promise<{ ok: true; lead: ReviewLead } | { ok: false; status: number; error: unknown }> {
  const issues = validateReviewLead(input);
  if (issues.length) {
    return { ok: false, status: 422, error: { code: 'validation_failed', issues } };
  }
  const hash = await clientKey(meta.ip);
  try {
    await assertRateLimit(sql, `lead:${hash}`, 5);
  } catch (err) {
    if (isRateLimited(err)) {
      return {
        ok: false,
        status: 429,
        error: { code: 'rate_limited', message: 'Too many requests. Try later.' },
      };
    }
    throw err;
  }

  let listingId: string | undefined;
  let listingName: string | undefined;
  if (input.listingSlug) {
    const listing = await getBySlug(sql, input.listingSlug);
    if (listing) {
      listingId = listing.id;
      listingName = listing.name;
    }
  }

  const lead: ReviewLead = {
    id: randomId('lead'),
    listingId,
    listingSlug: input.listingSlug,
    listingName,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    company: input.company?.trim() || undefined,
    message: input.message?.trim() || undefined,
    source: input.source ?? (input.listingSlug ? 'listing' : 'other'),
    createdAt: new Date().toISOString(),
    emailed: false,
  };

  const consentAt = new Date().toISOString();
  const deleteAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

  await sql.query(
    `INSERT INTO review_leads (
      id, listing_id, listing_slug, listing_name, name, email, company, message, source, emailed, client_hash, created_at,
      consent_at, consent_version, consent_text, delete_after
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,$10,$11::timestamptz,$12::timestamptz,$13,$14,$15::timestamptz)`,
    [
      lead.id,
      lead.listingId ?? null,
      lead.listingSlug ?? null,
      lead.listingName ?? null,
      lead.name,
      lead.email,
      lead.company ?? null,
      lead.message ?? null,
      lead.source,
      hash,
      lead.createdAt,
      consentAt,
      meta.consentVersion ?? 'privacy-consent-v1',
      meta.consentText ?? null,
      deleteAfter,
    ],
  );

  return { ok: true, lead };
}

export async function submitDispute(
  sql: Sql,
  input: { listingSlug?: string; name?: string; email?: string; message: string },
  meta: { ip?: string },
): Promise<{ ok: true; id: string } | { ok: false; status: number; error: unknown }> {
  const message = (input.message || '').trim();
  if (message.length < 8) {
    return { ok: false, status: 422, error: { code: 'validation_failed', message: 'message_required' } };
  }
  const hash = await clientKey(meta.ip);
  try {
    await assertRateLimit(sql, `dispute:${hash}`, 5);
  } catch (err) {
    if (isRateLimited(err)) return { ok: false, status: 429, error: { code: 'rate_limited' } };
    throw err;
  }
  let listingId: string | null = null;
  if (input.listingSlug) {
    const listing = await getBySlug(sql, input.listingSlug);
    listingId = listing?.id ?? null;
  }
  const id = randomId('dsp');
  await sql.query(
    `INSERT INTO listing_disputes (id, listing_id, listing_slug, name, email, message, client_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      id,
      listingId,
      input.listingSlug ?? null,
      input.name?.trim() || null,
      input.email?.trim().toLowerCase() || null,
      message,
      hash,
    ],
  );
  return { ok: true, id };
}

/** Delete review leads past delete_after (12-month retention). Store-only; no emails. */
export async function purgeExpiredReviewLeads(sql: Sql): Promise<number> {
  const { rowCount } = await sql.query(
    `DELETE FROM review_leads WHERE delete_after IS NOT NULL AND delete_after < NOW()`,
  );
  return rowCount ?? 0;
}

/**
 * Find an existing listing by normalized GitHub repo URL
 * (https://github.com/owner/repo), matching listings.github_url or listings.url.
 */
export async function findByGithubRepoUrl(
  sql: Sql,
  githubUrl: string,
): Promise<ListingRow | null> {
  const { normalizeGithubRepoUrl } = await import('@/domain/listings/importSources');
  const normalized = normalizeGithubRepoUrl(githubUrl);
  if (!normalized) return null;
  const like = `${normalized}%`;
  const { rows } = await sql.query<ListingRow>(
    `SELECT * FROM listings
     WHERE lower(coalesce(github_url, '')) LIKE $1
        OR lower(url) LIKE $1
        OR lower(replace(coalesce(github_url, ''), 'www.github.com', 'github.com')) LIKE $1
        OR lower(replace(url, 'www.github.com', 'github.com')) LIKE $1
     LIMIT 25`,
    [like],
  );
  for (const row of rows) {
    const g = normalizeGithubRepoUrl(row.github_url || undefined);
    const u = normalizeGithubRepoUrl(row.url);
    if (g === normalized || u === normalized) return row;
  }
  return null;
}

export async function upsertSeedListing(
  sql: Sql,
  input: ListingSubmission & { slug?: string },
  opts: { runChecks: boolean },
): Promise<Listing> {
  // Dedupe: importer provenance, then normalised URL, then GitHub repo when
  // the match is the same product (not a different monorepo package).
  let existingRow: ListingRow | undefined;
  if (input.importSource && input.importRef) {
    const byRef = await sql.query<ListingRow>(
      `SELECT * FROM listings WHERE import_source = $1 AND import_ref = $2 LIMIT 1`,
      [input.importSource, input.importRef],
    );
    existingRow = byRef.rows[0];
  }
  if (!existingRow) {
    const { normalizeListingUrlKey } = await import('@/domain/listings/importSources');
    const urlKey = normalizeListingUrlKey(input.url);
    const byUrl = await sql.query<ListingRow>('SELECT * FROM listings WHERE url = $1 LIMIT 1', [
      input.url,
    ]);
    existingRow = byUrl.rows[0];
    if (!existingRow) {
      const candidates = await sql.query<ListingRow>(
        `SELECT * FROM listings WHERE lower(url) LIKE $1 LIMIT 25`,
        [`%${urlKey.split('/')[0]}%`],
      );
      existingRow = candidates.rows.find((row) => normalizeListingUrlKey(row.url) === urlKey);
    }
  }
  if (!existingRow && input.githubUrl) {
    const repoHit = await findByGithubRepoUrl(sql, input.githubUrl);
    if (repoHit) {
      const sameRef =
        !input.importRef || !repoHit.import_ref || repoHit.import_ref === input.importRef;
      const { githubRepoSubpath } = await import('@/domain/listings/importSources');
      const incomingSub = githubRepoSubpath(input.url) || githubRepoSubpath(input.githubUrl);
      const storedSub = githubRepoSubpath(repoHit.url) || githubRepoSubpath(repoHit.github_url);
      const sameSub = !incomingSub || !storedSub || incomingSub === storedSub;
      if (sameRef && sameSub) existingRow = repoHit;
    }
  }
  const slug =
    existingRow?.slug || input.slug || nextSlug(input.name, await takenSlugs(sql));
  const existing = existingRow
    ? { rows: [existingRow] }
    : await sql.query<ListingRow>('SELECT * FROM listings WHERE slug = $1 LIMIT 1', [slug]);

  let listing: Listing;
  if (existing.rows[0]) {
    const prev = rowToListing(existing.rows[0]);
    // Never overwrite curated listings on re-import. Only fill blank optional
    // provenance fields and keep the stored trust report / submitted_by intact.
    const importSource = prev.importSource || input.importSource;
    const importRef = prev.importRef || input.importRef;
    const license = prev.license || input.license;
    listing = {
      ...prev,
      importSource,
      importRef,
      license,
      githubUrl: prev.githubUrl || input.githubUrl,
      mcpEndpoint: prev.mcpEndpoint || input.mcpEndpoint,
    };
    if (
      importSource !== prev.importSource ||
      importRef !== prev.importRef ||
      license !== prev.license ||
      listing.githubUrl !== prev.githubUrl ||
      listing.mcpEndpoint !== prev.mcpEndpoint
    ) {
      await sql.query(
        `UPDATE listings SET
          import_source = COALESCE(import_source, $2),
          import_ref = COALESCE(import_ref, $3),
          license = COALESCE(license, $4),
          github_url = COALESCE(github_url, $5),
          mcp_endpoint = COALESCE(mcp_endpoint, $6),
          updated_at = $7::timestamptz
         WHERE id = $1`,
        [
          prev.id,
          importSource ?? null,
          importRef ?? null,
          license ?? null,
          listing.githubUrl ?? null,
          listing.mcpEndpoint ?? null,
          new Date().toISOString(),
        ],
      );
    }
  } else {
    const id = randomId('lst');
    listing = buildListing(
      { ...input },
      { id, slug, status: 'published', submittedBy: 'seed' },
    );
    await sql.query(
      `INSERT INTO listings (
        id, slug, name, description, url, kind, categories, github_url, mcp_endpoint,
        logo_url, built_with, submitted_by, status, host, import_source, import_ref, license,
        created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7::text[],$8,$9,
        $10,$11::text[],$12,$13,$14,$15,$16,$17,
        $18::timestamptz,$19::timestamptz
      )`,
      [
        listing.id,
        listing.slug,
        listing.name,
        listing.description,
        listing.url,
        listing.kind,
        encodePgArray(listing.categories, 'text'),
        listing.githubUrl ?? null,
        listing.mcpEndpoint ?? null,
        null,
        encodePgArray(listing.builtWith, 'text'),
        listing.submittedBy,
        listing.status,
        listing.host,
        listing.importSource ?? null,
        listing.importRef ?? null,
        listing.license ?? null,
        listing.createdAt,
        listing.updatedAt,
      ],
    );
  }

  if (opts.runChecks) {
    listing.trust = await runAndStoreChecks(sql, listing);
  }
  return listing;
}
