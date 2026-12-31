/**
 * Sql wrapper that counts queries — used by Round 9 perf acceptance tests.
 */

import type { Sql, SqlQueryResult } from './sql';

export type CountingSql = Sql & {
  queryCount: number;
  queries: string[];
  reset(): void;
};

export function createCountingSql(inner: Sql): CountingSql {
  const queries: string[] = [];
  const wrap: CountingSql = {
    get queryCount() {
      return queries.length;
    },
    get queries() {
      return queries;
    },
    reset() {
      queries.length = 0;
    },
    async query<T = Record<string, unknown>>(
      text: string,
      params?: unknown[],
    ): Promise<SqlQueryResult<T>> {
      queries.push(text.replace(/\s+/g, ' ').trim());
      return inner.query<T>(text, params);
    },
    transaction: inner.transaction
      ? async <T>(fn: (tx: Sql) => Promise<T>): Promise<T> => {
          queries.push('BEGIN');
          return inner.transaction!(async (tx) => {
            const countingTx: Sql = {
              query: async <U>(text: string, params?: unknown[]) => {
                queries.push(text.replace(/\s+/g, ' ').trim());
                return tx.query<U>(text, params);
              },
            };
            return fn(countingTx);
          });
        }
      : undefined,
  };
  return wrap;
}
