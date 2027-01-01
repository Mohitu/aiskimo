/**
 * Minimal KV surface used by sitemap / alternatives caches.
 * Compatible with Cloudflare Workers KVNamespace and in-memory test doubles.
 */

export type CacheKvMetadata = Record<string, string>;

export interface CacheKvGetResult {
  value: string | null;
  metadata: CacheKvMetadata | null;
}

export type CacheKvListResult = {
  keys: Array<{ name: string }>;
  list_complete?: boolean;
  cursor?: string;
};

export interface CacheKv {
  get(key: string): Promise<string | null>;
  getWithMetadata(key: string): Promise<CacheKvGetResult>;
  put(
    key: string,
    value: string,
    options?: { metadata?: CacheKvMetadata; expirationTtl?: number },
  ): Promise<void>;
  list?(options: {
    prefix: string;
    cursor?: string;
    limit?: number;
  }): Promise<CacheKvListResult>;
}

/** In-memory KV for unit tests. */
export function createMemoryCacheKv(): CacheKv & {
  store: Map<string, { value: string; metadata: CacheKvMetadata | null }>;
} {
  const store = new Map<string, { value: string; metadata: CacheKvMetadata | null }>();
  return {
    store,
    async get(key) {
      return store.get(key)?.value ?? null;
    },
    async getWithMetadata(key) {
      const row = store.get(key);
      if (!row) return { value: null, metadata: null };
      return { value: row.value, metadata: row.metadata };
    },
    async put(key, value, options) {
      store.set(key, { value, metadata: options?.metadata ?? null });
      void options?.expirationTtl;
    },
    async list(options) {
      const keys = [...store.keys()]
        .filter((name) => name.startsWith(options.prefix))
        .map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
}

/** Wrap a CacheKv and count put() calls (for Free-plan write-budget tests). */
export function createCountingCacheKv(inner: CacheKv = createMemoryCacheKv()): CacheKv & {
  putCount: number;
  resetPuts: () => void;
  inner: CacheKv;
} {
  let putCount = 0;
  return {
    inner,
    get putCount() {
      return putCount;
    },
    resetPuts() {
      putCount = 0;
    },
    get: (key) => inner.get(key),
    getWithMetadata: (key) => inner.getWithMetadata(key),
    async put(key, value, options) {
      putCount += 1;
      await inner.put(key, value, options);
    },
    list: inner.list ? (options) => inner.list!(options) : undefined,
  };
}

/** Adapt a Workers KVNamespace (or undefined) to CacheKv. */
export function asCacheKv(ns: unknown): CacheKv | undefined {
  if (!ns || typeof ns !== 'object') return undefined;
  const kv = ns as {
    get: (key: string, type?: string) => Promise<string | null>;
    getWithMetadata: (
      key: string,
      opts?: { type: string },
    ) => Promise<{ value: string | null; metadata: unknown }>;
    put: (
      key: string,
      value: string,
      options?: { metadata?: unknown; expirationTtl?: number },
    ) => Promise<void>;
    list?: (options: {
      prefix: string;
      cursor?: string;
      limit?: number;
    }) => Promise<CacheKvListResult>;
  };
  if (typeof kv.get !== 'function' || typeof kv.put !== 'function') return undefined;
  return {
    get: (key) => kv.get(key, 'text'),
    async getWithMetadata(key) {
      if (typeof kv.getWithMetadata === 'function') {
        const row = await kv.getWithMetadata(key, { type: 'text' });
        const meta =
          row.metadata && typeof row.metadata === 'object'
            ? (row.metadata as CacheKvMetadata)
            : null;
        return { value: row.value, metadata: meta };
      }
      const value = await kv.get(key, 'text');
      return { value, metadata: null };
    },
    put: (key, value, options) => kv.put(key, value, options),
    list: kv.list ? (options) => kv.list!(options) : undefined,
  };
}
