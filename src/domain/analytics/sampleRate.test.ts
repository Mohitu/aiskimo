import { describe, expect, it } from 'vitest';
import {
  AE_SUCCESS_SAMPLE_RATE,
  analyticsSampleRate,
  shouldSampleAnalytics,
} from './sampleRate';

describe('analytics sampling', () => {
  it('stores rate 1 for API, MCP, and errors', () => {
    expect(analyticsSampleRate(200, 'api')).toBe(1);
    expect(analyticsSampleRate(200, 'mcp')).toBe(1);
    expect(analyticsSampleRate(404, 'ssr')).toBe(1);
    expect(analyticsSampleRate(500, 'error')).toBe(1);
  });

  it('uses the success sample rate for HTML/SEO', () => {
    expect(analyticsSampleRate(200, 'ssr')).toBe(AE_SUCCESS_SAMPLE_RATE);
    expect(analyticsSampleRate(200, 'seo')).toBe(AE_SUCCESS_SAMPLE_RATE);
  });

  it('always samples when rate is 1', () => {
    expect(shouldSampleAnalytics(200, 'api', () => 0.99)).toBe(true);
    expect(shouldSampleAnalytics(500, 'ssr', () => 0.99)).toBe(true);
  });

  it('randomly samples successful page views', () => {
    expect(shouldSampleAnalytics(200, 'ssr', () => 0.01)).toBe(true);
    expect(shouldSampleAnalytics(200, 'ssr', () => 0.99)).toBe(false);
  });
});
