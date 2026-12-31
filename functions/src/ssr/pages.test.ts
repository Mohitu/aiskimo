import { describe, expect, it } from 'vitest';
import { renderHome, renderListing, renderMethodology, renderBadgeSvg } from './pages';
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
  const trust = buildDualReport(checks, '2026-06-01T00:00:00.000Z');
  return {
    id: 'lst_1',
    slug: 'demo-tool',
    name: 'Demo Tool',
    description: 'A demonstration listing used in SSR unit tests for AIskimo.',
    url: 'https://demo.example',
    kind: 'tool',
    categories: ['saas', 'security'],
    builtWith: ['openai'],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'demo.example',
    trust,
  };
}

describe('SSR pages', () => {
  it('home includes brand, dual-score framing and AI×CYBER credit', () => {
    const html = renderHome('https://aiskimo.com', [sampleListing()]);
    expect(html).toMatch(/AIskimo|Aiskimo/);
    expect(html).toContain('AI×CYBER');
    expect(html).toContain('Security and Trust scores');
    expect(html).toContain('Trust');
    expect(html).toContain('Demo Tool');
    expect(html).toContain('<h1');
    expect(html).toContain('#2F6BE8');
    expect(html).toContain('class="pg"');
  });

  it('listing page separates security and trust breakdowns with evidence', () => {
    const listing = sampleListing();
    const html = renderListing('https://aiskimo.com', listing, [listing]);
    expect(html).toContain('Security breakdown');
    expect(html).toContain('Trust breakdown');
    expect(html).toContain('Transport security');
    expect(html).toContain('Privacy policy');
    expect(html).toContain('Request a deeper security review');
    expect(html).toContain('/methodology');
    expect(html).toContain('reachable');
  });

  it('methodology documents weights and limits', () => {
    const html = renderMethodology('https://aiskimo.com');
    expect(html).toContain('Methodology');
    expect(html).toContain('Transport security');
    expect(html).toContain('Privacy policy');
    expect(html).toContain('Out of scope');
    expect(html).toContain('aixcyber.com');
  });

  it('badge carries required wording', () => {
    const svg = renderBadgeSvg(sampleListing());
    expect(svg).toContain('Security checked by');
    expect(svg).toContain('AIskimo');
    expect(svg).toContain('AI×CYBER');
    expect(svg).toContain('SEC');
    expect(svg).toContain('TRU');
  });
});
