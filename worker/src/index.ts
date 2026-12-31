/**
 * Cloudflare Worker — AIskimo Trust Index SSR + API against Hexdiv Postgres.
 * Requires Wrangler 4+ (see worker/package.json).
 */

import postgres from 'postgres';
import { LISTING_CATEGORIES, type ListingSubmission, type ReviewLeadSubmission } from '../../src/domain/listings/types';
import {
  renderSitemapIndex,
  renderSitemapXml,
  sitemapByType,
} from '../../src/domain/listings/sitemap';
import { renderLlmsFullTxt, renderLlmsTxt } from '../../src/domain/listings/llmsTxt';
import { archiveRedirectFor, canonicalRedirect } from '../../src/domain/archive/redirects';
import { qualifiesForSecurityCheckedBadge } from '../../src/domain/trust/types';
import {
  getBySlug,
  listByCategory,
  listPublished,
  publishListing,
  purgeExpiredReviewLeads,
  recheckListing,
  rescanDueListings,
  searchPublished,
  submitDispute,
  submitListing,
  submitReviewLead,
} from '../../src/db/listingsRepo';
import { sha256Hex } from '../../src/db/crypto';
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
  renderAbout,
  renderArchive,
  renderMcp,
  renderPrivacy,
  renderScaffoldPage,
  renderSubmit,
  renderSuspendedBadgeSvg,
  renderTerms,
} from '../../src/ssr/pages';

export interface Env {
  ASSETS: Fetcher;
  HYPERDRIVE?: { connectionString: string };
  DATABASE_URL?: string;
  PUBLIC_ORIGIN: string;
  FUNCTIONS_ORIGIN?: string;
  /** Shared secret for POST recheck (optional; IP rate limit always applies). */
  RECHECK_TOKEN?: string;
  /** Moderator bearer token for publishing pending listings. */
  ADMIN_TOKEN?: string;
  /** Optional salt mixed into request-log IP hashes (defaults to PUBLIC_ORIGIN). */
  LOG_IP_SALT?: string;
  /** Cloudflare Web Analytics token — injected once per SSR HTML page. */
  CF_WEB_ANALYTICS_TOKEN?: string;
  AISKIMO_AE?: {
    writeDataPoint: (data: { blobs?: string[]; doubles?: number[]; indexes?: string[] }) => void;
  };
}

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'SAMEORIGIN',
  'permissions-policy': 'geolocation=(), microphone=(), camera=()',
};

function withSecurity(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function createSql(env: Env): Sql & { end?: () => Promise<void> } {
  const connectionString = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Set HYPERDRIVE or DATABASE_URL (Hexdiv Postgres TLS URL).');
  }
  const disableSsl = connectionString.includes('sslmode=disable');
  const sql = postgres(connectionString, {
    max: 5,
    // Workers: avoid OID type queries; decode arrays/jsonb in src/db/decode.ts
    fetch_types: false,
    ssl: disableSsl ? false : 'require',
  });
  return {
    async query<T>(text: string, params: unknown[] = []) {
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

function injectAnalytics(body: string, env: Env): string {
  const token = env.CF_WEB_ANALYTICS_TOKEN?.trim();
  if (!token) return body.replace('<!--cf-web-analytics-->', '');
  const tag = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}"}'></script>`;
  return body.replace('<!--cf-web-analytics-->', tag);
}

function html(body: string, env: Env, status = 200, cacheSeconds = 60): Response {
  return new Response(injectAnalytics(body, env), {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': `public, max-age=${cacheSeconds}`,
    },
  });
}

function classifyUa(ua: string): 'ai' | 'search' | 'bot' | 'human' {
  const u = ua.toLowerCase();
  if (/gptbot|claudebot|anthropic|perplexity|bytespider|ccbot|chatgpt|ai htt|cohere|meta-external/.test(u))
    return 'ai';
  if (/googlebot|bingbot|duckduckbot|yandex|baiduspider|applebot|slurp/.test(u)) return 'search';
  if (/bot|crawl|spider|slurp|wget|curl|python-requests|httpclient/.test(u)) return 'bot';
  return 'human';
}

async function hashIpForLog(env: Env, req: Request): Promise<string | undefined> {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
  if (!ip) return undefined;
  const salt = env.LOG_IP_SALT || env.PUBLIC_ORIGIN || 'aiskimo';
  return (await sha256Hex(`${salt}|${ip}`)).slice(0, 16);
}

async function logRequest(env: Env, req: Request, path: string, status: number, kind: string) {
  const ua = req.headers.get('user-agent') || '';
  const audience = classifyUa(ua);
  const ipHash = await hashIpForLog(env, req);
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    path,
    method: req.method,
    status,
    kind,
    audience,
    ipHash,
  });
  console.log(line);
  try {
    env.AISKIMO_AE?.writeDataPoint({
      blobs: [path, kind, audience, req.method, ipHash || ''],
      doubles: [status],
      indexes: [audience],
    });
  } catch {
    /* optional binding */
  }
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('application/json')) return (await req.json()) as Record<string, unknown>;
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
    // Ignore client submittedBy for authority — repo forces human/seed.
  };
}

function toLead(body: Record<string, unknown>): ReviewLeadSubmission & {
  consent?: string;
} {
  return {
    name: String(body.name ?? ''),
    email: String(body.email ?? ''),
    company: body.company ? String(body.company) : undefined,
    message: body.message ? String(body.message) : undefined,
    listingSlug: body.listingSlug ? String(body.listingSlug) : undefined,
    source: body.source as ReviewLeadSubmission['source'],
    website: body.website ? String(body.website) : undefined,
    consent: body.consent ? String(body.consent) : undefined,
  };
}

async function serveSpa(env: Env, req: Request): Promise<Response> {
  const asset = await env.ASSETS.fetch(req);
  if (asset.status !== 404) return asset;
  const index = await env.ASSETS.fetch(new URL('/index.html', req.url));
  return new Response(index.body, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' },
  });
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    const sql = createSql(env);
    try {
      const n = await purgeExpiredReviewLeads(sql);
      console.log(JSON.stringify({ ts: new Date().toISOString(), kind: 'lead_purge', deleted: n }));
      const rescans = await rescanDueListings(sql, { limit: 40, olderThanDays: 7 });
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          kind: 'scheduled_rescan',
          ...rescans,
        }),
      );
    } finally {
      if (sql.end) await sql.end().catch(() => undefined);
    }
  },

  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    let path = url.pathname;
    const method = req.method.toUpperCase();
    const pub = publicOrigin(req, env);

    // Canonical trailing-slash / uppercase
    const canon = canonicalRedirect(pub, path, url.search);
    if (canon && method === 'GET') {
      return withSecurity(Response.redirect(canon, 301));
    }
    path = path.replace(/\/$/, '') || '/';

    // Legacy agent API redirects / 405
    if (path.startsWith('/api/agents')) {
      const redir = archiveRedirectFor(method, path, url.search);
      if (redir.kind === 'method_not_allowed') {
        const res = new Response('Legacy writes are closed. The agent network is a read-only archive.', {
          status: 405,
          headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' },
        });
        await logRequest(env, req, path, 405, 'archive_write_blocked');
        return withSecurity(res);
      }
      if (redir.kind === 'redirect') {
        await logRequest(env, req, path, redir.status, 'archive_redirect');
        return withSecurity(Response.redirect(`${pub}${redir.location}`, redir.status));
      }
    }

    // SPA surfaces
    if (path === '/agents' || path.startsWith('/agents/') || path === '/admin' || path.startsWith('/admin/')) {
      const res = await serveSpa(env, req);
      await logRequest(env, req, path, res.status, 'spa');
      return withSecurity(res);
    }

    const page = (body: string, status = 200, cacheSeconds = 60) => html(body, env, status, cacheSeconds);

    let sql: ReturnType<typeof createSql> | null = null;
    try {
      const needsDb =
        path.startsWith('/api/trust') ||
        path.startsWith('/api/v1/archive') ||
        path === '/' ||
        path.startsWith('/methodology') ||
        path === '/privacy' ||
        path === '/terms' ||
        path === '/about' ||
        path === '/submit' ||
        path === '/mcp' ||
        path === '/sitemap.xml' ||
        path.startsWith('/sitemaps/') ||
        path === '/llms.txt' ||
        path === '/llms-full.txt' ||
        path.startsWith('/l/') ||
        path.startsWith('/tools/') ||
        path.startsWith('/alternatives/') ||
        path.startsWith('/category/') ||
        path.startsWith('/built-with/') ||
        path.startsWith('/badge/') ||
        path.startsWith('/archive') ||
        path === '/agent-security' ||
        path === '/security-skills' ||
        path === '/checked' ||
        path === '/threat-gauge' ||
        path === '/check' ||
        path.endsWith('.md') ||
        path.endsWith('.json');

      if (needsDb) sql = createSql(env);

      // ----- Trust API -----
      if (path === '/api/trust/listings.json' && method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const listings = q
          ? await searchPublished(sql!, q, 500)
          : await listPublished(sql!, 5000);
        const res = Response.json(
          {
            product: 'AIskimo',
            company: 'AI×CYBER',
            companyUrl: 'https://aixcyber.com',
            methodology: `${pub}/methodology`,
            query: q || undefined,
            count: listings.length,
            listings: listings.map((l) => ({
              ...l,
              trust: l.trust
                ? {
                    ...l.trust,
                    label: l.trust.label,
                    coverage: l.trust.coverage,
                    stale: l.trust.stale,
                  }
                : undefined,
            })),
          },
          { headers: { 'cache-control': 'public, max-age=120' } },
        );
        await logRequest(env, req, path, 200, 'api');
        return withSecurity(res);
      }

      if (path === '/api/trust/listings.md' && method === 'GET') {
        const listings = await listPublished(sql!, 5000);
        const res = new Response(listingsMarkdown(pub, listings), {
          headers: { 'content-type': 'text/markdown; charset=utf-8' },
        });
        await logRequest(env, req, path, 200, 'api');
        return withSecurity(res);
      }

      if (path === '/api/trust/check-before-install' && method === 'GET') {
        const target = url.searchParams.get('url') || url.searchParams.get('slug') || '';
        let listing = null as Awaited<ReturnType<typeof getBySlug>>;
        if (target.includes('://')) {
          const all = await listPublished(sql!, 5000);
          listing = all.find((l) => l.url === target) ?? null;
        } else if (target) {
          listing = await getBySlug(sql!, target);
        }
        // Only published, non-stale listings participate in pass/caution/block.
        if (listing && listing.status !== 'published') listing = null;
        const stale = Boolean(listing?.trust?.stale);
        const label = listing?.trust?.label;
        let verdict: 'block' | 'unknown' | 'caution' | 'pass' = 'unknown';
        if (!listing || !listing.trust || stale) verdict = 'unknown';
        else if (label === 'high_concern') verdict = 'block';
        else if (label === 'strong' || label === 'good') verdict = 'pass';
        else if (label === 'insufficient_evidence' || label === 'not_checked') verdict = 'unknown';
        else verdict = 'caution';
        const res = Response.json({
          verdict,
          stale,
          submissionStatus: listing?.status ?? 'not_listed',
          label: listing?.trust?.labelText,
          coverage: listing?.trust?.coverage,
          security: listing?.trust?.security.score ?? null,
          trust: listing?.trust?.trust.score ?? null,
          evidence: listing?.trust?.checks?.slice(0, 12) ?? [],
          listing: listing
            ? { slug: listing.slug, name: listing.name, url: listing.url }
            : null,
        });
        await logRequest(env, req, path, 200, 'api');
        return withSecurity(res);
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
          const res = isForm
            ? page(renderNotFound(pub, '/submit').replace('Not found', 'Submission failed'), result.status)
            : Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return withSecurity(res);
        }
        // Pending moderation — thank-you, not public listing redirect
        if (isForm) {
          const res = page(
            `<!doctype html><html><body style="font-family:Instrument Sans,system-ui;padding:2rem"><h1>Thanks</h1><p>Your listing was received and is pending review. Contact <a href="mailto:hello@aixcyber.com">hello@aixcyber.com</a>.</p><a href="/">Back</a></body></html>`,
            201,
          );
          await logRequest(env, req, path, 201, 'api');
          return withSecurity(res);
        }
        const res = Response.json(
          { listing: result.listing, status: result.listing.status },
          { status: 201 },
        );
        await logRequest(env, req, path, 201, 'api');
        return withSecurity(res);
      }

      const recheck = path.match(/^\/api\/trust\/listings\/([^/]+)\/recheck$/);
      if (recheck && method === 'POST') {
        const token = req.headers.get('x-aiskimo-recheck-token') || '';
        if (env.RECHECK_TOKEN && token !== env.RECHECK_TOKEN) {
          const res = Response.json({ error: { code: 'unauthorized' } }, { status: 401 });
          await logRequest(env, req, path, 401, 'api');
          return withSecurity(res);
        }
        const result = await recheckListing(sql!, decodeURIComponent(recheck[1]), {
          ip: req.headers.get('cf-connecting-ip') ?? undefined,
        });
        if (!result.ok) {
          const res = Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return withSecurity(res);
        }
        const res = Response.json({ listing: result.listing, report: result.report });
        await logRequest(env, req, path, 200, 'api');
        return withSecurity(res);
      }

      const listingApi = path.match(/^\/api\/trust\/listings\/([^/]+)$/);
      if (listingApi && method === 'GET') {
        const listing = await getBySlug(sql!, decodeURIComponent(listingApi[1]));
        if (!listing || listing.status !== 'published') {
          const res = Response.json({ error: { code: 'not_found' } }, { status: 404 });
          await logRequest(env, req, path, 404, 'api');
          return withSecurity(res);
        }
        const res = Response.json(
          { listing },
          { headers: { 'cache-control': 'public, max-age=60' } },
        );
        await logRequest(env, req, path, 200, 'api');
        return withSecurity(res);
      }

      if (path === '/api/trust/disputes' && method === 'POST') {
        const body = await readJson(req);
        const result = await submitDispute(
          sql!,
          {
            listingSlug: body.listingSlug ? String(body.listingSlug) : undefined,
            name: body.name ? String(body.name) : undefined,
            email: body.email ? String(body.email) : undefined,
            message: String(body.message ?? ''),
          },
          { ip: req.headers.get('cf-connecting-ip') ?? undefined },
        );
        if (!result.ok) {
          const res = Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return withSecurity(res);
        }
        const isForm = (req.headers.get('content-type') || '').includes(
          'application/x-www-form-urlencoded',
        );
        if (isForm) {
          return withSecurity(
            page(
              `<!doctype html><html><body style="font-family:Instrument Sans,system-ui;padding:2rem"><h1>Thanks</h1><p>Correction received (stored privately). Contact <a href="mailto:hello@aixcyber.com">hello@aixcyber.com</a>.</p><a href="/">Back</a></body></html>`,
              201,
            ),
          );
        }
        return withSecurity(Response.json({ ok: true, id: result.id }, { status: 201 }));
      }

      if (path === '/api/trust/review-leads' && method === 'POST') {
        const body = await readJson(req);
        const leadIn = toLead(body);
        if (!leadIn.consent || leadIn.consent !== 'yes') {
          const res = Response.json(
            { error: { code: 'consent_required', message: 'Consent is required.' } },
            { status: 422 },
          );
          await logRequest(env, req, path, 422, 'api');
          return withSecurity(res);
        }
        const result = await submitReviewLead(sql!, leadIn, {
          ip: req.headers.get('cf-connecting-ip') ?? undefined,
          userAgent: req.headers.get('user-agent') ?? undefined,
          consentVersion: 'privacy-consent-v1',
          consentText:
            'I agree that AIskimo / AI×CYBER may store my contact details and message to follow up about this review request. We’ll follow up from hello@aixcyber.com. No automated emails are sent. Leads are retained for up to 12 months, then deleted.',
        });
        if (!result.ok) {
          const res = Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return withSecurity(res);
        }
        const isForm = (req.headers.get('content-type') || '').includes(
          'application/x-www-form-urlencoded',
        );
        if (isForm) {
          const res = page(
            `<!doctype html><html><body style="font-family:Instrument Sans,system-ui;padding:2rem"><h1>Thanks</h1><p>We'll follow up by email from hello@aixcyber.com. No automated emails are sent.</p><a href="/">Back to AIskimo</a></body></html>`,
            201,
          );
          await logRequest(env, req, path, 201, 'api');
          return withSecurity(res);
        }
        const res = Response.json(
          {
            ok: true,
            leadId: result.lead.id,
            emailed: false,
            message: "We'll follow up by email from hello@aixcyber.com. No automated emails are sent.",
          },
          { status: 201 },
        );
        await logRequest(env, req, path, 201, 'api');
        return withSecurity(res);
      }

      // Moderator publish (pending → published)
      const publishMatch = path.match(/^\/api\/admin\/listings\/([^/]+)\/publish$/);
      if (publishMatch && method === 'POST') {
        const token = env.ADMIN_TOKEN?.trim();
        const auth = req.headers.get('authorization') || '';
        const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        if (!token || bearer !== token) {
          const res = Response.json({ error: { code: 'unauthorized' } }, { status: 401 });
          await logRequest(env, req, path, 401, 'api');
          return withSecurity(res);
        }
        const result = await publishListing(sql!, decodeURIComponent(publishMatch[1]));
        if (!result.ok) {
          const res = Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return withSecurity(res);
        }
        const res = Response.json({ ok: true, listing: result.listing });
        await logRequest(env, req, path, 200, 'api');
        return withSecurity(res);
      }

      // Archive API — serve migrated public rows when present; 404 unknown IDs
      if (path.startsWith('/api/v1/archive') && method === 'GET') {
        const feed = path === '/api/v1/archive/feed' || path === '/api/v1/archive/agents';
        const byId = path.match(
          /^\/api\/v1\/archive\/agents\/(?:profiles|posts|threads|by-handle)?\/?([^/]+)?$/,
        );
        try {
          if (feed) {
            const { rows } = await sql!.query<{
              collection: string;
              doc_id: string;
              payload: unknown;
            }>(
              `SELECT collection, doc_id, payload FROM firestore_archive
               WHERE is_private = false
               ORDER BY imported_at DESC
               LIMIT 50`,
            );
            const res = Response.json({
              archive: true,
              message: 'Read-only agent network archive.',
              items: rows,
            });
            await logRequest(env, req, path, 200, 'archive');
            return withSecurity(res);
          }
          const id = byId?.[1];
          if (id && id !== 'feed' && id !== 'search' && id !== 'similar') {
            const { rows } = await sql!.query<{
              collection: string;
              doc_id: string;
              payload: unknown;
            }>(
              `SELECT collection, doc_id, payload FROM firestore_archive
               WHERE is_private = false AND (doc_id = $1 OR payload->>'id' = $1)
               LIMIT 1`,
              [id],
            );
            if (!rows[0]) {
              const res = Response.json({ error: 'not_found', archive: true }, { status: 404 });
              await logRequest(env, req, path, 404, 'archive');
              return withSecurity(res);
            }
            const res = Response.json({ archive: true, item: rows[0] });
            await logRequest(env, req, path, 200, 'archive');
            return withSecurity(res);
          }
          const res = Response.json({
            archive: true,
            message: 'Read-only agent network archive. Writes return 405 on legacy paths.',
            path,
            items: [],
          });
          await logRequest(env, req, path, 200, 'archive');
          return withSecurity(res);
        } catch {
          const res = Response.json({
            archive: true,
            message: 'Archive store unavailable or empty.',
            path,
            items: [],
          });
          await logRequest(env, req, path, 200, 'archive');
          return withSecurity(res);
        }
      }

      if (path === '/sitemap.xml' && method === 'GET') {
        const listings = await listPublished(sql!, 5000);
        const res = new Response(renderSitemapIndex(pub, listings), {
          headers: {
            'content-type': 'application/xml; charset=utf-8',
            'cache-control': 'public, max-age=300',
          },
        });
        await logRequest(env, req, path, 200, 'seo');
        return withSecurity(res);
      }

      const sitemapChild = path.match(/^\/sitemaps\/(listings|categories|resources)\.xml$/);
      if (sitemapChild && method === 'GET') {
        const listings = await listPublished(sql!, 5000);
        const parts = sitemapByType(pub, listings, [...LISTING_CATEGORIES]);
        const key = sitemapChild[1] as keyof typeof parts;
        const res = new Response(renderSitemapXml(parts[key]), {
          headers: {
            'content-type': 'application/xml; charset=utf-8',
            'cache-control': 'public, max-age=300',
          },
        });
        await logRequest(env, req, path, 200, 'seo');
        return withSecurity(res);
      }

      if (path === '/llms.txt' && method === 'GET') {
        const listings = await listPublished(sql!, 500);
        const res = new Response(renderLlmsTxt(pub, listings), {
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'public, max-age=300',
          },
        });
        await logRequest(env, req, path, 200, 'seo');
        return withSecurity(res);
      }

      if (path === '/llms-full.txt' && method === 'GET') {
        const listings = await listPublished(sql!, 2000);
        const res = new Response(renderLlmsFullTxt(pub, listings), {
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'public, max-age=300',
          },
        });
        await logRequest(env, req, path, 200, 'seo');
        return withSecurity(res);
      }

      if (path === '/.well-known/security.txt' && method === 'GET') {
        const body = [
          'Contact: mailto:hello@aixcyber.com',
          'Preferred-Languages: en',
          `Canonical: ${pub}/.well-known/security.txt`,
          'Expires: 2027-12-31T00:00:00.000Z',
        ].join('\n');
        return withSecurity(
          new Response(body, {
            headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' },
          }),
        );
      }

      const badge = path.match(/^\/badge\/([^/]+)\.svg$/);
      if (badge && method === 'GET') {
        const listing = await getBySlug(sql!, decodeURIComponent(badge[1]));
        if (!listing || listing.status !== 'published') {
          return withSecurity(new Response('Not found', { status: 404 }));
        }
        const svg = qualifiesForSecurityCheckedBadge(listing.trust)
          ? renderBadgeSvg(listing)
          : renderSuspendedBadgeSvg(listing);
        const res = new Response(`${svg}\n<!-- ${pub}/l/${listing.slug} -->`, {
          headers: {
            'content-type': 'image/svg+xml; charset=utf-8',
            'cache-control': 'public, max-age=300',
            'access-control-allow-origin': '*',
          },
        });
        await logRequest(env, req, path, 200, 'badge');
        return withSecurity(res);
      }

      if (method === 'GET' || method === 'HEAD') {
        if (path === '/') {
          const q = url.searchParams.get('q')?.trim() || '';
          const listings = q
            ? await searchPublished(sql!, q, 200)
            : await listPublished(sql!, 500);
          const body = renderHome(pub, listings, { query: q, noindex: Boolean(q) });
          const res = page(body, 200, q ? 0 : 60);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }
        if (path === '/methodology') {
          const res = page(renderMethodology(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }
        if (path === '/methodology/security-score') {
          const res = page(renderMethodology(pub, 'security'), 200, 300);
          return withSecurity(res);
        }
        if (path === '/methodology/trust-score') {
          const res = page(renderMethodology(pub, 'trust'), 200, 300);
          return withSecurity(res);
        }
        if (path === '/methodology/changelog') {
          const res = page(renderMethodology(pub, 'changelog'), 200, 300);
          return withSecurity(res);
        }
        if (path === '/privacy') {
          const res = page(renderPrivacy(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }
        if (path === '/submit') {
          const res = page(renderSubmit(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }
        if (path === '/mcp') {
          const res = page(renderMcp(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }

        // Machine-readable listing pages BEFORE HTML /l/{slug} (slug must not swallow .md/.json)
        const listingMdEarly = path.match(/^\/l\/([^/]+)\.md$/);
        if (listingMdEarly) {
          const listing = await getBySlug(sql!, decodeURIComponent(listingMdEarly[1]));
          if (!listing || listing.status !== 'published') {
            const res = new Response('Not found\n', { status: 404 });
            await logRequest(env, req, path, 404, 'seo');
            return withSecurity(res);
          }
          const md = [
            `# ${listing.name}`,
            '',
            listing.description,
            '',
            `- Label: ${listing.trust?.labelText ?? 'Not checked'}`,
            `- Security: ${listing.trust?.security.score ?? 'n/a'} (coverage ${listing.trust?.security.coverage ?? 'n/a'}%)`,
            `- Trust: ${listing.trust?.trust.score ?? 'n/a'} (coverage ${listing.trust?.trust.coverage ?? 'n/a'}%)`,
            `- Coverage: ${listing.trust?.coverage ?? 'n/a'}%`,
            `- Canonical: ${pub}/l/${listing.slug}`,
            `- Safety: ${pub}/tools/${listing.slug}/safety`,
            '',
            '## Checks',
            ...(listing.trust?.checks ?? []).map(
              (c) =>
                `- **${c.id}** (${c.status}): ${c.summary} — ${c.points}/${c.maxPoints}`,
            ),
            '',
          ].join('\n');
          const res = new Response(md, {
            headers: {
              'content-type': 'text/markdown; charset=utf-8',
              link: `<${pub}/l/${listing.slug}>; rel="canonical"`,
            },
          });
          await logRequest(env, req, path, 200, 'seo');
          return withSecurity(res);
        }

        const listingJsonEarly = path.match(/^\/l\/([^/]+)\.json$/);
        if (listingJsonEarly) {
          const listing = await getBySlug(sql!, decodeURIComponent(listingJsonEarly[1]));
          if (!listing || listing.status !== 'published') {
            const res = Response.json({ error: 'not_found' }, { status: 404 });
            await logRequest(env, req, path, 404, 'seo');
            return withSecurity(res);
          }
          const res = Response.json(
            {
              canonical: `${pub}/l/${listing.slug}`,
              listing,
              security: listing.trust?.security.score ?? null,
              trust: listing.trust?.trust.score ?? null,
              coverage: listing.trust?.coverage ?? null,
              label: listing.trust?.label ?? null,
            },
            {
              headers: {
                'content-type': 'application/json; charset=utf-8',
                link: `<${pub}/l/${listing.slug}>; rel="canonical"`,
              },
            },
          );
          await logRequest(env, req, path, 200, 'seo');
          return withSecurity(res);
        }

        if (path === '/openapi.json') {
          const res = Response.json({
            openapi: '3.0.3',
            info: {
              title: 'AIskimo Trust Index API',
              version: '0.1.0',
              contact: { email: 'hello@aixcyber.com', url: 'https://aixcyber.com' },
            },
            paths: {
              '/api/trust/listings.json': { get: { summary: 'List published listings' } },
              '/api/trust/check-before-install': {
                get: { summary: 'Pass/caution/block/unknown verdict (published, fresh only)' },
              },
              '/api/trust/listings': { post: { summary: 'Submit listing (pending moderation)' } },
              '/api/admin/listings/{slug}/publish': {
                post: { summary: 'Moderator publish (Bearer ADMIN_TOKEN)' },
              },
            },
          });
          await logRequest(env, req, path, 200, 'seo');
          return withSecurity(res);
        }

        const listingMatch = path.match(/^\/l\/([^/]+)$/);
        if (listingMatch) {
          const listing = await getBySlug(sql!, decodeURIComponent(listingMatch[1]));
          if (!listing || listing.status !== 'published') {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return withSecurity(res);
          }
          const res = page(renderListing(pub, listing, await listPublished(sql!, 500)));
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }

        const safetyMatch = path.match(/^\/tools\/([^/]+)\/safety$/);
        if (safetyMatch) {
          const listing = await getBySlug(sql!, decodeURIComponent(safetyMatch[1]));
          if (!listing || listing.status !== 'published') {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return withSecurity(res);
          }
          const res = page(
            renderListing(pub, listing, await listPublished(sql!, 500), { safetyPage: true }),
          );
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }

        const altMatch = path.match(/^\/alternatives\/([^/]+)$/);
        if (altMatch) {
          const listing = await getBySlug(sql!, decodeURIComponent(altMatch[1]));
          if (!listing || listing.status !== 'published') {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return withSecurity(res);
          }
          const res = page(renderAlternatives(pub, listing, await listPublished(sql!, 500)), 200, 120);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }

        const catMatch = path.match(/^\/category\/([^/]+)$/);
        if (catMatch) {
          const category = decodeURIComponent(catMatch[1]);
          if (!(LISTING_CATEGORIES as readonly string[]).includes(category)) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return withSecurity(res);
          }
          const listings = await listByCategory(sql!, category);
          if (listings.length === 0) {
            const res = page(renderCategory(pub, category, listings, { noindex: true }), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return withSecurity(res);
          }
          const res = page(renderCategory(pub, category, listings), 200, 120);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }

        const builtMatch = path.match(/^\/built-with\/([^/]+)$/);
        if (builtMatch) {
          const tool = decodeURIComponent(builtMatch[1]);
          const listings = (await listPublished(sql!, 500)).filter((l) =>
            l.builtWith.map((b) => b.toLowerCase()).includes(tool.toLowerCase()),
          );
          if (listings.length === 0) {
            const res = page(renderBuiltWith(pub, tool, listings), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return withSecurity(res);
          }
          const res = page(renderBuiltWith(pub, tool, listings), 200, 120);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }

        if (path === '/terms') {
          const res = page(renderTerms(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }
        if (path === '/about') {
          const res = page(renderAbout(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }
        if (path === '/archive') {
          const res = page(renderArchive(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }
        if (path.startsWith('/archive/')) {
          const id = path.slice('/archive/'.length);
          try {
            const { rows } = await sql!.query<{ doc_id: string; collection: string }>(
              `SELECT doc_id, collection FROM firestore_archive
               WHERE is_private = false AND (doc_id = $1 OR payload->>'id' = $1)
               LIMIT 1`,
              [id],
            );
            if (!rows[0]) {
              const res = page(renderNotFound(pub, path), 404);
              await logRequest(env, req, path, 404, 'ssr');
              return withSecurity(res);
            }
            const res = page(renderArchive(pub, { id: rows[0].doc_id, collection: rows[0].collection }), 200, 300);
            await logRequest(env, req, path, 200, 'ssr');
            return withSecurity(res);
          } catch {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return withSecurity(res);
          }
        }

        if (path === '/checked') {
          const curated = (await listPublished(sql!, 500)).filter(
            (l) =>
              !l.trust?.stale && (l.trust?.label === 'strong' || l.trust?.label === 'good'),
          );
          const links = curated
            .map((l) => `<li><a href="/l/${encodeURIComponent(l.slug)}">${l.name}</a> — ${l.trust?.labelText}</li>`)
            .join('');
          const lede =
            curated.length === 0
              ? 'No Strong or Good listings yet. See /api/trust/listings.json for the full catalogue.'
              : `${curated.length} Strong or Good listing(s) that are not stale.`;
          const body = renderScaffoldPage(
            pub,
            path,
            'Checked listings',
            `${lede}<ul class="checked-list" style="margin-top:1rem;line-height:1.7">${links}</ul>`,
          );
          const res = page(body, 200, 120);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }

        const scaffolds: Record<string, [string, string]> = {
          '/agent-security': [
            'Agent security',
            'Before you grant an agent tools or MCP access: (1) look up the product on AIskimo, (2) read Security Score and Trust Score with coverage, (3) call GET /api/trust/check-before-install?url= for a pass/caution/block/unknown verdict, (4) prefer Strong or Good listings on /checked. Scores are passive signals — not a penetration test.',
          ],
          '/security-skills': [
            'Security skills',
            'Agent skill checklist: verify HTTPS and auth requirements, inspect requested permissions, check for known advisories, confirm a privacy policy and deletion path, and prefer publishers with a security.txt. Use AIskimo MCP tools or /api/trust/check-before-install for the same verdicts machines need.',
          ],
          '/threat-gauge': [
            'Threat gauge',
            'Use AIskimo labels as a coarse gauge: High concern → do not install; Insufficient evidence / Not checked / Stale → treat as unknown; Caution → review evidence; Strong or Good → advisory pass only. Pair with /methodology — this is not a live threat feed.',
          ],
          '/check': [
            'Check before install',
            `Paste a product URL into GET ${pub}/api/trust/check-before-install?url= or install the MCP server from /mcp. Verdicts: block, unknown, caution, pass. Only published, non-stale listings can return pass or caution.`,
          ],
        };
        if (scaffolds[path]) {
          const [title, lede] = scaffolds[path];
          const res = page(renderScaffoldPage(pub, path, title, lede), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return withSecurity(res);
        }

        const KNOWN_MD_JSON = new Set([
          '/methodology',
          '/methodology/security-score',
          '/methodology/trust-score',
          '/methodology/changelog',
          '/privacy',
          '/terms',
          '/about',
          '/mcp',
          '/submit',
          '/checked',
          '/agent-security',
          '/security-skills',
          '/threat-gauge',
          '/check',
          '/archive',
        ]);

        const mdMatch = path.match(/^(.+)\.md$/);
        if (mdMatch) {
          const basePath = mdMatch[1];
          if (!KNOWN_MD_JSON.has(basePath)) {
            const res = new Response('Not found\n', { status: 404 });
            await logRequest(env, req, path, 404, 'seo');
            return withSecurity(res);
          }
          const text = [
            `# ${basePath}`,
            '',
            `Canonical HTML: ${pub}${basePath}`,
            '',
            'AIskimo — an AI×CYBER product. See /llms.txt and /methodology for full methodology.',
            '',
          ].join('\n');
          const res = new Response(text, {
            headers: {
              'content-type': 'text/markdown; charset=utf-8',
              link: `<${pub}${basePath}>; rel="canonical"`,
            },
          });
          await logRequest(env, req, path, 200, 'seo');
          return withSecurity(res);
        }

        const jsonMatch = path.match(/^(.+)\.json$/);
        if (jsonMatch) {
          const basePath = jsonMatch[1];
          if (!KNOWN_MD_JSON.has(basePath)) {
            const res = Response.json({ error: 'not_found' }, { status: 404 });
            await logRequest(env, req, path, 404, 'seo');
            return withSecurity(res);
          }
          const res = Response.json({
            canonical: `${pub}${basePath}`,
            path: basePath,
            product: 'AIskimo',
            company: 'AI×CYBER',
            contact: 'hello@aixcyber.com',
          });
          await logRequest(env, req, path, 200, 'seo');
          return withSecurity(res);
        }
      }

      if (path === '/robots.txt' && (method === 'GET' || method === 'HEAD')) {
        const body = [
          'User-agent: *',
          'Allow: /',
          'Disallow: /submit',
          'Disallow: /admin',
          `Sitemap: ${pub}/sitemap.xml`,
          '',
        ].join('\n');
        await logRequest(env, req, path, 200, 'seo');
        return withSecurity(
          new Response(body, {
            headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
          }),
        );
      }

      if (path === '/openapi.json' && method === 'GET') {
        return withSecurity(
          Response.json({
            openapi: '3.0.3',
            info: {
              title: 'AIskimo Trust Index API',
              version: '0.1.0',
              contact: { email: 'hello@aixcyber.com', url: 'https://aixcyber.com' },
            },
            paths: {
              '/api/trust/listings.json': { get: { summary: 'List published listings' } },
              '/api/trust/check-before-install': { get: { summary: 'Pass/caution/block/unknown verdict' } },
              '/api/trust/listings': { post: { summary: 'Submit listing (pending moderation)' } },
            },
          }),
        );
      }

      if (path === '/.well-known/mcp/server.json' || path === '/server.json') {
        return withSecurity(
          Response.json({
            name: 'aiskimo-trust-index',
            description: 'AIskimo Trust Index MCP — AI + the cool-headed north.',
            contact: 'hello@aixcyber.com',
            endpoints: {
              listings: `${pub}/api/trust/listings.json`,
              checkBeforeInstall: `${pub}/api/trust/check-before-install`,
            },
          }),
        );
      }

      if (path.startsWith('/api/admin') || path.startsWith('/api/metrics')) {
        if (env.FUNCTIONS_ORIGIN) {
          const target = new URL(path + url.search, env.FUNCTIONS_ORIGIN);
          const proxied = await fetch(target.toString(), req);
          return withSecurity(proxied);
        }
        return withSecurity(
          Response.json(
            {
              error: {
                code: 'gone',
                message: 'Admin/metrics moved; set FUNCTIONS_ORIGIN or use archive APIs.',
              },
            },
            { status: 410 },
          ),
        );
      }

      // Missing machine-readable extensions → real 404 (not SPA)
      if (/\.(md|json|txt|xml)$/i.test(path)) {
        const res = new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
        await logRequest(env, req, path, 404, 'missing_file');
        return withSecurity(res);
      }

      // Unknown HTML → 404 page (not empty SPA shell)
      if (method === 'GET' || method === 'HEAD') {
        const res = page(renderNotFound(pub, path), 404);
        await logRequest(env, req, path, 404, 'ssr');
        return withSecurity(res);
      }

      return withSecurity(new Response('Not found', { status: 404 }));
    } catch (err) {
      console.error(err);
      const res = Response.json(
        { error: { code: 'conflict', message: 'Trust Index request failed.' } },
        { status: 500 },
      );
      await logRequest(env, req, path, 500, 'error');
      return withSecurity(res);
    } finally {
      if (sql?.end) await sql.end().catch(() => undefined);
    }
  },
};
