import { describe, expect, it } from 'vitest';
import { clipTitle } from './title';

describe('clipTitle', () => {
  it('leaves short titles unchanged', () => {
    expect(clipTitle('Privacy · AIskimo')).toBe('Privacy · AIskimo');
  });

  it('never exceeds max length and prefers a word boundary', () => {
    const long =
      'Is Extremely Verbose Enterprise Orchestration Platform safe? Security and privacy check | AIskimo';
    const out = clipTitle(long, 60);
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toMatch(/\s…$/);
  });
});
