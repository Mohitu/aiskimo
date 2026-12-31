/**
 * Hexdiv database REST API client — works from Cloudflare Workers without TCP.
 * Docs: https://hexdiv.com/docs/databases
 *
 * Prefer Hyperdrive + direct Postgres for SSR hot paths; REST is the portable
 * fallback (Plus plan+, service key). Enable REST on the database Connection tab.
 *
 * This client covers the read/write patterns the Trust Index needs via PostgREST-style
 * filters. Complex SQL (rate-limit arrays, ANY()) uses the direct driver instead.
 */

export interface HexdivRestConfig {
  /** Database name as shown in Hexdiv, e.g. main or the hx_ id slug used in /rest/v1/<database>/ */
  database: string;
  /** hxk_svc_… service key (secret). Never the anon key for writes. */
  serviceKey: string;
  origin?: string;
}

export function hexdivRestBase(cfg: HexdivRestConfig): string {
  const origin = (cfg.origin || 'https://hexdiv.com').replace(/\/$/, '');
  return `${origin}/rest/v1/${encodeURIComponent(cfg.database)}`;
}

export async function hexdivRestGet<T>(
  cfg: HexdivRestConfig,
  table: string,
  query: string,
): Promise<T[]> {
  const url = `${hexdivRestBase(cfg)}/${table}?${query}`;
  const res = await fetch(url, {
    headers: {
      apikey: cfg.serviceKey,
      authorization: `Bearer ${cfg.serviceKey}`,
      accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Hexdiv REST GET ${table} failed: HTTP ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as T[];
}

export async function hexdivRestInsert<T>(
  cfg: HexdivRestConfig,
  table: string,
  row: Record<string, unknown>,
): Promise<T> {
  const url = `${hexdivRestBase(cfg)}/${table}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: cfg.serviceKey,
      authorization: `Bearer ${cfg.serviceKey}`,
      'content-type': 'application/json',
      prefer: 'return=representation',
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    throw new Error(`Hexdiv REST POST ${table} failed: HTTP ${res.status} ${await res.text()}`);
  }
  const rows = (await res.json()) as T[];
  return rows[0];
}
