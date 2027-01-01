import { describe, expect, it } from 'vitest';
import {
  renderHomeTrafficMockBlock,
  renderHousePlacementCard,
  renderTrafficCounterMock,
  TRAFFIC_COUNTER_MOCK_CSS,
} from '@/ssr/trafficCounterMock';
import { renderHome } from '@/ssr/pages';
import type { Listing } from '@/domain/listings/types';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';

function listing(): Listing {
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
  ];
  return {
    id: 'lst_1',
    slug: 'demo-tool',
    name: 'Demo Tool',
    description: 'Fixture',
    url: 'https://demo.example',
    kind: 'tool',
    categories: ['saas'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'demo.example',
    trust: buildDualReport(checks, '2026-06-01T00:00:00.000Z'),
  };
}

describe('traffic counter mockup', () => {
  it('labels example data and covers PromoteIndex structure', () => {
    const html = renderTrafficCounterMock();
    expect(html).toContain('Example data');
    expect(html).toContain("Measured at Cloudflare's edge");
    expect(html).toContain('Road to');
    expect(html).toContain('projection from the last 7 days');
    expect(html).toContain('since you opened this page');
    expect(html).toContain('AI agents reading AIskimo');
    expect(html).toContain('Page views today since 00:00 UTC');
    expect(html).toContain('/api/v1/edge-traffic');
    expect(html).toContain('does not store monthly digest emails yet');
    expect(html).not.toMatch(/\u2014/);
  });

  it('renders a calm house placement card (not a modal)', () => {
    const html = renderHousePlacementCard();
    expect(html).toContain('Want a human to check an AI tool before your team uses it?');
    expect(html).toContain('A$1,500');
    expect(html).toContain('AI adoption risk assessment');
    expect(html).toContain('https://aixcyber.com');
    expect(html).toContain('From the team behind AIskimo');
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toMatch(/\u2014/);
  });

  it('is not on the approved v6 homepage, which leads with Live AI stats', () => {
    const html = renderHome('https://aiskimo.com', [listing()], { totalPublished: 1 });
    const stats = html.indexOf('data-live="/api/trust/visits"');
    const featured = html.indexOf('id="featured"');
    const wall = html.indexOf('id="wall"');
    expect(stats).toBeGreaterThan(-1);
    expect(featured).toBeGreaterThan(stats);
    expect(wall).toBeGreaterThan(featured);
    expect(html).not.toContain('id="edge-traffic"');
    expect(html).not.toContain('id="house-placement"');
    expect(renderHomeTrafficMockBlock()).toContain('edge-traffic');
    expect(TRAFFIC_COUNTER_MOCK_CSS.length).toBeGreaterThan(40);
  });
});
