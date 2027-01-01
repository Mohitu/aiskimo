import { writeFileSync } from 'node:fs';
import { renderHome } from '@/ssr/pages';
import type { Listing } from '@/domain/listings/types';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';

function sample(i: number): Listing {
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
      status: 'pass',
      summary: 'ok',
      evidence: {},
      ...(() => {
        const p = pointsForStatus('pass', 15);
        return { points: p.points, maxPoints: 15, scoringNote: p.scoringNote };
      })(),
    },
  ];
  const kinds = ['tool', 'agent', 'mcp_server'] as const;
  return {
    id: `lst_${i}`,
    slug: `example-tool-${i}`,
    name: `Example Tool ${i}`,
    description: 'Fixture listing for traffic counter mockup screenshots only.',
    url: `https://example.com/t/${i}`,
    kind: kinds[i % 3],
    categories: ['saas', 'security'],
    builtWith: ['openai'],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'example.com',
    trust: buildDualReport(checks, '2026-06-01T00:00:00.000Z'),
  };
}

const listings = Array.from({ length: 40 }, (_, i) => sample(i + 1));
const html = renderHome('http://127.0.0.1:8765', listings, { totalPublished: 1167 });
writeFileSync('/tmp/traffic-counter-home.html', html);
console.log(`wrote ${html.length} bytes`);
