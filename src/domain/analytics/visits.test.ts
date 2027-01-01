import { describe, expect, it, beforeEach } from 'vitest';
import {
  classifyVisit,
  isExcludedVisitor,
  isValidVisitsPayload,
  sydneyParts,
} from '@/domain/analytics/visits';
import {
  bufferCheckVerdict,
  bufferVisit,
  flushVisitsIfNeeded,
  peekPendingForTests,
  readVisitsPayload,
  resetVisitsBufferForTests,
  type VisitsKv,
} from '@/domain/analytics/visitsStore';

function memKv(seed?: Record<string, string>): VisitsKv & { store: Map<string, string> } {
  const store = new Map(Object.entries(seed ?? {}));
  return {
    store,
    async get(key) {
      return store.get(key) ?? null;
    },
    async put(key, value) {
      store.set(key, value);
    },
  };
}

describe('visit classification', () => {
  it('groups mcp / api / assistants / crawlers and skips visits endpoint', () => {
    expect(classifyVisit('/api/mcp', 'ClaudeBot/1.0')).toMatchObject({ group: 'mcp' });
    expect(classifyVisit('/api/trust/listings.json', 'GPTBot')).toMatchObject({ group: 'api' });
    expect(classifyVisit('/llms.txt', 'curl/8')).toMatchObject({ group: 'api' });
    expect(classifyVisit('/tools/botpress/safety', 'ChatGPT-User')).toMatchObject({
      group: 'assistants',
      bot: 'ChatGPT-User',
    });
    expect(classifyVisit('/', 'Mozilla GPTBot')).toMatchObject({ group: 'crawlers', bot: 'GPTBot' });
    expect(classifyVisit('/api/trust/visits', 'GPTBot')).toBeNull();
    expect(classifyVisit('/', 'Mozilla/5.0 Chrome')).toMatchObject({ group: 'human' });
    expect(classifyVisit('/aiskimo-ui.js', 'Mozilla/5.0 Chrome')).toBeNull();
  });

  it('never counts human visits toward AI total', () => {
    resetVisitsBufferForTests();
    expect(bufferVisit('/', 'Mozilla/5.0 (Macintosh) Chrome/120')).toBe(true);
    expect(peekPendingForTests().totalDelta).toBe(0);
  });

  it('excludes own scanners and test browsers', () => {
    expect(isExcludedVisitor('AIskimo-Scanner/1.0')).toBe(true);
    expect(isExcludedVisitor('Playwright/1.0')).toBe(true);
    expect(isExcludedVisitor('aiskimo-test')).toBe(true);
    expect(isExcludedVisitor('GPTBot')).toBe(false);
  });
});

describe('visits store', () => {
  beforeEach(() => {
    resetVisitsBufferForTests();
  });

  it('buffers without writing KV until flush is enabled', async () => {
    const kv = memKv();
    expect(bufferVisit('/api/mcp', 'ClaudeBot')).toBe(true);
    expect(bufferVisit('/', 'GPTBot')).toBe(true);
    bufferCheckVerdict('pass');
    expect(peekPendingForTests().totalDelta).toBe(2);
    expect(await flushVisitsIfNeeded(kv, {}, { force: true })).toBe(false);
    expect(kv.store.size).toBe(0);

    expect(await flushVisitsIfNeeded(kv, { AISKIMO_VISITS_KV_WRITE: '1' }, { force: true })).toBe(
      true,
    );
    expect(kv.store.has('visits:v1:rollup')).toBe(true);
  });

  it('surfaces counts from KV after a single write-enabled flush', async () => {
    const kv = memKv();
    expect(bufferVisit('/api/mcp', 'ClaudeBot')).toBe(true);
    expect(bufferVisit('/llms.txt', 'GPTBot')).toBe(true);
    expect(bufferVisit('/', 'Mozilla/5.0 Chrome')).toBe(true); // human: not in total
    expect(await flushVisitsIfNeeded(kv, { AISKIMO_VISITS_KV_WRITE: '1' }, { force: true })).toBe(
      true,
    );
    resetVisitsBufferForTests();
    const payload = await readVisitsPayload(kv);
    expect(payload.total).toBe(2);
    expect(payload.hours.some((n) => n > 0)).toBe(true);
  });

  it('builds a client-valid payload once days exist', async () => {
    bufferVisit('/llms.txt', 'OAI-SearchBot');
    bufferVisit('/', 'Claude-User');
    bufferCheckVerdict('unknown');
    const payload = await readVisitsPayload(undefined);
    expect(payload.total).toBe(2);
    expect(payload.hours.length).toBeGreaterThan(0);
    expect(payload.checks[7].unknown).toBeGreaterThan(0);
    // days only include completed days; today is in hours/bots/checks.
    // Client needs days.length > 0 — seed a completed day via pending.days.
    const { day } = sydneyParts();
    // Force a past day row by buffering with a mocked clock is hard; instead
    // inject via pending after reset pattern: put yesterday manually.
    const p = peekPendingForTests();
    p.days['2026-12-30'] = [1, 0, 0, 0, 0];
    p.dirty = true;
    const full = await readVisitsPayload(undefined);
    expect(isValidVisitsPayload(full)).toBe(true);
    expect(full.days.some((d) => d[0] === '2026-12-30')).toBe(true);
    void day;
  });
});
