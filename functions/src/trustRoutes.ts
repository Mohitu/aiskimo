/**
 * Trust Index HTTP surface: JSON/Markdown APIs, SSR pages, sitemap, badge.
 */

import type { Request, Response } from 'express';
import { LISTING_CATEGORIES, type ListingSubmission, type ReviewLeadSubmission } from '@/domain/listings/types';
import { listingSitemapEntries, renderSitemapXml } from '@/domain/listings/sitemap';
import { renderLlmsTxt } from '@/domain/listings/llmsTxt';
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
  renderHome,
  renderListing,
  renderMethodology,
  renderNotFound,
  renderSubmit,
  renderBadgeSvg,
} from './ssr/pages';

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
    company: body.company ? String(body.company) : undefined,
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
  if (path === '/sitemap.xml' && method === 'GET') {
    const listings = await listPublished(5000);
    const xml = renderSitemapXml(
      listingSitemapEntries(origin, listings, [...LISTING_CATEGORIES]),
    );
    res.set('Content-Type', 'application/xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(xml);
    return true;
  }

  if (path === '/llms.txt' && method === 'GET') {
    const listings = await listPublished(500);
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(renderLlmsTxt(origin, listings));
    return true;
  }

  if (path === '/api/trust/listings.json' && method === 'GET') {
    const listings = await listPublished(5000);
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
    const listings = await listPublished(5000);
    res.set('Content-Type', 'text/markdown; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).send(listingsMarkdown(origin, listings));
    return true;
  }

  if (path === '/api/trust/listings' && method === 'POST') {
    const body = await readBody(req);
    const isForm = (req.headers['content-type'] || '').includes('application/x-www-form-urlencoded');
    const result = await submitListing(formToSubmission(body), {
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
    const result = await recheckListing(decodeURIComponent(recheckMatch[1]));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return true;
    }
    res.status(200).json({ listing: result.listing, report: result.report });
    return true;
  }

  const listingApiMatch = path.match(/^\/api\/trust\/listings\/([^/]+)$/);
  if (listingApiMatch && method === 'GET') {
    const listing = await getListingBySlug(decodeURIComponent(listingApiMatch[1]));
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
    const result = await submitReviewLead(formToLead(body), {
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
          `<section class="hero"><h1>Thanks</h1><p class="lede">Your deeper-review request was stored for AI×CYBER follow-up. No email was sent by this app.</p><a class="btn btn-primary" href="/">Back to AIskimo</a></section>`,
        ),
      );
      return true;
    }
    res.status(201).json({
      ok: true,
      leadId: result.lead.id,
      emailed: false,
      message: 'Stored for AI×CYBER follow-up. No email sent.',
    });
    return true;
  }

  // ----- Badge -----
  const badgeMatch = path.match(/^\/badge\/([^/]+)\.svg$/);
  if (badgeMatch && method === 'GET') {
    const listing = await getListingBySlug(decodeURIComponent(badgeMatch[1]));
    if (!listing) {
      res.status(404).send('Not found');
      return true;
    }
    res.set('Content-Type', 'image/svg+xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    // Soft link-back comment for humans reading source
    res.status(200).send(
      renderBadgeSvg(listing) +
        `\n<!-- https://aiskimo.com/l/${listing.slug} · Security checked by AIskimo · AI×CYBER -->`,
    );
    return true;
  }

  // ----- SSR pages -----
  if (method !== 'GET' && method !== 'HEAD') return false;

  if (path === '/' || path === '/index.html') {
    const listings = await listPublished(500);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=60');
    res.status(200).send(renderHome(origin, listings));
    return true;
  }

  if (path === '/methodology') {
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(renderMethodology(origin));
    return true;
  }

  if (path === '/submit') {
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).send(renderSubmit(origin));
    return true;
  }

  const listingMatch = path.match(/^\/l\/([^/]+)$/);
  if (listingMatch) {
    const listing = await getListingBySlug(decodeURIComponent(listingMatch[1]));
    if (!listing) {
      res.status(404).send(renderNotFound(origin, path));
      return true;
    }
    const pool = await listPublished(500);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=60');
    res.status(200).send(renderListing(origin, listing, pool));
    return true;
  }

  const altMatch = path.match(/^\/alternatives\/([^/]+)$/);
  if (altMatch) {
    const listing = await getListingBySlug(decodeURIComponent(altMatch[1]));
    if (!listing) {
      res.status(404).send(renderNotFound(origin, path));
      return true;
    }
    const pool = await listPublished(500);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=120');
    res.status(200).send(renderAlternatives(origin, listing, pool));
    return true;
  }

  const catMatch = path.match(/^\/category\/([^/]+)$/);
  if (catMatch) {
    const category = decodeURIComponent(catMatch[1]);
    const listings = await listByCategory(category);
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
    title: `${title} · AIskimo`,
    description: title,
    path: '/review-thanks',
    origin,
    body,
  });
}
