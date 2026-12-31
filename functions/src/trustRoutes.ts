/**
 * Trust Index HTTP surface: JSON/Markdown APIs, SSR pages, sitemap, badge.
 */

import type { Request, Response } from 'express';
import { LISTING_CATEGORIES, type ListingSubmission, type ReviewLeadSubmission } from '@/domain/listings/types';
import { sortByTrustScore } from '@/domain/listings/mosaic';
import { listingSitemapEntries, renderSitemapXml } from '@/domain/listings/sitemap';
import { renderLlmsTxt } from '@/domain/listings/llmsTxt';
import { indexNowKey, isIndexNowKeyPath } from '@/domain/listings/indexNow';
import { createPgSql } from '@/db/pgClient';
import * as pgListings from '@/db/listingsRepo';
import {
  getListingBySlug,
  listBuiltWith,
  listByCategory,
  listPublished,
  recheckListing,
  submitListing,
  submitReviewLead,
} from './listingsStore';
import { layout } from './ssr/layout';
import {
  listingsMarkdown,
  renderAlternatives,
  renderBuiltWith,
  renderCategory,
  renderCategoryPermissionsPage,
  renderComparePage,
  renderHome,
  renderIsSafePage,
  renderListing,
  renderMethodology,
  renderNotFound,
  renderPermissionTagPage,
  renderPrivacy,
  renderSubmit,
  renderMcp,
  renderListingBadgeSvg,
} from './ssr/pages';
import {
  parseCategoryPermissionsPath,
  parseComparePath,
  parseIsSafePath,
  parsePermissionTagPath,
} from '@/domain/listings/scalePages';

/**
 * Prefer Hexdiv/local Postgres when DATABASE_URL is set; else legacy Firestore.
 * See docs/firebase-functions-path.md — Worker is the intended production path.
 */
function usePostgres(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

async function withSql<T>(fn: (sql: ReturnType<typeof createPgSql>) => Promise<T>): Promise<T> {
  const sql = createPgSql();
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

async function publishedListings(limit: number) {
  if (usePostgres()) return withSql((sql) => pgListings.listPublished(sql, limit));
  return listPublished(limit);
}

async function listingBySlug(slug: string) {
  if (usePostgres()) return withSql((sql) => pgListings.getBySlug(sql, slug));
  return getListingBySlug(slug);
}

async function categoryListings(category: string) {
  const listings = usePostgres()
    ? await withSql((sql) => pgListings.listByCategory(sql, category))
    : await listByCategory(category);
  return sortByTrustScore(listings);
}

async function doSubmitListing(
  input: ListingSubmission,
  meta: { ip?: string; userAgent?: string; runChecks?: boolean },
) {
  if (usePostgres()) return withSql((sql) => pgListings.submitListing(sql, input, meta));
  return submitListing(input, meta);
}

async function doRecheck(slug: string) {
  if (usePostgres()) return withSql((sql) => pgListings.recheckListing(sql, slug));
  return recheckListing(slug);
}

async function doReviewLead(
  input: ReviewLeadSubmission,
  meta: { ip?: string; userAgent?: string },
) {
  // Review leads must land in Postgres when available — never invent a second store.
  if (usePostgres()) return withSql((sql) => pgListings.submitReviewLead(sql, input, meta));
  return submitReviewLead(input, meta);
}

function originFrom(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'aiskimo.com';
  // Emulator / local
  if (host.includes('localhost') || host.includes('127.0.0.1')) {
    return `http://${host}`;
  }
  return `${proto}://${host}`;
}

function wantsHtml(req: Request): boolean {
  const accept = req.headers.accept || '';
  return accept.includes('text/html') || !accept.includes('application/json');
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  if (typeof req.body === 'string') {
    const raw = req.body.trim();
    if (!raw) return {};
    if (raw.startsWith('{')) {
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
    return Object.fromEntries(new URLSearchParams(raw));
  }
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  return {};
}

function formToSubmission(body: Record<string, unknown>): ListingSubmission {
  const categories =
    typeof body.categories === 'string'
      ? body.categories
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : Array.isArray(body.categories)
        ? (body.categories as string[])
        : [];
  const builtWith =
    typeof body.builtWith === 'string'
      ? body.builtWith
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : Array.isArray(body.builtWith)
        ? (body.builtWith as string[])
        : [];

  return {
    name: String(body.name ?? ''),
    description: String(body.description ?? ''),
    url: String(body.url ?? ''),
    kind: body.kind as ListingSubmission['kind'],
    categories,
    githubUrl: body.githubUrl ? String(body.githubUrl) : undefined,
    mcpEndpoint: body.mcpEndpoint ? String(body.mcpEndpoint) : undefined,
    builtWith,
    website: body.website ? String(body.website) : undefined,
    submittedBy: (body.submittedBy as ListingSubmission['submittedBy']) || 'human',
  };
}

function formToLead(body: Record<string, unknown>): ReviewLeadSubmission {
  return {
    name: String(body.name ?? ''),
    email: String(body.email ?? ''),
    // Design form uses name="url" for Tool URL; API historically used company.
    company: body.company
      ? String(body.company)
      : body.url
        ? String(body.url)
        : undefined,
    message: body.message ? String(body.message) : undefined,
    listingSlug: body.listingSlug ? String(body.listingSlug) : undefined,
    source: (body.source as ReviewLeadSubmission['source']) || undefined,
    website: body.website ? String(body.website) : undefined,
  };
}

/**
 * Returns true if the request was handled as a Trust Index route.
 */
export async function handleTrustRoute(req: Request, res: Response): Promise<boolean> {
  const origin = originFrom(req);
  const rawUrl = req.originalUrl || req.url || '/';
  const path = rawUrl.split('?')[0].replace(/\/$/, '') || '/';
  const method = (req.method || 'GET').toUpperCase();

  // ----- Machine endpoints -----
  if (method === 'GET' && isIndexNowKeyPath(path, indexNowKey(process.env.INDEXNOW_KEY))) {
    const key = indexNowKey(process.env.INDEXNOW_KEY);
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=86400');
    res.status(200).send(`${key}\n`);
    return true;
  }

  if (path === '/sitemap.xml' && method === 'GET') {
    const listings = await publishedListings(5000);
    const xml = renderSitemapXml(
      listingSitemapEntries(origin, listings, [...LISTING_CATEGORIES]),
    );
    res.set('Content-Type', 'application/xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(xml);
    return true;
  }

  if (path === '/llms.txt' && method === 'GET') {
    const listings = await publishedListings(500);
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(renderLlmsTxt(origin, listings));
    return true;
  }

  if (path === '/api/trust/listings.json' && method === 'GET') {
    const listings = await publishedListings(5000);
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).json({
      product: 'AIskimo',
      company: 'AI×CYBER',
      companyUrl: 'https://aixcyber.com',
      methodology: `${origin}/methodology`,
      count: listings.length,
      listings,
    });
    return true;
  }

  if (path === '/api/trust/listings.md' && method === 'GET') {
    const listings = await publishedListings(5000);
    res.set('Content-Type', 'text/markdown; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).send(listingsMarkdown(origin, listings));
    return true;
  }

  if (path === '/api/trust/listings' && method === 'POST') {
    const body = await readBody(req);
    const isForm = (req.headers['content-type'] || '').includes('application/x-www-form-urlencoded');
    const result = await doSubmitListing(formToSubmission(body), {
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string | undefined,
      runChecks: true,
    });
    if (!result.ok) {
      if (isForm && wantsHtml(req)) {
        res.status(result.status).send(
          layout({
            title: 'Submission failed · AIskimo',
            description: 'Listing could not be submitted',
            path: '/submit',
            origin,
            body: `<section class="hero"><h1>Submission failed</h1><pre class="evidence">${escapeMsg(JSON.stringify(result.error, null, 2))}</pre><a class="btn btn-primary" href="/submit">Try again</a></section>`,
          }),
        );
        return true;
      }
      res.status(result.status).json({ error: result.error });
      return true;
    }
    if (isForm) {
      res.redirect(303, `/l/${result.listing.slug}`);
      return true;
    }
    res.status(201).json({ listing: result.listing });
    return true;
  }

  const recheckMatch = path.match(/^\/api\/trust\/listings\/([^/]+)\/recheck$/);
  if (recheckMatch && method === 'POST') {
    const result = await doRecheck(decodeURIComponent(recheckMatch[1]));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return true;
    }
    res.status(200).json({ listing: result.listing, report: result.report });
    return true;
  }

  const listingApiMatch = path.match(/^\/api\/trust\/listings\/([^/]+)$/);
  if (listingApiMatch && method === 'GET') {
    const listing = await listingBySlug(decodeURIComponent(listingApiMatch[1]));
    if (!listing) {
      res.status(404).json({ error: { code: 'not_found' } });
      return true;
    }
    res.set('Cache-Control', 'public, max-age=60');
    res.status(200).json({ listing });
    return true;
  }

  if (path === '/api/trust/review-leads' && method === 'POST') {
    const body = await readBody(req);
    const result = await doReviewLead(formToLead(body), {
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string | undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return true;
    }
    if ((req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')) {
      res.status(201).send(
        layoutSimple(
          origin,
          'Request received',
          `<section class="hero"><h1>Thanks</h1><p class="lede">We'll follow up by email from hello@aixcyber.com. No automated emails are sent.</p><a class="btn btn-primary" href="/">Back to AIskimo</a></section>`,
        ),
      );
      return true;
    }
    res.status(201).json({
      ok: true,
      leadId: result.lead.id,
      emailed: false,
      message: "We'll follow up by email from hello@aixcyber.com. No automated emails are sent.",
    });
    return true;
  }

  // ----- Badge -----
  const badgeMatch = path.match(/^\/badge\/([^/]+)\.svg$/);
  if (badgeMatch && method === 'GET') {
    const listing = await listingBySlug(decodeURIComponent(badgeMatch[1]));
    res.set('Content-Type', 'image/svg+xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=3600');
    res.set('Access-Control-Allow-Origin', '*');
    res.status(200).send(`${renderListingBadgeSvg(listing, origin)}\n`);
    return true;
  }

  // ----- SSR pages -----
  if (method !== 'GET' && method !== 'HEAD') return false;

  if (path === '/' || path === '/index.html') {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    let listings = await publishedListings(500);
    if (q) {
      if (usePostgres()) {
        listings = await withSql((sql) => pgListings.searchPublished(sql, q, 200));
      } else {
        const needle = q.toLowerCase();
        listings = listings.filter(
          (l) =>
            l.name.toLowerCase().includes(needle) ||
            l.description.toLowerCase().includes(needle) ||
            l.categories.some((c) => c.toLowerCase().includes(needle)),
        );
      }
    }
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', q ? 'no-store' : 'public, max-age=60');
    if (q) res.set('X-Robots-Tag', 'noindex, follow');
    res.status(200).send(renderHome(origin, listings, { query: q, noindex: Boolean(q) }));
    return true;
  }

  if (path === '/methodology') {
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(renderMethodology(origin));
    return true;
  }

  if (path === '/privacy') {
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(renderPrivacy(origin));
    return true;
  }

  if (path === '/submit') {
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(renderSubmit(origin));
    return true;
  }

  if (path === '/mcp') {
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(renderMcp(origin));
    return true;
  }

  const isSafeSlug = parseIsSafePath(path);
  if (isSafeSlug) {
    const listing = await listingBySlug(isSafeSlug);
    if (!listing) {
      res.status(404).send(renderNotFound(origin, path));
      return true;
    }
    // Full catalogue so compare links match the allowed-pair gate.
    const pool = await publishedListings(50_000);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).send(renderIsSafePage(origin, listing, pool));
    return true;
  }

  const compareSlugs = parseComparePath(path);
  if (compareSlugs) {
    const left = await listingBySlug(compareSlugs.a);
    const right = await listingBySlug(compareSlugs.b);
    if (!left || !right) {
      res.status(404).send(renderNotFound(origin, path));
      return true;
    }
    const pool = await publishedListings(50_000);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).send(renderComparePage(origin, left, right, pool));
    return true;
  }

  const permTag = parsePermissionTagPath(path);
  if (permTag) {
    // No soft catalogue cap — Firebase path is legacy; prefer Cloudflare Worker.
    const pool = await publishedListings(50_000);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(
      renderPermissionTagPage(origin, permTag.tag, pool, { page: permTag.page }),
    );
    return true;
  }

  const catPerm = parseCategoryPermissionsPath(path);
  if (catPerm) {
    const pool = await publishedListings(50_000);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(
      renderCategoryPermissionsPage(origin, catPerm.category, pool, {
        page: catPerm.page,
      }),
    );
    return true;
  }

  const listingMatch = path.match(/^\/l\/([^/]+)$/);
  if (listingMatch) {
    const listing = await listingBySlug(decodeURIComponent(listingMatch[1]));
    if (!listing) {
      res.status(404).send(renderNotFound(origin, path));
      return true;
    }
    const pool = await publishedListings(500);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=60');
    res.status(200).send(renderListing(origin, listing, pool));
    return true;
  }

  const altMatch = path.match(/^\/alternatives\/([^/]+)$/);
  if (altMatch) {
    const listing = await listingBySlug(decodeURIComponent(altMatch[1]));
    if (!listing) {
      res.status(404).send(renderNotFound(origin, path));
      return true;
    }
    const pool = await publishedListings(500);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).send(renderAlternatives(origin, listing, pool));
    return true;
  }

  const catMatch = path.match(/^\/category\/([^/]+)$/);
  if (catMatch) {
    const category = decodeURIComponent(catMatch[1]);
    const listings = await categoryListings(category);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).send(renderCategory(origin, category, listings));
    return true;
  }

  const builtMatch = path.match(/^\/built-with\/([^/]+)$/);
  if (builtMatch) {
    const tool = decodeURIComponent(builtMatch[1]);
    const pool = await listBuiltWith(tool);
    // Also search denormalised field via full list if index empty
    const listings = pool.length ? pool : (await listPublished(500)).filter((l) =>
      l.builtWith.map((b) => b.toLowerCase()).includes(tool.toLowerCase()),
    );
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).send(renderBuiltWith(origin, tool, listings));
    return true;
  }

  return false;
}

function escapeMsg(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function layoutSimple(origin: string, title: string, body: string): string {
  return layout({
    title: `${title} · Aiskimo`,
    description: title,
    path: '/review-thanks',
    origin,
    body,
    active: 'home',
  });
}
