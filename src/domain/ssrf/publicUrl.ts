/**
 * Reject URLs that resolve to private / loopback / link-local / metadata hosts.
 * Used for listing submissions, MCP endpoints, and outbound check redirects.
 *
 * Hostname literals are blocked synchronously. Resolved DNS addresses are
 * checked when a resolver is available (Node) or when Cloudflare `dns`
 * binding is injected.
 */

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

export function isPrivateIpv4(hostname: string): boolean {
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

export function isPrivateIpv6(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  // Only apply IPv6 rules to IPv6 literals (must contain ':').
  // Hostnames like fcbarcelona.com must not be treated as ULA.
  if (!h.includes(':')) return false;
  if (h === '::1') return true;
  if (h === '::') return true;
  if (h.startsWith('fc') || h.startsWith('fd')) return true; // ULA fc00::/7
  if (h.startsWith('fe80')) return true; // link-local
  if (h.startsWith('::ffff:')) {
    const mapped = h.slice('::ffff:'.length);
    if (isPrivateIpv4(mapped)) return true;
  }
  return false;
}

/** DNS-over-HTTPS lookup for Workers (and Node) when node:dns is unavailable. */
export async function cloudflareDohLookup(hostname: string): Promise<string[]> {
  const addrs: string[] = [];
  for (const type of ['A', 'AAAA'] as const) {
    try {
      const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`;
      const res = await fetch(url, { headers: { accept: 'application/dns-json' } });
      if (!res.ok) continue;
      const data = (await res.json()) as { Answer?: Array<{ data?: string; type?: number }> };
      for (const ans of data.Answer ?? []) {
        if (!ans.data) continue;
        if (type === 'A' && ans.type === 1) addrs.push(ans.data);
        if (type === 'AAAA' && ans.type === 28) addrs.push(ans.data);
      }
    } catch {
      /* try next type */
    }
  }
  return addrs;
}

export function isPrivateIp(address: string): boolean {
  const a = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (a.includes(':')) return isPrivateIpv6(a);
  return isPrivateIpv4(a);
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

export type DnsLookup = (hostname: string) => Promise<string[]>;

/** Optional Node dns.lookup / Cloudflare DNS when available. */
export async function resolveHostnameAddresses(
  hostname: string,
  lookup?: DnsLookup,
): Promise<string[]> {
  if (isPrivateIpv4(hostname) || isPrivateIpv6(hostname)) return [hostname];
  if (lookup) {
    try {
      return await lookup(hostname);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`dns_failed:${message}`);
    }
  }
  try {
    // Node: dynamic import so Workers don't bundle dns
    const dns = await import('node:dns/promises');
    const results = await dns.lookup(hostname, { all: true });
    return results.map((r) => r.address);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`dns_failed:${message}`);
  }
}

/**
 * Assert hostname is public AND every resolved address is public.
 * Fail closed: DNS failure or zero addresses blocks the URL.
 */
export async function assertPublicHttpsUrlResolved(
  raw: string,
  label = 'url',
  lookup?: DnsLookup,
): Promise<URL> {
  const u = assertPublicHttpsUrl(raw, label);
  let addrs: string[];
  try {
    addrs = await resolveHostnameAddresses(u.hostname, lookup);
  } catch {
    throw new Error(`${label}_dns_failed`);
  }
  if (!addrs.length) throw new Error(`${label}_dns_empty`);
  for (const addr of addrs) {
    if (isPrivateIp(addr)) throw new Error(`${label}_private_resolved`);
  }
  return u;
}
