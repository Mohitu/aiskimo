import { describe, expect, it } from 'vitest';
import { assertPublicHttpsUrl, isBlockedRedirectUrl } from './publicUrl';

describe('assertPublicHttpsUrl', () => {
  it('allows public https hosts', () => {
    expect(assertPublicHttpsUrl('https://example.com/a').hostname).toBe('example.com');
  });

  it('blocks loopback and private ranges', () => {
    expect(() => assertPublicHttpsUrl('https://127.0.0.1/')).toThrow(/private/);
    expect(() => assertPublicHttpsUrl('https://10.0.0.1/')).toThrow(/private/);
    expect(() => assertPublicHttpsUrl('https://192.168.1.1/')).toThrow(/private/);
    expect(() => assertPublicHttpsUrl('https://169.254.169.254/')).toThrow(/private/);
    expect(() => assertPublicHttpsUrl('http://example.com/')).toThrow(/https/);
  });

  it('flags blocked redirects', () => {
    expect(isBlockedRedirectUrl('https://localhost/x')).toBe(true);
    expect(isBlockedRedirectUrl('https://example.com')).toBe(false);
  });
});
