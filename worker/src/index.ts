/**
 * Cloudflare Worker — Aiskimo Trust Index SSR + API against Hexdiv Postgres.
 *
 * Connection (pick one; secrets only via wrangler / Hyperdrive — never commit):
 *  1. Hyperdrive binding `HYPERDRIVE` → Hexdiv `postgresql://…@db.hexdiv.com:6432/…?sslmode=require`
 *  2. `DATABASE_URL` var/secret for local `wrangler dev`
 *
 * Legacy Firebase agent API is optionally proxied when FUNCTIONS_ORIGIN is set.
 * Visual language: existing Aiskimo design system (src/ssr + src/theme/tokens).
 */

import postgres from 'postgres';
import { LISTING_CATEGORIES, type ListingSubmission, type ReviewLeadSubmission } from '../../src/domain/listings/types';
import { listingSitemapEntries, renderSitemapXml } from '../../src/domain/listings/sitemap';
import { renderLlmsTxt } from '../../src/domain/listings/llmsTxt';
import {
  getBySlug,
  listByCategory,
  listPublished,
  recheckListing,
  submitListing,
  submitReviewLead,
} from '../../src/db/listingsRepo';
import type { Sql } from '../../src/db/sql';
import {
  listingsMarkdown,
  renderAlternatives,
  renderBadgeSvg,
  renderBuiltWith,
  renderCategory,
  renderHome,
  renderListing,
  renderMethodology,
  renderNotFound,
  renderPrivacy,
  renderSubmit,
} from '../../src/ssr/pages';

export interface Env {
  ASSETS: Fetcher;
  HYPERDRIVE?: { connectionString: string };
  DATABASE_URL?: string;
  PUBLIC_ORIGIN: string;
  /** Optional legacy Firebase Functions base for /api/agents/* */
  FUNCTIONS_ORIGIN?: string;
}

function createSql(env: Env): Sql & { end?: () => Promise<void> } {
  const connectionString = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Set HYPERDRIVE or DATABASE_URL (Hexdiv Postgres TLS URL).');
  }
  const sql = postgres(connectionString, {
    max: 5,
    fetch_types: false,
    ssl: 'require',
  });
  return {
    async query<T>(text: string, params: unknown[] = []) {
      // postgres.js wants tagged templates; use unsafe for $1-style shared repo SQL
      const rows = (await sql.unsafe(text, params as never[])) as unknown as T[];
      return { rows, rowCount: rows.length };
    },
    async end() {
      await sql.end({ timeout: 2 });
    },
  };
}

function publicOrigin(req: Request, env: Env): string {
  const url = new URL(req.url);
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    return `${url.protocol}//${url.host}`;
  }
  return (env.PUBLIC_ORIGIN || 'https://aiskimo.com').replace(/\/$/, '');
}

function html(body: string, status = 200, cacheSeconds = 60): Response {
  return new Response(body, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': `public, max-age=${cacheSeconds}`,
    },
  });
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    return (await req.json()) as Record<string, unknown>;
  }
  if (ct.includes('application/x-www-form-urlencoded')) {
    const text = await req.text();
    return Object.fromEntries(new URLSearchParams(text));
  }
  return {};
}

function toSubmission(body: Record<string, unknown>): ListingSubmission {
  const categories =
    typeof body.categories === 'string'
      ? body.categories.split(',').map((s) => s.trim()).filter(Boolean)
      : Array.isArray(body.categories)
        ? (body.categories as string[])
        : [];
  const builtWith =
    typeof body.builtWith === 'string'
      ? body.builtWith.split(',').map((s) => s.trim()).filter(Boolean)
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

function toLead(body: Record<string, unknown>): ReviewLeadSubmission {
  return {
    name: String(body.name ?? ''),
    email: String(body.email ?? ''),
    company: body.company ? String(body.company) : undefined,
    message: body.message ? String(body.message) : undefined,
    listingSlug: body.listingSlug ? String(body.listingSlug) : undefined,
    source: body.source as ReviewLeadSubmission['source'],
    website: body.website ? String(body.website) : undefined,
  };
}

async function proxyFunctions(req: Request, env: Env, path: string): Promise<Response> {
  if (!env.FUNCTIONS_ORIGIN) {
    return new Response(JSON.stringify({ error: { code: 'not_found', message: 'Legacy Functions origin not configured.' } }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  }
  const url = new URL(req.url);
  const target = `${env.FUNCTIONS_ORIGIN.replace(/\/$/, '')}${path}${url.search}`;
  const headers = new Headers(req.headers);
  headers.delete('host');
  const init: RequestInit = { method: req.method, headers, redirect: 'manual' };
  if (req.method !== 'GET' && req.method !== 'HEAD') init.body = await req.arrayBuffer();
  const res = await fetch(target, init);
  return new Response(res.body, { status: res.status, headers: res.headers });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/$/, '') || '/';
    const method = req.method.toUpperCase();
    const pub = publicOrigin(req, env);

    // Legacy agent API → Firebase Functions (until cutover)
    if (path.startsWith('/api/agents') || path.startsWith('/api/admin') || path.startsWith('/api/metrics')) {
      return proxyFunctions(req, env, path);
    }

    let sql: ReturnType<typeof createSql> | null = null;
    try {
      // Trust machine + HTML routes need Postgres
      const needsDb =
        path.startsWith('/api/trust') ||
        path === '/' ||
        path === '/methodology' ||
        path === '/privacy' ||
        path === '/submit' ||
        path === '/sitemap.xml' ||
        path === '/llms.txt' ||
        path.startsWith('/l/') ||
        path.startsWith('/alternatives/') ||
        path.startsWith('/category/') ||
        path.startsWith('/built-with/') ||
        path.startsWith('/badge/');

      if (needsDb) sql = createSql(env);

      if (path === '/api/trust/listings.json' && method === 'GET') {
        const listings = await listPublished(sql!, 5000);
        return Response.json(
          {
            product: 'Aiskimo',
            company: 'AI×CYBER',
            companyUrl: 'https://aixcyber.com',
            methodology: `${pub}/methodology`,
            count: listings.length,
            listings,
          },
          { headers: { 'cache-control': 'public, max-age=120' } },
        );
      }

      if (path === '/api/trust/listings.md' && method === 'GET') {
        const listings = await listPublished(sql!, 5000);
        return new Response(listingsMarkdown(pub, listings), {
          headers: { 'content-type': 'text/markdown; charset=utf-8' },
        });
      }

      if (path === '/api/trust/listings' && method === 'POST') {
        const body = await readJson(req);
        const result = await submitListing(sql!, toSubmission(body), {
          ip: req.headers.get('cf-connecting-ip') ?? undefined,
          userAgent: req.headers.get('user-agent') ?? undefined,
          runChecks: true,
        });
        const isForm = (req.headers.get('content-type') || '').includes(
          'application/x-www-form-urlencoded',
        );
        if (!result.ok) {
          return isForm
            ? html(
                renderNotFound(pub, '/submit').replace('Not found', 'Submission failed'),
                result.status,
              )
            : Response.json({ error: result.error }, { status: result.status });
        }
        if (isForm) {
          return Response.redirect(`${pub}/l/${result.listing.slug}`, 303);
        }
        return Response.json({ listing: result.listing }, { status: 201 });
      }

      const recheck = path.match(/^\/api\/trust\/listings\/([^/]+)\/recheck$/);
      if (recheck && method === 'POST') {
        const result = await recheckListing(sql!, decodeURIComponent(recheck[1]));
        if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
        return Response.json({ listing: result.listing, report: result.report });
      }

      const listingApi = path.match(/^\/api\/trust\/listings\/([^/]+)$/);
      if (listingApi && method === 'GET') {
        const listing = await getBySlug(sql!, decodeURIComponent(listingApi[1]));
        if (!listing) return Response.json({ error: { code: 'not_found' } }, { status: 404 });
        return Response.json({ listing }, { headers: { 'cache-control': 'public, max-age=60' } });
      }

      if (path === '/api/trust/review-leads' && method === 'POST') {
        const body = await readJson(req);
        const result = await submitReviewLead(sql!, toLead(body), {
          ip: req.headers.get('cf-connecting-ip') ?? undefined,
          userAgent: req.headers.get('user-agent') ?? undefined,
        });
        if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
        return Response.json({
          ok: true,
          leadId: result.lead.id,
          emailed: false,
          message: 'Stored for AI×CYBER follow-up. No email sent.',
        }, { status: 201 });
      }

      if (path === '/sitemap.xml' && method === 'GET') {
        const listings = await listPublished(sql!, 5000);
        return new Response(
          renderSitemapXml(listingSitemapEntries(pub, listings, [...LISTING_CATEGORIES])),
          {
            headers: {
              'content-type': 'application/xml; charset=utf-8',
              'cache-control': 'public, max-age=300',
            },
          },
        );
      }

      if (path === '/llms.txt' && method === 'GET') {
        const listings = await listPublished(sql!, 500);
        return new Response(renderLlmsTxt(pub, listings), {
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'public, max-age=300',
          },
        });
      }

      const badge = path.match(/^\/badge\/([^/]+)\.svg$/);
      if (badge && method === 'GET') {
        const listing = await getBySlug(sql!, decodeURIComponent(badge[1]));
        if (!listing) return new Response('Not found', { status: 404 });
        return new Response(
          `${renderBadgeSvg(listing)}\n<!-- ${pub}/l/${listing.slug} · Security checked by AIskimo · AI×CYBER -->`,
          {
            headers: {
              'content-type': 'image/svg+xml; charset=utf-8',
              'cache-control': 'public, max-age=300',
              'access-control-allow-origin': '*',
            },
          },
        );
      }

      if (method === 'GET' || method === 'HEAD') {
        if (path === '/') return html(renderHome(pub, await listPublished(sql!, 500)));
        if (path === '/methodology') return html(renderMethodology(pub), 200, 300);
        if (path === '/privacy') return html(renderPrivacy(pub), 200, 300);
        if (path === '/submit') return html(renderSubmit(pub), 200, 300);

        const listingMatch = path.match(/^\/l\/([^/]+)$/);
        if (listingMatch) {
          const listing = await getBySlug(sql!, decodeURIComponent(listingMatch[1]));
          if (!listing) return html(renderNotFound(pub, path), 404);
          return html(renderListing(pub, listing, await listPublished(sql!, 500)));
        }

        const altMatch = path.match(/^\/alternatives\/([^/]+)$/);
        if (altMatch) {
          const listing = await getBySlug(sql!, decodeURIComponent(altMatch[1]));
          if (!listing) return html(renderNotFound(pub, path), 404);
          return html(renderAlternatives(pub, listing, await listPublished(sql!, 500)), 200, 120);
        }

        const catMatch = path.match(/^\/category\/([^/]+)$/);
        if (catMatch) {
          const category = decodeURIComponent(catMatch[1]);
          return html(renderCategory(pub, category, await listByCategory(sql!, category)), 200, 120);
        }

        const builtMatch = path.match(/^\/built-with\/([^/]+)$/);
        if (builtMatch) {
          const tool = decodeURIComponent(builtMatch[1]);
          const listings = (await listPublished(sql!, 500)).filter((l) =>
            l.builtWith.map((b) => b.toLowerCase()).includes(tool.toLowerCase()),
          );
          return html(renderBuiltWith(pub, tool, listings), 200, 120);
        }
      }

      return env.ASSETS.fetch(req);
    } catch (err) {
      console.error(err);
      return Response.json(
        { error: { code: 'conflict', message: 'Trust Index request failed.' } },
        { status: 500 },
      );
    } finally {
      if (sql?.end) await sql.end().catch(() => undefined);
    }
  },
};
