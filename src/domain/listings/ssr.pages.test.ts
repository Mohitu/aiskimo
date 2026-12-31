import { describe, expect, it } from 'vitest';
import { renderHome, renderListing, renderMethodology, renderBadgeSvg } from '@/ssr/pages';
import type { Listing } from '@/domain/listings/types';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';

function sampleListing(): Listing {
  const checks: CheckResult[] = [
    {
      id: 'https_tls',
      pillar: 'security',
      status: 'pass',
      summary: 'ok',
      evidence: { reachable: true },
      ...(() => {
        const p = pointsForStatus('pass', 20);
        return { points: p.points, maxPoints: 20, scoringNote: p.scoringNote };
      })(),
    },
    {
      id: 'privacy_policy',
      pillar: 'trust',
      status: 'warn',
      summary: 'missing',
      evidence: {},
      ...(() => {
        const p = pointsForStatus('warn', 20);
        return { points: p.points, maxPoints: 20, scoringNote: p.scoringNote };
      })(),
    },
  ];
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
    trust: buildDualReport(checks, '2026-06-01T00:00:00.000Z'),
  };
}

describe('SSR pages (existing Aiskimo look)', () => {
  it('uses Instrument stack and existing navy/surface language', () => {
    const html = renderHome('https://aiskimo.com', [sampleListing()]);
    expect(html).toContain('Instrument Sans');
    expect(html).toContain('Instrument Serif');
    expect(html).toContain('#0E1B3D');
    expect(html).toContain('#F4F7FA');
    expect(html).toContain('Aiskimo');
    expect(html).toContain('AI×CYBER');
    expect(html).not.toContain('Fraunces');
    expect(html).not.toContain('IBM Plex');
  });

  it('listing page shows dual scores and deeper-review CTA', () => {
    const listing = sampleListing();
    const html = renderListing('https://aiskimo.com', listing, [listing]);
    expect(html).toContain('Security breakdown');
    expect(html).toContain('Trust breakdown');
    expect(html).toContain('Request a deeper security review');
    expect(html).toContain('/methodology');
  });

  it('methodology and badge keep product credit', () => {
    expect(renderMethodology('https://aiskimo.com')).toContain('aixcyber.com');
    const svg = renderBadgeSvg(sampleListing());
    expect(svg).toContain('Security checked by');
    expect(svg).toContain('AI×CYBER');
  });
});
