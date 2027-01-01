/**
 * Post-launch SEO follow-ups on top of the eae0193 GO review.
 */
import { describe, expect, it } from 'vitest';
import { buildDualReport, pointsForStatus } from '@/domain/trust/aggregate';
import type { CheckResult } from '@/domain/trust/types';
import { SECURITY_WEIGHTS, TRUST_WEIGHTS } from '@/domain/trust/types';
import {
  renderDirectory,
  renderHome,
  renderSafetyPage,
  renderSearch,
  SEARCH_RENDER_LIMIT,
} from '@/ssr/pages';
import { toolsBootstrapScript, toolsPayloadFromListings } from '@/ssr/toolsPayload';
import { escapeHtml } from '@/ssr/layout';
import type { Listing } from './types';

function fullListing(i: number, description?: string): Listing {
  const checks: CheckResult[] = [];
  for (const [id, max] of Object.entries(SECURITY_WEIGHTS)) {
    const p = pointsForStatus('pass', max);
    checks.push({
      id: id as CheckResult['id'],
      pillar: 'security',
      status: 'pass',
      summary: `ok ${id}`,
      evidence: { ok: true },
      points: p.points,
      maxPoints: max,
      scoringNote: p.scoringNote,
    });
  }
  for (const [id, max] of Object.entries(TRUST_WEIGHTS)) {
    const p = pointsForStatus('pass', max);
    checks.push({
      id: id as CheckResult['id'],
      pillar: 'trust',
      status: 'pass',
      summary: `note ${id}`,
      evidence: { ok: true },
      points: p.points,
      maxPoints: max,
      scoringNote: p.scoringNote,
    });
  }
  const trust = buildDualReport(checks, '2026-06-01T00:00:00.000Z');
  trust.coverage = 80;
  trust.label = 'strong';
  trust.labelText = 'Strong';
  return {
    id: `lst_${i}`,
    slug: `tool-${i}`,
    name: `Tool ${i}`,
    description:
      description ??
      `Published listing number ${i} used for crawl and SEO acceptance tests on AIskimo.`,
    url: `https://example.com/t/${i}`,
    kind: 'tool',
    categories: ['coding'],
    builtWith: [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    host: 'example.com',
    trust,
  };
}

describe('Post-launch SEO fixes', () => {
  it('makes use chips, type filters, and card listing links crawlable', () => {
    const listings = [fullListing(1), fullListing(2)];
    const home = renderHome('https://aiskimo.com', listings, { totalPublished: 2 });
    const dir = renderDirectory('https://aiskimo.com', listings, { page: 1, total: 2 });

    expect(home).toContain('href="/use/programming"');
    expect(dir).toContain('href="/use/security"');
    expect(dir).toMatch(/<a class="chip" href="\/category\/coding">/);
    expect(dir).toMatch(/<a class="code" href="\/category\/coding" data-type="code"/);
    expect(dir).toContain('href="https://aiskimo.com/tools/tool-1/safety"');
    expect(dir).toContain('View safety report');
    expect(dir).toContain('/tools/tool-1/safety');
    expect(dir).toContain('View safety report');
  });

  it('uses a real h1 for Browse the directory and unique page meta', () => {
    const listings = [fullListing(1)];
    const p1 = renderDirectory('https://aiskimo.com', listings, { page: 1, total: 250 });
    const p2 = renderDirectory('https://aiskimo.com', listings, { page: 2, total: 250 });
    expect(p1).toContain('<h1>Browse the directory</h1>');
    expect(p1).not.toContain('<h2>Browse the directory</h2>');
    expect(p1).toMatch(/content="Browse 250 published AI tools/);
    expect(p2).toMatch(/content="Browse 250 published AI tools[^"]*Page 2 of/);
    expect(p1.match(/name="description" content="([^"]+)"/)?.[1]).not.toBe(
      p2.match(/name="description" content="([^"]+)"/)?.[1],
    );
  });

  it('adds SoftwareApplication JSON-LD on safety pages without ratings', () => {
    const listing = fullListing(1);
    const html = renderSafetyPage('https://aiskimo.com', listing, [listing, fullListing(2)]);
    expect(html).toContain('"@type":"SoftwareApplication"');
    expect(html).toContain('"url":"https://aiskimo.com/tools/tool-1/safety"');
    expect(html).not.toMatch(/aggregateRating|ratingValue|"review"/i);
  });

  it('trims search HTML and lazy-loads tools details', () => {
    const many = Array.from({ length: 80 }, (_, i) => fullListing(i + 1));
    const html = renderSearch('https://aiskimo.com', many, { query: 'tool' });
    expect(html).toContain(`showing top ${SEARCH_RENDER_LIMIT}`);
    expect(html).toContain('__AISKIMO_TOOLS_SRC__');
    expect(html).toContain('/api/trust/tools-ui.json?slugs=');
    const lite = toolsBootstrapScript(toolsPayloadFromListings(many.slice(0, 10), { lite: true }));
    const full = toolsBootstrapScript(toolsPayloadFromListings(many.slice(0, 10)));
    expect(lite.length).toBeLessThan(full.length / 2);
    expect(JSON.stringify(toolsPayloadFromListings(many.slice(0, 1), { lite: true }))).not.toContain(
      '"c":',
    );
  });

  it('strips em dashes from rendered copy', () => {
    const listing = fullListing(1, 'Agents that write — and rewrite — your docs.');
    const dir = renderDirectory('https://aiskimo.com', [listing], { page: 1, total: 1 });
    expect(dir).not.toContain('—');
    expect(dir).toContain('Agents that write - and rewrite - your docs.');
    expect(escapeHtml('Hello — world')).toBe('Hello - world');
  });
});
