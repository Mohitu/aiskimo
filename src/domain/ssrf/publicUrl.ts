/**
 * Reject URLs that resolve to private / loopback / link-local / metadata hosts.
 * Used for listing submissions, MCP endpoints, and outbound check redirects.
 */

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

function isPrivateIpv4(hostname: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!m) return false;
  const parts = m.slice(1).map(Number);
  if (parts.some((n) => n > 255)) return true;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isPrivateIpv6(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === '::1') return true;
  if (h.startsWith('fc') || h.startsWith('fd')) return true; // ULA
  if (h.startsWith('fe80')) return true; // link-local
  return false;
}

export function assertPublicHttpsUrl(raw: string, label = 'url'): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`${label}_invalid`);
  }
  if (u.protocol !== 'https:') throw new Error(`${label}_https_required`);
  const host = u.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(host)) throw new Error(`${label}_private_host`);
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    throw new Error(`${label}_private_host`);
  }
  if (isPrivateIpv4(host) || isPrivateIpv6(host)) throw new Error(`${label}_private_host`);
  return u;
}

export function isBlockedRedirectUrl(raw: string): boolean {
  try {
    assertPublicHttpsUrl(raw, 'redirect');
    return false;
  } catch {
    return true;
  }
}
