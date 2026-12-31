/** Hashing that works in Node and Cloudflare Workers (Web Crypto). */

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

/**
 * Stable scan id: at most one trust_scans row per listing + methodology version + UTC day.
 * Prevents duplicate scan records when overlapping cron/admin rescans hit the same listing.
 */
export async function deterministicScanId(
  listingId: string,
  version: string,
  checkedAt: string,
): Promise<string> {
  const day = (checkedAt || '').slice(0, 10) || 'unknown';
  const hex = (await sha256Hex(`${listingId}|${version}|${day}`)).slice(0, 16);
  return `chk_${hex}`;
}
