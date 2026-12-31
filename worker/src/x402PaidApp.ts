/**
 * Paid Trust Index lookups — origin handlers only.
 *
 * Payment enforcement is intended via Cloudflare Monetization Gateway
 * (dashboard/API rules → HTTP 402, verify, Coinbase facilitator settle after
 * origin 2xx). This module does not embed @x402 middleware.
 *
 * When X402_ENABLED is unset, callers should not reach these handlers
 * (Worker returns 404). When enabled without gateway rules, responses are
 * served unmetered — configure Monetization Gateway rules before go-live.
 */

import type { Sql } from '../../src/db/sql';
import { getBySlug, listPublished } from '../../src/db/listingsRepo';
import { checkBeforeInstallVerdict, handleMcpPost } from '../../src/domain/mcp/streamableHttp';
import {
  type X402Env,
  isX402PaidPath,
  x402BatchMax,
  x402Enabled,
  x402PayTo,
} from '../../src/domain/x402/config';

export type X402WorkerEnv = X402Env & {
  PUBLIC_ORIGIN?: string;
};

export function x402MisconfiguredResponse(): Response {
  return Response.json(
    {
      error: {
        code: 'x402_misconfigured',
        message: 'X402_ENABLED is set but X402_PAY_TO is missing or invalid.',
      },
    },
    { status: 503 },
  );
}

async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

async function handleCheckBatch(
  req: Request,
  sql: Sql,
  env: X402WorkerEnv,
): Promise<Response> {
  const max = x402BatchMax(env);
  const body = await readJson(req);
  if (body == null) {
    return Response.json({ error: { code: 'invalid_json' } }, { status: 400 });
  }
  const raw =
    (body as { tools?: unknown; items?: unknown })?.tools ??
    (body as { items?: unknown })?.items ??
    body;
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length) {
    return Response.json(
      { error: { code: 'tools_required', message: 'Provide tools: [{url|slug}, ...]' } },
      { status: 400 },
    );
  }
  if (list.length > max) {
    return Response.json(
      { error: { code: 'batch_too_large', message: `Max ${max} tools per call`, max } },
      { status: 400 },
    );
  }
  const results = [];
  for (const item of list) {
    const url =
      typeof item === 'string'
        ? item.includes('://')
          ? item
          : undefined
        : typeof (item as { url?: string })?.url === 'string'
          ? (item as { url: string }).url
          : undefined;
    const slug =
      typeof item === 'string'
        ? item.includes('://')
          ? undefined
          : item
        : typeof (item as { slug?: string })?.slug === 'string'
          ? (item as { slug: string }).slug
          : undefined;
    results.push(await checkBeforeInstallVerdict(sql, { url, slug }));
  }
  return Response.json({ product: 'AIskimo', count: results.length, results, paid: true });
}

async function handleEvidence(sql: Sql, pub: string, slugRaw: string): Promise<Response> {
  const slug = decodeURIComponent(slugRaw || '').trim();
  if (!slug) return Response.json({ error: { code: 'slug_required' } }, { status: 400 });
  const listing = await getBySlug(sql, slug);
  if (!listing || listing.status !== 'published') {
    return Response.json({ error: { code: 'not_found' } }, { status: 404 });
  }
  return Response.json({
    product: 'AIskimo',
    company: 'AI×CYBER',
    methodology: `${pub}/methodology`,
    paid: true,
    listing: {
      slug: listing.slug,
      name: listing.name,
      url: listing.url,
      kind: listing.kind,
      description: listing.description,
      categories: listing.categories,
      githubUrl: listing.githubUrl,
      mcpEndpoint: listing.mcpEndpoint,
      builtWith: listing.builtWith,
      status: listing.status,
    },
    trust: listing.trust ?? null,
    checks: listing.trust?.checks ?? [],
    limitations: listing.trust?.limitations ?? [],
  });
}

async function handleDataset(req: Request, sql: Sql, pub: string): Promise<Response> {
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
  const pageSize = Math.min(
    500,
    Math.max(1, Number(url.searchParams.get('limit') || '200') || 200),
  );
  const all = await listPublished(sql, 5000);
  const total = all.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const slice = all.slice((page - 1) * pageSize, page * pageSize);
  return Response.json({
    product: 'AIskimo',
    company: 'AI×CYBER',
    companyUrl: 'https://aixcyber.com',
    methodology: `${pub}/methodology`,
    paid: true,
    export: 'dataset',
    page,
    pageSize,
    pages,
    total,
    listings: slice.map((l) => ({
      slug: l.slug,
      name: l.name,
      url: l.url,
      kind: l.kind,
      description: l.description,
      categories: l.categories,
      githubUrl: l.githubUrl,
      mcpEndpoint: l.mcpEndpoint,
      builtWith: l.builtWith,
      trust: l.trust
        ? {
            label: l.trust.label,
            labelText: l.trust.labelText,
            security: l.trust.security,
            trust: l.trust.trust,
            coverage: l.trust.coverage,
            stale: l.trust.stale,
            checks: l.trust.checks,
            limitations: l.trust.limitations,
            methodologyPath: l.trust.methodologyPath,
          }
        : null,
    })),
  });
}

async function handleMcpPaid(req: Request, sql: Sql): Promise<Response> {
  const body = await readJson(req);
  if (body == null) {
    return Response.json({ error: { code: 'invalid_json' } }, { status: 400 });
  }
  const result = await handleMcpPost(sql, body, {
    ip: req.headers.get('cf-connecting-ip') ?? undefined,
    userAgent: req.headers.get('user-agent') ?? undefined,
  });
  const version = result.protocolVersion || req.headers.get('mcp-protocol-version') || '';
  if (result.status === 202) {
    return new Response(null, {
      status: 202,
      headers: version ? { 'mcp-protocol-version': version } : undefined,
    });
  }
  return Response.json(result.body, {
    status: result.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...(version ? { 'mcp-protocol-version': version } : {}),
      'x-aiskimo-paid': '1',
    },
  });
}

/**
 * Handle a paid-path request when X402_ENABLED.
 * Returns null when x402 is off (caller should 404 / fall through).
 */
export async function handleX402PaidRequest(
  req: Request,
  opts: { sql: Sql; env: X402WorkerEnv; pub: string },
): Promise<Response | null> {
  const path = new URL(req.url).pathname.replace(/\/$/, '') || '/';
  if (!isX402PaidPath(path)) return null;
  if (!x402Enabled(opts.env)) return null;
  if (!x402PayTo(opts.env)) return x402MisconfiguredResponse();

  const method = req.method.toUpperCase();
  if (path === '/api/trust/check-batch' && method === 'POST') {
    return handleCheckBatch(req, opts.sql, opts.env);
  }
  const evidence = path.match(/^\/api\/trust\/listings\/([^/]+)\/evidence\.json$/);
  if (evidence && method === 'GET') {
    return handleEvidence(opts.sql, opts.pub, evidence[1]);
  }
  if (path === '/api/trust/dataset.json' && method === 'GET') {
    return handleDataset(req, opts.sql, opts.pub);
  }
  if (path === '/api/mcp/paid' && method === 'POST') {
    return handleMcpPaid(req, opts.sql);
  }
  return Response.json({ error: { code: 'method_not_allowed' } }, { status: 405 });
}

/** Suggested Cloudflare Monetization Gateway rules (document / ops). */
export const X402_GATEWAY_RULE_HINTS = [
  {
    method: 'POST',
    url: '/api/trust/check-batch',
    priceUsd: 0.01,
    atomic: 10_000,
    audience: 'Everyone',
    scheme: 'exact',
  },
  {
    method: 'GET',
    url: '/api/trust/listings/*/evidence.json',
    priceUsd: 0.01,
    atomic: 10_000,
    audience: 'Everyone',
    scheme: 'exact',
  },
  {
    method: 'GET',
    url: '/api/trust/dataset.json',
    priceUsd: 0.01,
    atomic: 10_000,
    audience: 'Everyone',
    scheme: 'exact',
  },
  {
    method: 'POST',
    url: '/api/mcp/paid',
    priceUsd: 0.01,
    atomic: 10_000,
    audience: 'Everyone',
    scheme: 'exact',
  },
] as const;
