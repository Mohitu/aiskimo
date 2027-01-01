/**
 * Streamable HTTP MCP endpoint for the AIskimo Trust Index.
 * Tools: search, lookup, check_before_install, submit.
 * Same SSRF + rate limits + moderation path as REST (via listingsRepo).
 */

import type { Sql } from '@/db/sql';
import {
  getBySlug,
  listPublished,
  searchPublished,
  submitListing,
} from '@/db/listingsRepo';
import type { Listing, ListingSubmission } from '@/domain/listings/types';
import { listingUrlsMatch } from '@/domain/listings/importSources';
import {
  MCP_PREFERRED_PROTOCOL_VERSION,
  MCP_REGISTRY_NAME,
  negotiateMcpProtocolVersion,
} from '@/domain/mcp/registryMeta';

export const MCP_PROTOCOL_VERSION = MCP_PREFERRED_PROTOCOL_VERSION;
export const MCP_SERVER_INFO = {
  name: MCP_REGISTRY_NAME,
  version: '1.0.0',
  title: 'AIskimo Trust Index',
};

type JsonRpcId = string | number | null;
type JsonRpcReq = { jsonrpc?: string; id?: JsonRpcId; method?: string; params?: unknown };
type JsonRpcRes = {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

const TOOLS = [
  {
    name: 'search',
    description:
      'Search or list AIskimo Trust Index listings with Security Score and Trust Score. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Optional search query' },
        limit: { type: 'number', description: 'Max results (1–100)', default: 25 },
      },
    },
  },
  {
    name: 'lookup',
    description: 'Get one listing by slug with per-check evidence.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Listing slug, e.g. chatgpt' },
      },
      required: ['slug'],
    },
  },
  {
    name: 'check_before_install',
    description:
      'Pass/caution/block/unknown verdict for a product URL or listing slug. Advisory only; not a certification. Only published, non-stale listings can return pass or caution.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Product homepage HTTPS URL' },
        slug: { type: 'string', description: 'AIskimo listing slug if known' },
      },
    },
  },
  {
    name: 'submit',
    description:
      'Submit a listing. Automated checks run; listing starts pending moderation. Do not invent URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        url: { type: 'string' },
        kind: { type: 'string', enum: ['tool', 'agent', 'mcp_server'] },
        categories: { type: 'array', items: { type: 'string' } },
        githubUrl: { type: 'string' },
        mcpEndpoint: { type: 'string' },
        builtWith: { type: 'array', items: { type: 'string' } },
      },
      required: ['name', 'description', 'url', 'kind'],
    },
  },
] as const;

function textResult(value: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
      },
    ],
  };
}

function errResult(message: string, isError = true) {
  return {
    content: [{ type: 'text' as const, text: message }],
    isError,
  };
}

function summarizeListing(l: Listing) {
  return {
    slug: l.slug,
    name: l.name,
    kind: l.kind,
    url: l.url,
    status: l.status,
    label: l.trust?.labelText ?? null,
    security: l.trust?.security.score ?? null,
    trust: l.trust?.trust.score ?? null,
    coverage: l.trust?.coverage ?? null,
    stale: l.trust?.stale ?? null,
  };
}

function findPublishedByInstallUrl(listings: Listing[], target: string): Listing | null {
  return (
    listings.find(
      (l) =>
        listingUrlsMatch(l.url, target) ||
        listingUrlsMatch(l.githubUrl, target) ||
        listingUrlsMatch(l.mcpEndpoint, target),
    ) ?? null
  );
}

export async function checkBeforeInstallVerdict(
  sql: Sql,
  opts: { url?: string; slug?: string },
): Promise<Record<string, unknown>> {
  const target = (opts.url || opts.slug || '').trim();
  let listing: Listing | null = null;
  if (target.includes('://') || /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(target)) {
    // Full URL, bare domain, or host/path without scheme — normalised match.
    const all = await listPublished(sql, 5000);
    listing = findPublishedByInstallUrl(all, target);
  } else if (target) {
    listing = await getBySlug(sql, target);
  }
  if (listing && listing.status !== 'published') listing = null;
  const stale = Boolean(listing?.trust?.stale);
  const label = listing?.trust?.label;
  let verdict: 'block' | 'unknown' | 'caution' | 'pass' = 'unknown';
  if (!listing || !listing.trust || stale) verdict = 'unknown';
  else if (label === 'high_concern') verdict = 'block';
  else if (label === 'strong' || label === 'good') verdict = 'pass';
  else if (label === 'insufficient_evidence' || label === 'not_checked') verdict = 'unknown';
  else verdict = 'caution';
  return {
    verdict,
    stale,
    submissionStatus: listing?.status ?? 'not_listed',
    label: listing?.trust?.labelText,
    coverage: listing?.trust?.coverage,
    security: listing?.trust?.security.score ?? null,
    trust: listing?.trust?.trust.score ?? null,
    evidence: listing?.trust?.checks?.slice(0, 12) ?? [],
    listing: listing ? { slug: listing.slug, name: listing.name, url: listing.url } : null,
  };
}

async function callTool(
  sql: Sql,
  name: string,
  args: Record<string, unknown>,
  meta: { ip?: string; userAgent?: string },
): Promise<unknown> {
  switch (name) {
    case 'search': {
      const q = typeof args.q === 'string' ? args.q.trim() : '';
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 25));
      const listings = q
        ? await searchPublished(sql, q, limit)
        : (await listPublished(sql, Math.min(5000, limit))).slice(0, limit);
      return textResult({ count: listings.length, listings: listings.map(summarizeListing) });
    }
    case 'lookup': {
      const slug = String(args.slug || '').trim();
      if (!slug) return errResult('slug_required');
      const listing = await getBySlug(sql, slug);
      if (!listing || listing.status !== 'published') return errResult('not_found');
      return textResult({
        ...summarizeListing(listing),
        description: listing.description,
        checks: listing.trust?.checks ?? [],
        methodology: listing.trust?.methodologyPath ?? '/methodology',
      });
    }
    case 'check_before_install': {
      const url = typeof args.url === 'string' ? args.url : undefined;
      const slug = typeof args.slug === 'string' ? args.slug : undefined;
      if (!url && !slug) return errResult('url_or_slug_required');
      return textResult(await checkBeforeInstallVerdict(sql, { url, slug }));
    }
    case 'submit': {
      const input: ListingSubmission = {
        name: String(args.name || ''),
        description: String(args.description || ''),
        url: String(args.url || ''),
        kind: (args.kind as ListingSubmission['kind']) || 'tool',
        categories: Array.isArray(args.categories) ? args.categories.map(String) : [],
        githubUrl: typeof args.githubUrl === 'string' ? args.githubUrl : undefined,
        mcpEndpoint: typeof args.mcpEndpoint === 'string' ? args.mcpEndpoint : undefined,
        builtWith: Array.isArray(args.builtWith) ? args.builtWith.map(String) : [],
        submittedBy: 'agent',
      };
      const result = await submitListing(sql, input, {
        ip: meta.ip,
        userAgent: meta.userAgent,
        runChecks: true,
      });
      if (!result.ok) {
        const err = result.error as { code?: string; message?: string };
        if (err?.code === 'duplicate') {
          return errResult(err.message || 'already submitted, pending review');
        }
        return errResult(JSON.stringify(result.error));
      }
      return textResult({
        ok: true,
        slug: result.listing.slug,
        status: result.listing.status,
        listing: summarizeListing(result.listing),
      });
    }
    default:
      return errResult(`Unknown tool: ${name}`);
  }
}

function rpcResult(id: JsonRpcId, result: unknown): JsonRpcRes {
  return { jsonrpc: '2.0', id: id ?? null, result };
}

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown): JsonRpcRes {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message, data } };
}

async function handleOne(
  sql: Sql,
  msg: JsonRpcReq,
  meta: { ip?: string; userAgent?: string },
): Promise<JsonRpcRes | null> {
  const method = msg.method || '';
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  if (method === 'initialize') {
    const params = (msg.params || {}) as { protocolVersion?: string };
    const protocolVersion = negotiateMcpProtocolVersion(params.protocolVersion);
    return rpcResult(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: MCP_SERVER_INFO,
      instructions:
        'AIskimo Trust Index: use search/lookup before recommending AI tools; check_before_install before granting permissions; submit to add a pending listing.',
    });
  }

  if (method === 'ping') {
    return rpcResult(id, {});
  }

  if (method === 'tools/list') {
    return rpcResult(id, { tools: TOOLS });
  }

  if (method === 'tools/call') {
    const params = (msg.params || {}) as { name?: string; arguments?: Record<string, unknown> };
    const name = params.name || '';
    const args = params.arguments || {};
    try {
      const result = await callTool(sql, name, args, meta);
      return rpcResult(id, result);
    } catch (err) {
      return rpcResult(id, errResult(err instanceof Error ? err.message : 'tool_failed'));
    }
  }

  if (isNotification) return null;
  return rpcError(id, -32601, `Method not found: ${method}`);
}

/**
 * Handle a Streamable HTTP MCP POST (JSON-RPC request or batch).
 * Returns application/json responses (clients must accept both JSON and SSE).
 */
export async function handleMcpPost(
  sql: Sql,
  body: unknown,
  meta: { ip?: string; userAgent?: string },
): Promise<{ status: number; body: unknown | null; protocolVersion?: string }> {
  if (body == null) {
    return { status: 400, body: rpcError(null, -32700, 'Parse error') };
  }

  const messages = Array.isArray(body) ? body : [body];
  if (!messages.length) {
    return { status: 400, body: rpcError(null, -32600, 'Invalid Request') };
  }

  const onlyNotifications = messages.every(
    (m) => m && typeof m === 'object' && (m as JsonRpcReq).id === undefined,
  );

  let negotiated: string | undefined;
  const out: JsonRpcRes[] = [];
  for (const raw of messages) {
    if (!raw || typeof raw !== 'object') {
      out.push(rpcError(null, -32600, 'Invalid Request'));
      continue;
    }
    const msg = raw as JsonRpcReq;
    if (msg.method === 'initialize') {
      const params = (msg.params || {}) as { protocolVersion?: string };
      negotiated = negotiateMcpProtocolVersion(params.protocolVersion);
    }
    const res = await handleOne(sql, msg, meta);
    if (res) out.push(res);
  }

  if (onlyNotifications) {
    return { status: 202, body: null, protocolVersion: negotiated };
  }

  if (!Array.isArray(body) && out.length === 1) {
    return { status: 200, body: out[0], protocolVersion: negotiated };
  }
  return { status: 200, body: out, protocolVersion: negotiated };
}

