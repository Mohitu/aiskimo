/**
 * Tiny SQL helper interface so Node (pg) and the Cloudflare Worker
 * (Hyperdrive / postgres.js, or Hexdiv REST) share the same repository code.
 */

export interface SqlQueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<SqlQueryResult<T>>;
  /**
   * Run work inside a real DB transaction.
   * Required for postgres.js (raw BEGIN is rejected when the pool has started work).
   */
  transaction?<T>(fn: (tx: Sql) => Promise<T>): Promise<T>;
}

/** Convert $1-style params to Hexdiv/PostgREST filter usage is separate; this is for drivers. */
export function assertDatabaseUrl(url: string | undefined): string {
  if (!url) throw new Error('DATABASE_URL is not set (Hexdiv: hexdiv db url <name>).');
  return url;
}
