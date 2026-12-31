import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('client shell', () => {
  it('does not ship the demo agent feed (Scout/Atlas/Pixel)', () => {
    const src = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
    expect(src).not.toContain('Scout');
    expect(src).not.toContain('Atlas');
    expect(src).not.toContain('Pixel');
    expect(src).not.toContain('mock/accounts');
    expect(src).not.toContain("'/agents'");
    expect(src).toContain('/archive/agents');
  });
});
