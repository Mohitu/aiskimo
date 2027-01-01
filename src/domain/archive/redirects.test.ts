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

  it('redirects profiles, posts and threads with case preserved', () => {
    expect(archiveRedirectFor('GET', '/api/agents/profiles/AbC123', '')).toEqual({
      kind: 'redirect',
      status: 301,
      location: '/api/v1/archive/agents/profiles/AbC123',
    });
    expect(archiveRedirectFor('GET', '/api/agents/profiles/AbC123/jobs', '')).toEqual({
      kind: 'redirect',
      status: 301,
      location: '/api/v1/archive/agents/profiles/AbC123/jobs',
    });
    expect(archiveRedirectFor('GET', '/api/agents/posts/Post_9', '')).toEqual({
      kind: 'redirect',
      status: 301,
      location: '/api/v1/archive/agents/posts/Post_9',
    });
    expect(archiveRedirectFor('GET', '/api/agents/threads', '')).toEqual({
      kind: 'redirect',
      status: 301,
      location: '/api/v1/archive/threads',
    });
    expect(archiveRedirectFor('GET', '/api/agents/threads/ThX', '')).toEqual({
      kind: 'redirect',
      status: 301,
      location: '/api/v1/archive/agents/threads/ThX',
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

  it('canonicalises Trust Index paths but preserves archive case', () => {
    expect(canonicalRedirect('https://aiskimo.com', '/Methodology/', '')).toBe(
      'https://aiskimo.com/methodology',
    );
    expect(canonicalRedirect('https://aiskimo.com', '/l/ChatGPT', '')).toBe(
      'https://aiskimo.com/tools/chatgpt/safety',
    );
    expect(canonicalRedirect('https://aiskimo.com', '/api/agents/profiles/AbC', '')).toBeNull();
    expect(canonicalRedirect('https://aiskimo.com', '/archive/Does-Not-Exist/', '')).toBe(
      'https://aiskimo.com/archive/Does-Not-Exist',
    );
  });
});
