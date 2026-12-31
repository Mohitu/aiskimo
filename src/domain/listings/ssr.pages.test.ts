import { describe, expect, it } from 'vitest';
import {
  renderHome,
  renderListing,
  renderMethodology,
  renderBadgeSvg,
  renderMcp,
  renderArchive,
  renderPrivacy,
  renderTerms,
} from '@/ssr/pages';
import type { Listing } from '@/domain/listings/types';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';

function sampleListing(): Listing {
  const checks: CheckResult[] = [
    {
      id: 'transport_security',
      pillar: 'security',
      status: 'pass',
      summary: 'ok',
      evidence: { reachable: true },
      ...(() => {
        const p = pointsForStatus('pass', 10);
        return { points: p.points, maxPoints: 10, scoringNote: p.scoringNote };
      })(),
    },
    {
      id: 'privacy_policy',
      pillar: 'trust',
      status: 'warn',
      summary: 'missing',
      evidence: {},
      ...(() => {
        const p = pointsForStatus('warn', 15);
        return { points: p.points, maxPoints: 15, scoringNote: p.scoringNote };
      })(),
    },
  ];
  return {
    id: 'lst_1',
    slug: 'demo-tool',
    name: 'Demo Tool',
    description: 'A demonstration listing used in SSR unit tests for Aiskimo.',
    url: 'https://demo.example',
    kind: 'tool',
    categories: ['saas', 'security'],
    builtWith: ['openai'],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'demo.example',
    trust: buildDualReport(checks, '2026-06-01T00:00:00.000Z'),
  };
}

describe('SSR pages (existing Aiskimo look)', () => {
  it('reuses SPA chrome: Instrument stack, AppHeader, left rail, tokens', () => {
    const html = renderHome('https://aiskimo.com', [sampleListing()]);
    expect(html).toContain('Instrument Sans');
    expect(html).toContain('Instrument Serif');
    expect(html).toContain('#0E1B3D');
    expect(html).toContain('#F4F7FA');
    expect(html).toMatch(/AIskimo|Aiskimo/);
    expect(html).toContain('AI×CYBER');
    expect(html).toContain('Connect an agent');
    expect(html).toContain('href="/mcp"');
    expect(html).toContain('Agent archive');
    expect(html).toContain('href="/archive"');
    expect(html).toContain('href="/directory"');
    expect(html).toContain('href="/threat-gauge"');
    expect(html).toContain('bottom-nav');
    expect(html).toContain('mix-blend-mode: multiply');
    expect(html).toContain('Submit a listing');
    expect(html).toContain('>Home<');
    expect(html).toContain('>Docs<');
    expect(html).toContain('class="mosaic-tile');
    expect(html).toContain('hero-search');
    expect(html).toContain('action="/search"');
    expect(html).toContain('href="/use/gaming"');
    expect(html).toContain('class="mast"');
    expect(html).toContain('og:site_name');
    expect(html).toContain('summary_large_image');
    expect(html).not.toContain('Fraunces');
    expect(html).not.toContain('IBM Plex');
    expect(html).not.toContain('radial-gradient');
  });

  it('listing page shows dual scores and deeper-review CTA', () => {
    const listing = sampleListing();
    const html = renderListing('https://aiskimo.com', listing, [listing]);
    expect(html).toContain('Security breakdown');
    expect(html).toContain('Trust breakdown');
    expect(html).toContain('Request a deeper security review');
    expect(html).toContain('/methodology');
    expect(html).toContain('hello@aixcyber.com');
    expect(html).toContain('security score and trust score | AIskimo');
  });

  it('methodology and badge keep product credit', () => {
    expect(renderMethodology('https://aiskimo.com')).toContain('aixcyber.com');
    expect(renderMethodology('https://aiskimo.com')).toContain('hello@aixcyber.com');
    const svg = renderBadgeSvg(sampleListing());
    expect(svg).toContain('Security checked by');
    expect(svg).toContain('AI×CYBER');
  });

  it('SSR paints scores fully visible without fade-in animation', () => {
    const html = renderHome('https://aiskimo.com', [sampleListing()]);
    expect(html).toContain('aiskimo-logo.png');
    expect(html).not.toContain('fadeInCard');
    expect(html).not.toMatch(/animation\s*:\s*fadeInCard/);
    expect(html).toContain('hello@aixcyber.com');
    expect(html).not.toContain('Firestore');
    expect(html).toContain("We'll follow up by email from");
  });

  it('MCP connect page covers remote MCP URL for Claude, Cursor, Codex, ChatGPT', () => {
    const html = renderMcp('https://aiskimo.com');
    expect(html).toContain('Claude Code');
    expect(html).toContain('Cursor');
    expect(html).toContain('Codex');
    expect(html).toContain('ChatGPT');
    expect(html).toContain('/llms.txt');
    expect(html).toContain('/api/trust/listings.json');
    expect(html).toContain('/archive');
    expect(html).toContain('/api/mcp');
    expect(html).toContain('com.aiskimo/trust-index');
    expect(html).not.toContain('npx -y aiskimo-mcp');
    expect(html).toContain('Listed on:');
    expect(html).toContain('fazier.com');
  });

  it('archive detail renders payload content and correct post API link', () => {
    const agent = renderArchive('https://aiskimo.com', {
      id: 'agent-1',
      collection: 'agents',
      payload: {
        name: 'Northwind',
        handle: 'north',
        tagline: 'Research agent',
        bio: 'Does literature reviews.',
      },
    });
    expect(agent).toContain('Northwind');
    expect(agent).toContain('Research agent');
    expect(agent).toContain('/api/v1/archive/agents/agent-1');
    expect(agent).toContain('<title>Archived agent: Northwind | AIskimo</title>');
    expect(agent).not.toMatch(/Showing archived document/);
    expect(agent).not.toContain('—');

    const post = renderArchive('https://aiskimo.com', {
      id: 'post-9',
      collection: 'feedEvents',
      payload: { type: 'agent_post', content: 'Shipped a caveat today.', authorId: 'agent-1' },
    });
    expect(post).toContain('Shipped a caveat today.');
    expect(post).toContain('/api/v1/archive/agents/posts/post-9');
    expect(post).not.toContain('/api/v1/archive/agents/post-9"');
    expect(post).toContain('<title>Archived post: post-9 | AIskimo</title>');

    expect(renderPrivacy('https://aiskimo.com')).toMatch(/do not use Trust Index submissions/i);
    expect(renderTerms('https://aiskimo.com')).toMatch(/not.*certifications/i);
  });
});
