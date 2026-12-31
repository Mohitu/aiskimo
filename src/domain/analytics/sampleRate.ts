/**
 * Analytics Engine free allowance: ~100,000 writes/day.
 * Always record API/MCP traffic and non-2xx; randomly sample successful HTML/SEO/archive hits.
 * Rate stored on each point (doubles[1]) for dashboards.
 */

export const AE_SUCCESS_SAMPLE_RATE = 0.1;

export function analyticsSampleRate(status: number, kind: string): number {
  if (status >= 400) return 1;
  if (kind === 'api' || kind === 'error' || kind === 'mcp') return 1;
  return AE_SUCCESS_SAMPLE_RATE;
}

export function shouldSampleAnalytics(status: number, kind: string, random = Math.random): boolean {
  const rate = analyticsSampleRate(status, kind);
  if (rate >= 1) return true;
  return random() < rate;
}
