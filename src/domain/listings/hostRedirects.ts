/**
 * Apex + HTTPS canonicalization for the Worker edge.
 * Preview hosts (*.workers.dev) and local loopback are left alone.
 */

export const CANONICAL_APEX_HOST = 'aiskimo.com';

function requestScheme(req: Request, url: URL): 'http' | 'https' {
  const forwarded = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwarded === 'http' || forwarded === 'https') return forwarded;
  const visitor = req.headers.get('cf-visitor');
  if (visitor) {
    try {
      const parsed = JSON.parse(visitor) as { scheme?: string };
      if (parsed.scheme === 'http' || parsed.scheme === 'https') return parsed.scheme;
    } catch {
      /* ignore malformed cf-visitor */
    }
  }
  return url.protocol === 'http:' ? 'http' : 'https';
}

/** True for Cloudflare workers.dev preview hostnames. */
export function isWorkersDevHost(hostname: string): boolean {
  return hostname === 'workers.dev' || hostname.endsWith('.workers.dev');
}

/**
 * When the request should move to https://aiskimo.com/<path><?query>, return that
 * absolute URL. Otherwise null (no redirect).
 *
 * Rules:
 * - www.aiskimo.com → https://aiskimo.com (same path + query)
 * - http → https (same host unless also www, then apex)
 * - *.workers.dev and localhost left alone
 */
export function apexHttpsRedirectUrl(
  req: Request,
  apexHost: string = CANONICAL_APEX_HOST,
): string | null {
  const url = new URL(req.url);
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1') return null;
  if (isWorkersDevHost(host)) return null;

  const scheme = requestScheme(req, url);
  const wwwHost = `www.${apexHost}`;
  const needsApex = host === wwwHost;
  const needsHttps = scheme === 'http';
  if (!needsApex && !needsHttps) return null;

  const targetHost = needsApex ? apexHost : host;
  return `https://${targetHost}${url.pathname}${url.search}`;
}
