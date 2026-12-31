/**
 * Pure x402 route / OpenAPI / connect helpers (no SDK imports).
 * Worker wires these into @x402/hono paymentMiddleware.
 */

import {
  type X402Env,
  X402_PAID_ROUTES,
  x402AmountAtomic,
  x402Asset,
  x402BatchMax,
  x402FreeMcpPerHour,
  x402Network,
  x402PayTo,
  x402PriceDollar,
  x402PriceUsd,
} from './config';

export type X402Accept = {
  scheme: 'exact';
  network: string;
  payTo: string;
  price: string;
  asset: string;
  amount: string;
  maxTimeoutSeconds: number;
  extra?: { name: string; version: string };
};

export type X402RouteConfig = {
  accepts: X402Accept[];
  description: string;
  mimeType: string;
};

/** RoutesConfig for @x402/hono paymentMiddleware (exact scheme, settle-after-2xx). */
export function buildX402RoutesConfig(env: X402Env): Record<string, X402RouteConfig> | null {
  const payTo = x402PayTo(env);
  if (!payTo) return null;
  const accepts: X402Accept[] = [
    {
      scheme: 'exact',
      network: x402Network(env),
      payTo,
      price: x402PriceDollar(env),
      asset: x402Asset(env),
      amount: x402AmountAtomic(env),
      maxTimeoutSeconds: 60,
      // USDC EIP-3009 metadata expected by ExactEvmScheme / CDP facilitator.
      extra: { name: 'USD Coin', version: '2' },
    },
  ];
  const out: Record<string, X402RouteConfig> = {};
  for (const r of X402_PAID_ROUTES) {
    out[r.routeKey] = {
      accepts,
      description: `${r.description} (${x402PriceDollar(env)} USDC per successful call)`,
      mimeType: 'application/json',
    };
  }
  return out;
}

export function x402OpenApiPaths(env: X402Env): Record<string, unknown> {
  const price = x402PriceUsd(env);
  const batchMax = x402BatchMax(env);
  return {
    '/api/trust/check-batch': {
      post: {
        summary: `Paid bulk check-before-install (up to ${batchMax} tools; ~US$${price} USDC via x402)`,
        description:
          'Requires x402 payment when X402_ENABLED. Free alternative: GET /api/trust/check-before-install.',
        'x-x402': { priceUsd: price, network: x402Network(env), asset: 'USDC' },
      },
    },
    '/api/trust/listings/{slug}/evidence.json': {
      get: {
        summary: `Paid full dual-score evidence JSON (~US$${price} USDC via x402)`,
        description:
          'Requires x402 payment when X402_ENABLED. Free alternative: GET /api/trust/listings/{slug}.',
        'x-x402': { priceUsd: price, network: x402Network(env), asset: 'USDC' },
      },
    },
    '/api/trust/dataset.json': {
      get: {
        summary: `Paid bulk published catalogue export (~US$${price} USDC via x402)`,
        description:
          'Requires x402 payment when X402_ENABLED. Free alternative: GET /api/trust/listings.json (capped).',
        'x-x402': { priceUsd: price, network: x402Network(env), asset: 'USDC' },
      },
    },
    '/api/mcp/paid': {
      post: {
        summary: `Paid high-rate MCP Streamable HTTP (~US$${price} USDC via x402)`,
        description: `Requires x402 payment when X402_ENABLED. Free /api/mcp allows ~${x402FreeMcpPerHour(env)} calls/IP/hour when payments are on.`,
        'x-x402': { priceUsd: price, network: x402Network(env), asset: 'USDC' },
      },
    },
    '/.well-known/x402': {
      get: {
        summary: 'x402 discovery document (paid resources, pricing, facilitator network)',
      },
    },
  };
}

/** Pricing table HTML appended on /connect when documenting free vs paid. */
export function x402ConnectPricingHtml(origin: string, env: X402Env = {}): string {
  const base = origin.replace(/\/$/, '') || 'https://aiskimo.com';
  const price = x402PriceDollar(env);
  const batchMax = x402BatchMax(env);
  const freeMcp = x402FreeMcpPerHour(env);
  const network = x402Network(env);
  return `
<section class="section" id="x402-pricing">
  <h2>Pricing</h2>
  <p class="lead">Public pages and single-tool lookups stay free. Bulk exports and high-rate MCP use USDC on Base via <a href="https://x402.org">x402</a> (about ${price} per successful call; configurable).</p>
  <table class="tbl" style="width:100%;border-collapse:collapse;margin-top:1rem">
    <thead>
      <tr><th align="left">Endpoint</th><th align="left">Access</th><th align="left">Notes</th></tr>
    </thead>
    <tbody>
      <tr><td>Public HTML pages</td><td>Free</td><td>Directory, listings, methodology, connect</td></tr>
      <tr><td><code>GET /api/trust/check-before-install</code></td><td>Free</td><td>Single URL or slug verdict</td></tr>
      <tr><td><code>POST /api/mcp</code> search / lookup / check_before_install</td><td>Free</td><td>Normal rate limit (~${freeMcp}/IP/hour when x402 is on)</td></tr>
      <tr><td><code>POST /api/trust/check-batch</code></td><td>Paid ${price}</td><td>Up to ${batchMax} tools per call</td></tr>
      <tr><td><code>GET /api/trust/listings/{slug}/evidence.json</code></td><td>Paid ${price}</td><td>Full dual-score evidence export</td></tr>
      <tr><td><code>GET /api/trust/dataset.json</code></td><td>Paid ${price}</td><td>Bulk published catalogue / archive-style export</td></tr>
      <tr><td><code>POST /api/mcp/paid</code></td><td>Paid ${price}</td><td>High-rate MCP beyond the free limit</td></tr>
    </tbody>
  </table>
  <p class="muted" style="margin-top:1rem">Network: <code>${network}</code> · Asset: USDC · Discovery: <a href="${base}/.well-known/x402"><code>/.well-known/x402</code></a>. Enforcement: Cloudflare Monetization Gateway rules (dashboard) return HTTP 402 and settle via Coinbase after a 2xx origin response. Paid Worker routes are off unless <code>X402_ENABLED</code> is set.</p>
</section>`;
}

export function x402LlmsSection(origin: string, env: X402Env = {}): string[] {
  const base = origin.replace(/\/$/, '');
  const price = x402PriceDollar(env);
  return [
    '## Paid lookups (x402 / USDC on Base)',
    '',
    `Off unless X402_ENABLED. Price ~${price} USDC per successful call (X402_PRICE_USD).`,
    'Enforcement: Cloudflare Monetization Gateway (dashboard rules) → HTTP 402; Coinbase facilitator settles after origin 2xx. Origin only serves the paid handlers.',
    '',
    `- Discovery: ${base}/.well-known/x402`,
    `- Free forever: public pages; GET ${base}/api/trust/check-before-install; POST ${base}/api/mcp tools search, lookup, check_before_install (free rate limit)`,
    `- Paid: POST ${base}/api/trust/check-batch (bulk check)`,
    `- Paid: GET ${base}/api/trust/listings/{slug}/evidence.json (full evidence JSON)`,
    `- Paid: GET ${base}/api/trust/dataset.json (bulk catalogue export)`,
    `- Paid: POST ${base}/api/mcp/paid (high-rate MCP)`,
    `- Pricing table: ${base}/connect#x402-pricing`,
    '',
  ];
}
