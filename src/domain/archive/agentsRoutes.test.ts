import { describe, expect, it } from 'vitest';
import { agentsHtmlRedirect } from './agentsRoutes';

describe('/agents HTML routes', () => {
  it('301s /agents and /agents/:id to archive paths (relative Location)', () => {
    expect(agentsHtmlRedirect('/agents')).toEqual({
      status: 301,
      location: '/archive/agents',
    });
    expect(agentsHtmlRedirect('/agents/')).toEqual({
      status: 301,
      location: '/archive/agents',
    });
    expect(agentsHtmlRedirect('/agents/AbC123')).toEqual({
      status: 301,
      location: '/archive/agents/AbC123',
    });
    expect(agentsHtmlRedirect('/agents/AbC123.md')).toEqual({
      status: 301,
      location: '/archive/agents/AbC123.md',
    });
    expect(agentsHtmlRedirect('/agents.md')).toEqual({
      status: 301,
      location: '/archive/agents.md',
    });
  });

  it('does not claim admin or unrelated paths', () => {
    expect(agentsHtmlRedirect('/admin')).toBeNull();
    expect(agentsHtmlRedirect('/archive/agents')).toBeNull();
    expect(agentsHtmlRedirect('/l/chatgpt')).toBeNull();
  });
});
