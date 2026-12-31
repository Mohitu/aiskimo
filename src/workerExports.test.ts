/**
 * Cloudflare Workers only allow handler exports from the entry module.
 * A stray `export const` (e.g. sample-rate constants) prevents the runtime from starting.
 *
 * Import path is built at runtime so `tsc` for the app project does not pull
 * `@cloudflare/workers-types` into the SPA typecheck.
 */
import { describe, expect, it } from 'vitest';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

describe('Worker entry exports', () => {
  it('imports only an ExportedHandler default (no stray named runtime exports)', async () => {
    const entry = pathToFileURL(path.resolve('worker/src/index.ts')).href;
    const mod = (await import(entry)) as {
      default: { fetch: unknown; scheduled: unknown };
    };
    const keys = Object.keys(mod).sort();
    expect(keys).toEqual(['default']);
    expect(typeof mod.default).toBe('object');
    expect(typeof mod.default.fetch).toBe('function');
    expect(typeof mod.default.scheduled).toBe('function');
  });
});
