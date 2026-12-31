import { describe, expect, it } from 'vitest';
import { robotsNoindexForHost } from './requestHost';

describe('robotsNoindexForHost', () => {
  it('is decided only from the current request hostname', () => {
    expect(robotsNoindexForHost('aiskimo-preview.workers.dev')).toBe(true);
    expect(robotsNoindexForHost('aiskimo.com')).toBe(false);
    expect(robotsNoindexForHost('AISKIMO.WORKERS.DEV')).toBe(true);
  });
});
