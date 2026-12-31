import { describe, expect, it } from 'vitest';
import {
  CRON_GAUGE,
  CRON_PURGE_RESCAN,
  CRON_SEO_CACHE,
  SCHEDULED_RESCAN_LIMIT,
  fetchGithubRateLimitRemaining,
  isGaugeCron,
  isPurgeRescanCron,
  isSeoCacheCron,
  runCronStep,
  scheduledRescanLimitFromEnv,
} from './cronSteps';

describe('cron steps (Round 10c)', () => {
  it('uses separate cron expressions and a Free-plan rescan limit of 10', () => {
    expect(CRON_PURGE_RESCAN).toBe('0 */6 * * *');
    expect(CRON_SEO_CACHE).toBe('30 */6 * * *');
    expect(CRON_GAUGE).toBe('5 * * * *');
    expect(SCHEDULED_RESCAN_LIMIT).toBe(10);
    expect(scheduledRescanLimitFromEnv(undefined)).toBe(10);
    expect(scheduledRescanLimitFromEnv('25')).toBe(25);
    expect(scheduledRescanLimitFromEnv('0')).toBe(1);
    expect(scheduledRescanLimitFromEnv('9999')).toBe(500);
    expect(scheduledRescanLimitFromEnv('nope')).toBe(10);
    expect(isSeoCacheCron(CRON_SEO_CACHE)).toBe(true);
    expect(isSeoCacheCron(CRON_PURGE_RESCAN)).toBe(false);
    expect(isPurgeRescanCron(CRON_PURGE_RESCAN)).toBe(true);
    expect(isPurgeRescanCron(CRON_SEO_CACHE)).toBe(false);
    expect(isGaugeCron(CRON_GAUGE)).toBe(true);
    expect(isGaugeCron(CRON_SEO_CACHE)).toBe(false);
  });

  it('reads GitHub rate-limit remaining from the rate_limit endpoint', async () => {
    const remaining = await fetchGithubRateLimitRemaining({
      fetchImpl: async () =>
        new Response(JSON.stringify({ resources: { core: { remaining: 4321 } } }), {
          status: 200,
        }),
    });
    expect(remaining).toBe(4321);
  });

  it('isolates step failures so later steps can still run', async () => {
    const lines: string[] = [];
    const log = (line: string) => lines.push(line);

    const first = await runCronStep(
      'lead_purge',
      async () => {
        throw new Error('purge boom');
      },
      log,
    );
    const second = await runCronStep(
      'scheduled_rescan',
      async () => ({ attempted: 2, updated: 2, failed: 0 }),
      log,
    );
    const third = await runCronStep(
      'seo_cache_rebuild',
      async () => ({ totalPuts: 0 }),
      log,
    );

    expect(first.ok).toBe(false);
    expect(second.ok).toBe(true);
    expect(third.ok).toBe(true);
    expect(lines.some((l) => l.includes('"kind":"lead_purge"') && l.includes('"ok":false'))).toBe(
      true,
    );
    expect(lines.some((l) => l.includes('"kind":"scheduled_rescan"') && l.includes('"ok":true'))).toBe(
      true,
    );
    expect(lines.some((l) => l.includes('"kind":"seo_cache_rebuild"'))).toBe(true);
  });
});
