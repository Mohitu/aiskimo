import { describe, expect, it } from 'vitest';
import { createTimingTracker, formatServerTiming } from './serverTiming';

describe('serverTiming', () => {
  it('formats cache/kv/db/render marks', () => {
    expect(
      formatServerTiming({ cache: 'miss', kv: 12.34, db: 0, render: 5 }),
    ).toBe('cache;desc="miss", kv;dur=12.3, db;dur=0.0, render;dur=5.0');
  });

  it('tracks durations via mark/end', async () => {
    const t = createTimingTracker();
    t.mark('kv');
    await new Promise((r) => setTimeout(r, 5));
    t.end('kv');
    t.setCache('hit');
    const header = t.header();
    expect(header).toContain('cache;desc="hit"');
    expect(header).toMatch(/kv;dur=\d+\.\d/);
    expect(header).not.toContain('db;');
  });
});
