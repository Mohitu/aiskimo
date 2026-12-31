/** Node.js `pg` adapter implementing `Sql` for scripts, seed, and migrations. */

import pg from 'pg';
import type { Sql, SqlQueryResult } from './sql';
import { assertDatabaseUrl } from './sql';

export function createPgSql(connectionString = process.env.DATABASE_URL): Sql & { end(): Promise<void> } {
  const url = assertDatabaseUrl(connectionString);
  const pool = new pg.Pool({
    connectionString: url,
    ssl: url.includes('sslmode=disable') ? false : { rejectUnauthorized: true },
    max: 5,
  });

  return {
    async query<T>(text: string, params?: unknown[]): Promise<SqlQueryResult<T>> {
      const result = await pool.query(text, params);
      return { rows: result.rows as T[], rowCount: result.rowCount ?? result.rows.length };
    },
    async end() {
      await pool.end();
    },
  };
}
