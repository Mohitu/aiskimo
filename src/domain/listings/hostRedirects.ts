/**
 * Apex + HTTPS canonicalization for the Worker edge.
 * Only aiskimo.com and www.aiskimo.com are eligible; every other host
 * (loopback, workers.dev, version preview hosts) is left alone.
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

/** Production apex hosts that receive www/https redirects and HSTS. */
export function isCanonicalAiskimoHost(
  hostname: string,
  apexHost: string = CANONICAL_APEX_HOST,
): boolean {
  const host = hostname.toLowerCase();
  return host === apexHost || host === `www.${apexHost}`;
}

/** HSTS value for production apex hosts; null for every other host. */
export function hstsHeaderForHost(
  hostname: string,
  apexHost: string = CANONICAL_APEX_HOST,
): string | null {
  return isCanonicalAiskimoHost(hostname, apexHost) ? 'max-age=31536000' : null;
}

/**
 * When the request should move to https://aiskimo.com/<path><?query>, return that
 * absolute URL. Otherwise null (no redirect).
 *
 * Rules (allowlist — only production apex hosts):
 * - www.aiskimo.com → https://aiskimo.com (same path + query)
 * - http://aiskimo.com → https://aiskimo.com
 * - every other host is untouched (127.0.0.1, localhost, *.workers.dev, previews)
 */
export function apexHttpsRedirectUrl(
  req: Request,
  apexHost: string = CANONICAL_APEX_HOST,
): string | null {
  const url = new URL(req.url);
  const host = url.hostname.toLowerCase();
  if (!isCanonicalAiskimoHost(host, apexHost)) return null;

  const scheme = requestScheme(req, url);
  const needsApex = host === `www.${apexHost}`;
  const needsHttps = scheme === 'http';
  if (!needsApex && !needsHttps) return null;

  return `https://${apexHost}${url.pathname}${url.search}`;
}
