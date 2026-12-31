/** Node.js `pg` adapter implementing `Sql` for scripts, seed, and migrations. */

import pg from 'pg';
import type { Sql, SqlQueryResult } from './sql';
import { assertDatabaseUrl } from './sql';

export function createPgSql(connectionString = process.env.DATABASE_URL): Sql & {
  end(): Promise<void>;
} {
  const url = assertDatabaseUrl(connectionString);
  const pool = new pg.Pool({
    connectionString: url,
    ssl: url.includes('sslmode=disable') ? false : { rejectUnauthorized: true },
    max: 5,
  });

  const makeSql = (client: { query: pg.Pool['query'] }): Sql => ({
    async query<T>(text: string, params?: unknown[]): Promise<SqlQueryResult<T>> {
      const result = await client.query(text, params);
      return { rows: result.rows as T[], rowCount: result.rowCount ?? result.rows.length };
    },
  });

  const root: Sql & { end(): Promise<void> } = {
    async query<T>(text: string, params?: unknown[]): Promise<SqlQueryResult<T>> {
      return makeSql(pool).query<T>(text, params);
    },
    async transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(makeSql(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async end() {
      await pool.end();
    },
  };

  return root;
}
