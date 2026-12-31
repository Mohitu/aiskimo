import { describe, expect, it } from 'vitest';
import { archiveRedirectFor, canonicalRedirect } from './redirects';

describe('archive redirects', () => {
  it('301s legacy agent reads to archive', () => {
    expect(archiveRedirectFor('GET', '/api/agents/feed', '?limit=10')).toEqual({
      kind: 'redirect',
      status: 301,
      location: '/api/v1/archive/feed?limit=10',
    });
  });

  it('308s similar POST and 405s writes', () => {
    expect(archiveRedirectFor('POST', '/api/agents/similar', '')).toEqual({
      kind: 'redirect',
      status: 308,
      location: '/api/v1/archive/similar',
    });
    expect(archiveRedirectFor('POST', '/api/agents/register', '')).toEqual({
      kind: 'method_not_allowed',
    });
  });

  it('canonicalises trailing slash and uppercase in one hop', () => {
    expect(canonicalRedirect('https://aiskimo.com', '/Methodology/', '')).toBe(
      'https://aiskimo.com/methodology',
    );
    expect(canonicalRedirect('https://aiskimo.com', '/Methodology', '')).toBe(
      'https://aiskimo.com/methodology',
    );
  });
});
