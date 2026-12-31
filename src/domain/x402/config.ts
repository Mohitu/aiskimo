/**
 * x402 paid Trust Index lookups — OFF unless X402_ENABLED is set.
 *
 * Payment enforcement: prefer Cloudflare Monetization Gateway dashboard/API
 * rules (fixed exact scheme, USDC on Base, settle after origin 2xx). Origin
 * only implements the paid route handlers when the flag is on.
 *
 * Production network: Base mainnet (eip155:8453). Tests use Base Sepolia
 * (eip155:84532) in discovery docs / env — gateway beta settles on mainnet.
 */

export const X402_USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const X402_USDC_BASE_SEPOLIA = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';

export const X402_NETWORK_MAINNET = 'eip155:8453';
export const X402_NETWORK_SEPOLIA = 'eip155:84532';

/** Default price per successful paid call (USD). */
export const X402_DEFAULT_PRICE_USD = 0.01;

/** Max tools per paid batch check. */
export const X402_BATCH_MAX = 25;

/** Free MCP calls per IP per hour before the paid MCP path is required. */
export const X402_FREE_MCP_PER_HOUR = 60;

export type X402Env = {
  X402_ENABLED?: string;
  X402_PAY_TO?: string;
  X402_PRICE_USD?: string;
  X402_NETWORK?: string;
  X402_BATCH_MAX?: string;
  X402_FREE_MCP_PER_HOUR?: string;
  CDP_API_KEY_ID?: string;
  CDP_API_KEY_SECRET?: string;
};

export type X402PaidRoute = {
  method: 'GET' | 'POST';
  path: string;
  /** Hono/x402 route key, e.g. "POST /api/trust/check-batch" */
  routeKey: string;
  description: string;
  freeAlternative: string;
};

export const X402_PAID_ROUTES: X402PaidRoute[] = [
  {
    method: 'POST',
    path: '/api/trust/check-batch',
    routeKey: 'POST /api/trust/check-batch',
    description: 'Bulk check-before-install for up to N tools in one call',
    freeAlternative: 'GET /api/trust/check-before-install (single URL/slug)',
  },
  {
    method: 'GET',
    path: '/api/trust/listings/:slug/evidence.json',
    routeKey: 'GET /api/trust/listings/:slug/evidence.json',
    description: 'Full dual-score evidence JSON export for one listing',
    freeAlternative: 'GET /api/trust/listings/{slug} (summary scores only)',
  },
  {
    method: 'GET',
    path: '/api/trust/dataset.json',
    routeKey: 'GET /api/trust/dataset.json',
    description: 'Bulk published catalogue export (paginated)',
    freeAlternative: 'GET /api/trust/listings.json (capped directory)',
  },
  {
    method: 'POST',
    path: '/api/mcp/paid',
    routeKey: 'POST /api/mcp/paid',
    description: 'High-rate MCP Streamable HTTP beyond the free rate limit',
    freeAlternative: 'POST /api/mcp (search, lookup, check_before_install at free rate limits)',
  },
];

export function x402Enabled(env: X402Env): boolean {
  const v = env.X402_ENABLED?.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

export function x402PriceUsd(env: X402Env): number {
  const raw = env.X402_PRICE_USD?.trim();
  if (!raw) return X402_DEFAULT_PRICE_USD;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 100) return X402_DEFAULT_PRICE_USD;
  return n;
}

/** Dollar string for x402 middleware, e.g. "$0.01". */
export function x402PriceDollar(env: X402Env): string {
  const n = x402PriceUsd(env);
  // Keep two decimals for USDC-facing display; middleware accepts $ form.
  return `$${n.toFixed(2)}`;
}

export function x402AmountAtomic(env: X402Env): string {
  // USDC has 6 decimals.
  return String(Math.round(x402PriceUsd(env) * 1_000_000));
}

export function x402Network(env: X402Env): string {
  const raw = env.X402_NETWORK?.trim();
  if (raw === X402_NETWORK_SEPOLIA || raw === 'base-sepolia' || raw === 'sepolia') {
    return X402_NETWORK_SEPOLIA;
  }
  if (raw === X402_NETWORK_MAINNET || raw === 'base' || raw === 'mainnet') {
    return X402_NETWORK_MAINNET;
  }
  return X402_NETWORK_MAINNET;
}

export function x402Asset(env: X402Env): string {
  return x402Network(env) === X402_NETWORK_SEPOLIA ? X402_USDC_BASE_SEPOLIA : X402_USDC_BASE;
}

export function x402PayTo(env: X402Env): string | null {
  const addr = env.X402_PAY_TO?.trim();
  if (!addr || !/^0x[a-fA-F0-9]{40}$/.test(addr)) return null;
  return addr;
}

export function x402BatchMax(env: X402Env): number {
  const n = Number(env.X402_BATCH_MAX ?? X402_BATCH_MAX);
  if (!Number.isFinite(n) || n < 2) return X402_BATCH_MAX;
  return Math.min(Math.floor(n), 100);
}

export function x402FreeMcpPerHour(env: X402Env): number {
  const n = Number(env.X402_FREE_MCP_PER_HOUR ?? X402_FREE_MCP_PER_HOUR);
  if (!Number.isFinite(n) || n < 1) return X402_FREE_MCP_PER_HOUR;
  return Math.min(Math.floor(n), 10_000);
}

export function isX402PaidPath(pathname: string): boolean {
  if (pathname === '/api/trust/check-batch') return true;
  if (pathname === '/api/trust/dataset.json') return true;
  if (pathname === '/api/mcp/paid') return true;
  if (/^\/api\/trust\/listings\/[^/]+\/evidence\.json$/.test(pathname)) return true;
  return false;
}

export function buildWellKnownX402(origin: string, env: X402Env): Record<string, unknown> {
  const base = origin.replace(/\/$/, '');
  const network = x402Network(env);
  const asset = x402Asset(env);
  const amount = x402AmountAtomic(env);
  const payTo = x402PayTo(env) || '0x0000000000000000000000000000000000000000';
  const price = x402PriceDollar(env);
  return {
    x402Version: 2,
    enabled: x402Enabled(env),
    enforcement: 'cloudflare-monetization-gateway',
    facilitator: 'coinbase-cdp',
    resources: X402_PAID_ROUTES.map((r) => ({
      resource: `${base}${r.path.replace(':slug', '{slug}')}`,
      method: r.method,
      description: `${r.description} (${price} USDC per successful call)`,
      accepts: [
        {
          scheme: 'exact',
          network,
          asset,
          amount,
          payTo,
          maxTimeoutSeconds: 60,
        },
      ],
    })),
    mcp: `${base}/api/mcp`,
    llms: `${base}/llms.txt`,
    openapi: `${base}/openapi.json`,
    gatewayRules: X402_PAID_ROUTES.map((r) => ({
      method: r.method,
      url: r.path.replace(':slug', '*'),
      priceUsd: x402PriceUsd(env),
      atomicUnits: Number(amount),
      audience: 'Everyone',
      scheme: 'exact',
    })),
    pricing: {
      currency: 'USDC',
      network,
      pricePerCallUsd: x402PriceUsd(env),
      free: [
        'Public HTML pages',
        'GET /api/trust/check-before-install',
        'POST /api/mcp tools: search, lookup, check_before_install (free rate limit)',
      ],
      paid: X402_PAID_ROUTES.map((r) => ({
        path: r.path,
        method: r.method,
        priceUsd: x402PriceUsd(env),
        description: r.description,
      })),
    },
  };
}
