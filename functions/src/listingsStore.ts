/**
 * LEGACY — Firestore adapter for Trust Index listings.
 *
 * Production Trust Index data lives on Hexdiv Postgres (`src/db`, `db/migrations`).
 * This module remains so the Firebase Functions path keeps working until cutover.
 * Do not delete Firestore data; use `npm run migrate:firestore` to copy out.
 */

import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { createHash, randomBytes } from 'node:crypto';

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

export const LC = {
  listings: 'listings',
  trustChecks: 'trustChecks',
  reviewLeads: 'reviewLeads',
  submitRateLimits: 'submitRateLimits',
} as const;

function db(): Firestore {
  return getFirestore();
}

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString('hex')}`;
}

function clientKey(ip: string | undefined, ua: string | undefined): string {
  return createHash('sha256')
    .update(`${ip ?? 'unknown'}|${ua ?? ''}`)
    .digest('hex')
    .slice(0, 32);
}

export async function listPublished(limit = 500): Promise<Listing[]> {
  const snap = await db()
    .collection(LC.listings)
    .where('status', '==', 'published')
    .orderBy('updatedAt', 'desc')
    .limit(limit)
    .get();
  return snap.docs.map((d) => d.data() as Listing);
}

export async function getListingBySlug(slug: string): Promise<Listing | null> {
  const snap = await db().collection(LC.listings).where('slug', '==', slug).limit(1).get();
  if (snap.empty) return null;
  return snap.docs[0].data() as Listing;
}

export async function getListingById(id: string): Promise<Listing | null> {
  const doc = await db().collection(LC.listings).doc(id).get();
  return doc.exists ? (doc.data() as Listing) : null;
}

export async function listByCategory(category: string, limit = 200): Promise<Listing[]> {
  const snap = await db()
    .collection(LC.listings)
    .where('status', '==', 'published')
    .where('categories', 'array-contains', category)
    .limit(limit)
    .get();
  return snap.docs.map((d) => d.data() as Listing);
}

export async function listBuiltWith(tool: string, limit = 200): Promise<Listing[]> {
  const snap = await db()
    .collection(LC.listings)
    .where('status', '==', 'published')
    .where('builtWith', 'array-contains', tool.toLowerCase())
    .limit(limit)
    .get();
  return snap.docs.map((d) => d.data() as Listing);
}

async function takenSlugs(): Promise<Set<string>> {
  const snap = await db().collection(LC.listings).select('slug').get();
  return new Set(snap.docs.map((d) => (d.data() as { slug: string }).slug));
}

async function assertRateLimit(key: string, maxPerHour: number): Promise<boolean> {
  const ref = db().collection(LC.submitRateLimits).doc(key);
  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;
  await db().runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    const stamps: number[] = (doc.exists ? (doc.data()?.stamps as number[]) : []) ?? [];
    const recent = stamps.filter((t) => t > hourAgo);
    if (recent.length >= maxPerHour) {
      throw new Error('rate_limited');
    }
    recent.push(now);
    tx.set(ref, { stamps: recent, updatedAt: new Date().toISOString() }, { merge: true });
  });
  return true;
}

export async function runAndStoreChecks(listing: Listing): Promise<DualTrustReport> {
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

  const checkId = newId('chk');
  await db()
    .collection(LC.trustChecks)
    .doc(checkId)
    .set({
      id: checkId,
      listingId: listing.id,
      listingSlug: listing.slug,
      report,
      createdAt: report.checkedAt,
    });

  await db()
    .collection(LC.listings)
    .doc(listing.id)
    .set(
      {
        trust: report,
        updatedAt: report.checkedAt,
      },
      { merge: true },
    );

  return report;
}

export async function submitListing(
  input: ListingSubmission,
  meta: { ip?: string; userAgent?: string; runChecks?: boolean },
): Promise<{ ok: true; listing: Listing } | { ok: false; status: number; error: unknown }> {
  const issues = validateSubmission(input);
  if (issues.length) {
    return { ok: false, status: 422, error: { code: 'validation_failed', issues } };
  }

  try {
    await assertRateLimit(clientKey(meta.ip, meta.userAgent), 10);
  } catch {
    return {
      ok: false,
      status: 429,
      error: { code: 'rate_limited', message: 'Too many submissions from this client. Try later.' },
    };
  }

  // Dedupe by host+url
  const existing = await db()
    .collection(LC.listings)
    .where('url', '==', input.url.trim())
    .limit(1)
    .get();
  if (!existing.empty) {
    // Never leak pending (or any) listing fields to unauthenticated submitters.
    const listing = existing.docs[0].data() as Listing;
    return {
      ok: false,
      status: 409,
      error: {
        code: 'duplicate',
        message:
          listing.status === 'published'
            ? 'already listed'
            : 'already submitted, pending review',
      },
    };
  }

  const slug = nextSlug(input.name, await takenSlugs());
  const id = newId('lst');
  const listing = buildListing(input, { id, slug });

  await db().collection(LC.listings).doc(id).set(listing);

  if (meta.runChecks !== false) {
    try {
      listing.trust = await runAndStoreChecks(listing);
    } catch (err) {
      // Listing stays published; checks can be re-run.
      console.error('trust check failed', err);
    }
  }

  return { ok: true, listing };
}

export async function recheckListing(slug: string): Promise<
  { ok: true; listing: Listing; report: DualTrustReport } | { ok: false; status: number; error: unknown }
> {
  const listing = await getListingBySlug(slug);
  if (!listing) return { ok: false, status: 404, error: { code: 'not_found' } };
  const report = await runAndStoreChecks(listing);
  return { ok: true, listing: { ...listing, trust: report }, report };
}

export async function submitReviewLead(
  input: ReviewLeadSubmission,
  meta: { ip?: string; userAgent?: string },
): Promise<{ ok: true; lead: ReviewLead } | { ok: false; status: number; error: unknown }> {
  const issues = validateReviewLead(input);
  if (issues.length) {
    return { ok: false, status: 422, error: { code: 'validation_failed', issues } };
  }

  try {
    await assertRateLimit(`lead:${clientKey(meta.ip, meta.userAgent)}`, 5);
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
    const listing = await getListingBySlug(input.listingSlug);
    if (listing) {
      listingId = listing.id;
      listingName = listing.name;
    }
  }

  const lead: ReviewLead = {
    id: newId('lead'),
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

  await db().collection(LC.reviewLeads).doc(lead.id).set({
    ...lead,
    clientHash: clientKey(meta.ip, meta.userAgent),
    // FieldValue keeps a server timestamp alongside ISO for ops queries
    serverCreatedAt: FieldValue.serverTimestamp(),
  });

  return { ok: true, lead };
}

/** Upsert used by the seed script. */
export async function upsertSeedListing(
  input: ListingSubmission & { slug?: string },
  opts: { runChecks: boolean },
): Promise<Listing> {
  const slug = input.slug || nextSlug(input.name, await takenSlugs());
  const existing = await db().collection(LC.listings).where('slug', '==', slug).limit(1).get();
  let listing: Listing;
  if (!existing.empty) {
    const prev = existing.docs[0].data() as Listing;
    listing = {
      ...prev,
      ...buildListing(
        { ...input, submittedBy: 'seed' },
        { id: prev.id, slug, now: prev.createdAt },
      ),
      updatedAt: new Date().toISOString(),
      trust: prev.trust,
    };
    await db().collection(LC.listings).doc(prev.id).set(listing);
  } else {
    const id = newId('lst');
    listing = buildListing({ ...input, submittedBy: 'seed' }, { id, slug });
    await db().collection(LC.listings).doc(id).set(listing);
  }

  if (opts.runChecks) {
    listing.trust = await runAndStoreChecks(listing);
  }
  return listing;
}
