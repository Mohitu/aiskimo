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
import type { DualTrustReport } from '@/domain/trust/types';
import { randomId, sha256Hex } from './crypto';
import type { Sql } from './sql';
import { rowToListing, type ListingRow } from './types';

async function clientKey(ip?: string, ua?: string): Promise<string> {
  return (await sha256Hex(`${ip ?? 'unknown'}|${ua ?? ''}`)).slice(0, 32);
}

async function loadReport(sql: Sql, scanId: string | null): Promise<DualTrustReport | undefined> {
  if (!scanId) return undefined;
  const { rows } = await sql.query<{ report: DualTrustReport }>(
    'SELECT report FROM trust_scans WHERE id = $1',
    [scanId],
  );
  return rows[0]?.report;
}

export async function listPublished(sql: Sql, limit = 500): Promise<Listing[]> {
  const { rows } = await sql.query<ListingRow>(
    `SELECT * FROM listings
     WHERE status = 'published'
     ORDER BY updated_at DESC
     LIMIT $1`,
    [limit],
  );
  const out: Listing[] = [];
  for (const row of rows) {
    out.push(rowToListing(row, await loadReport(sql, row.latest_scan_id)));
  }
  return out;
}

export async function getBySlug(sql: Sql, slug: string): Promise<Listing | null> {
  const { rows } = await sql.query<ListingRow>('SELECT * FROM listings WHERE slug = $1 LIMIT 1', [
    slug,
  ]);
  if (!rows[0]) return null;
  return rowToListing(rows[0], await loadReport(sql, rows[0].latest_scan_id));
}

export async function listByCategory(sql: Sql, category: string, limit = 200): Promise<Listing[]> {
  const { rows } = await sql.query<ListingRow>(
    `SELECT * FROM listings
     WHERE status = 'published' AND $1 = ANY(categories)
     ORDER BY security_score DESC NULLS LAST, updated_at DESC
     LIMIT $2`,
    [category, limit],
  );
  return Promise.all(
    rows.map(async (row) => rowToListing(row, await loadReport(sql, row.latest_scan_id))),
  );
}

async function takenSlugs(sql: Sql): Promise<Set<string>> {
  const { rows } = await sql.query<{ slug: string }>('SELECT slug FROM listings');
  return new Set(rows.map((r) => r.slug));
}

async function assertRateLimit(sql: Sql, key: string, maxPerHour: number): Promise<void> {
  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;
  const { rows } = await sql.query<{ stamps: Array<number | string> }>(
    'SELECT stamps FROM submit_rate_limits WHERE key = $1',
    [key],
  );
  const recent = (rows[0]?.stamps ?? []).map(Number).filter((t) => t > hourAgo);
  if (recent.length >= maxPerHour) throw new Error('rate_limited');
  recent.push(now);
  await sql.query(
    `INSERT INTO submit_rate_limits (key, stamps, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET stamps = EXCLUDED.stamps, updated_at = NOW()`,
    [key, recent],
  );
}

export async function storeScan(
  sql: Sql,
  listing: Listing,
  report: DualTrustReport,
): Promise<string> {
  const scanId = randomId('chk');
  await sql.query(
    `INSERT INTO trust_scans (
      id, listing_id, checked_at, version,
      security_score, trust_score,
      security_points, security_max_points, trust_points, trust_max_points,
      security_band, trust_band, security_summary, trust_summary,
      limitations, methodology_path, report
    ) VALUES (
      $1,$2,$3,$4,
      $5,$6,
      $7,$8,$9,$10,
      $11,$12,$13,$14,
      $15::jsonb,$16,$17::jsonb
    )`,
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
      JSON.stringify(report.limitations),
      report.methodologyPath,
      JSON.stringify(report),
    ],
  );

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
        JSON.stringify(c.evidence),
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
      last_checked_at = $4,
      latest_scan_id = $5,
      updated_at = $4
     WHERE id = $1`,
    [listing.id, report.security.score, report.trust.score, report.checkedAt, scanId],
  );

  return scanId;
}

export async function runAndStoreChecks(sql: Sql, listing: Listing): Promise<DualTrustReport> {
  const report = await runTrustChecks(
    {
      url: listing.url,
      kind: listing.kind,
      githubUrl: listing.githubUrl,
      mcpEndpoint: listing.mcpEndpoint,
      name: listing.name,
    },
    { fetch },
  );
  await storeScan(sql, listing, report);
  return report;
}

export async function submitListing(
  sql: Sql,
  input: ListingSubmission,
  meta: { ip?: string; userAgent?: string; runChecks?: boolean },
): Promise<{ ok: true; listing: Listing } | { ok: false; status: number; error: unknown }> {
  const issues = validateSubmission(input);
  if (issues.length) {
    return { ok: false, status: 422, error: { code: 'validation_failed', issues } };
  }

  const hash = await clientKey(meta.ip, meta.userAgent);
  try {
    await assertRateLimit(sql, hash, 10);
  } catch {
    return {
      ok: false,
      status: 429,
      error: { code: 'rate_limited', message: 'Too many submissions from this client. Try later.' },
    };
  }

  const existing = await sql.query<ListingRow>('SELECT * FROM listings WHERE url = $1 LIMIT 1', [
    input.url.trim(),
  ]);
  if (existing.rows[0]) {
    return {
      ok: false,
      status: 409,
      error: {
        code: 'duplicate',
        listing: rowToListing(
          existing.rows[0],
          await loadReport(sql, existing.rows[0].latest_scan_id),
        ),
      },
    };
  }

  const slug = nextSlug(input.name, await takenSlugs(sql));
  const id = randomId('lst');
  const listing = buildListing(input, { id, slug });

  await sql.query(
    `INSERT INTO listings (
      id, slug, name, description, url, kind, categories, github_url, mcp_endpoint,
      logo_url, built_with, submitted_by, status, host, created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,
      $10,$11,$12,$13,$14,$15,$16
    )`,
    [
      listing.id,
      listing.slug,
      listing.name,
      listing.description,
      listing.url,
      listing.kind,
      listing.categories,
      listing.githubUrl ?? null,
      listing.mcpEndpoint ?? null,
      listing.logoUrl ?? null,
      listing.builtWith,
      listing.submittedBy,
      listing.status,
      listing.host,
      listing.createdAt,
      listing.updatedAt,
    ],
  );

  await sql.query(
    `INSERT INTO listing_submissions (id, payload, client_hash, status, listing_id)
     VALUES ($1,$2::jsonb,$3,'accepted',$4)`,
    [randomId('sub'), JSON.stringify(input), hash, listing.id],
  );

  if (meta.runChecks !== false) {
    try {
      listing.trust = await runAndStoreChecks(sql, listing);
    } catch (err) {
      console.error('trust check failed', err);
    }
  }

  return { ok: true, listing };
}

export async function recheckListing(
  sql: Sql,
  slug: string,
): Promise<
  { ok: true; listing: Listing; report: DualTrustReport } | { ok: false; status: number; error: unknown }
> {
  const listing = await getBySlug(sql, slug);
  if (!listing) return { ok: false, status: 404, error: { code: 'not_found' } };
  const report = await runAndStoreChecks(sql, listing);
  return { ok: true, listing: { ...listing, trust: report }, report };
}

export async function submitReviewLead(
  sql: Sql,
  input: ReviewLeadSubmission,
  meta: { ip?: string; userAgent?: string },
): Promise<{ ok: true; lead: ReviewLead } | { ok: false; status: number; error: unknown }> {
  const issues = validateReviewLead(input);
  if (issues.length) {
    return { ok: false, status: 422, error: { code: 'validation_failed', issues } };
  }
  const hash = await clientKey(meta.ip, meta.userAgent);
  try {
    await assertRateLimit(sql, `lead:${hash}`, 5);
  } catch {
    return {
      ok: false,
      status: 429,
      error: { code: 'rate_limited', message: 'Too many requests. Try later.' },
    };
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

  await sql.query(
    `INSERT INTO review_leads (
      id, listing_id, listing_slug, listing_name, name, email, company, message, source, emailed, client_hash, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,$10,$11)`,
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
    ],
  );

  return { ok: true, lead };
}

export async function upsertSeedListing(
  sql: Sql,
  input: ListingSubmission & { slug?: string },
  opts: { runChecks: boolean },
): Promise<Listing> {
  // Prefer match by URL so re-seeds and registry duplicates don't trip listings_url_unique.
  const byUrl = await sql.query<ListingRow>('SELECT * FROM listings WHERE url = $1 LIMIT 1', [
    input.url,
  ]);
  const slug =
    byUrl.rows[0]?.slug || input.slug || nextSlug(input.name, await takenSlugs(sql));
  const existing = byUrl.rows[0]
    ? byUrl
    : await sql.query<ListingRow>('SELECT * FROM listings WHERE slug = $1 LIMIT 1', [slug]);

  let listing: Listing;
  if (existing.rows[0]) {
    const prev = rowToListing(existing.rows[0]);
    listing = {
      ...buildListing({ ...input, submittedBy: 'seed' }, { id: prev.id, slug, now: prev.createdAt }),
      updatedAt: new Date().toISOString(),
      trust: prev.trust,
    };
    await sql.query(
      `UPDATE listings SET
        name=$2, description=$3, url=$4, kind=$5, categories=$6, github_url=$7,
        mcp_endpoint=$8, built_with=$9, host=$10, updated_at=$11, submitted_by='seed'
       WHERE id=$1`,
      [
        listing.id,
        listing.name,
        listing.description,
        listing.url,
        listing.kind,
        listing.categories,
        listing.githubUrl ?? null,
        listing.mcpEndpoint ?? null,
        listing.builtWith,
        listing.host,
        listing.updatedAt,
      ],
    );
  } else {
    const id = randomId('lst');
    listing = buildListing({ ...input, submittedBy: 'seed' }, { id, slug });
    await sql.query(
      `INSERT INTO listings (
        id, slug, name, description, url, kind, categories, github_url, mcp_endpoint,
        logo_url, built_with, submitted_by, status, host, created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,
        $10,$11,$12,$13,$14,$15,$16
      )`,
      [
        listing.id,
        listing.slug,
        listing.name,
        listing.description,
        listing.url,
        listing.kind,
        listing.categories,
        listing.githubUrl ?? null,
        listing.mcpEndpoint ?? null,
        null,
        listing.builtWith,
        listing.submittedBy,
        listing.status,
        listing.host,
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
