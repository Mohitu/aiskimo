import { describe, expect, it } from 'vitest';
import {
  assertPublicHttpsUrl,
  assertPublicHttpsUrlResolved,
  isBlockedRedirectUrl,
  isPrivateIp,
} from './publicUrl';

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

  it('rejects hostnames that resolve to private addresses', async () => {
    expect(isPrivateIp('10.1.2.3')).toBe(true);
    await expect(
      assertPublicHttpsUrlResolved('https://evil.example/', 'url', async () => ['10.0.0.8']),
    ).rejects.toThrow(/private_resolved/);
  });

  it('fails closed when DNS returns no addresses', async () => {
    await expect(
      assertPublicHttpsUrlResolved('https://missing.example/', 'url', async () => []),
    ).rejects.toThrow(/dns_empty/);
  });

  it('fails closed when DNS lookup throws', async () => {
    await expect(
      assertPublicHttpsUrlResolved('https://broken.example/', 'url', async () => {
        throw new Error('SERVFAIL');
      }),
    ).rejects.toThrow(/dns_failed/);
  });

  it('does not treat hostnames starting with fc/fd as IPv6 ULA', () => {
    expect(() => assertPublicHttpsUrl('https://fcbarcelona.com/')).not.toThrow();
    expect(() => assertPublicHttpsUrl('https://fdcorp.example/')).not.toThrow();
    expect(isPrivateIp('fc00::1')).toBe(true);
    expect(isPrivateIp('fd12::1')).toBe(true);
    expect(isPrivateIp('fcbarcelona.com')).toBe(false);
  });
});
