/**
 * Scheduled-job helpers: isolated try/catch per step so one failure cannot skip others.
 */

export const CRON_PURGE_RESCAN = '0 */6 * * *';
export const CRON_SEO_CACHE = '30 */6 * * *';
/** Hourly threat-gauge KV snapshot (minute 5 to avoid colliding with other jobs). */
export const CRON_GAUGE = '5 * * * *';

/** Free-plan scheduled CPU budget: keep each rescan batch small. */
export const SCHEDULED_RESCAN_LIMIT = 10;

export type CronStepOk<T> = { ok: true; kind: string; result: T };
export type CronStepErr = { ok: false; kind: string; error: string };
export type CronStepResult<T> = CronStepOk<T> | CronStepErr;

export function isSeoCacheCron(cron: string | undefined): boolean {
  if (!cron) return false;
  return cron === CRON_SEO_CACHE || cron.trim() === '30 */6 * * *';
}

export function isPurgeRescanCron(cron: string | undefined): boolean {
  if (!cron) return true; // legacy / unspecified → purge+rescan path
  return cron === CRON_PURGE_RESCAN || cron.trim() === '0 */6 * * *';
}

export function isGaugeCron(cron: string | undefined): boolean {
  if (!cron) return false;
  return cron === CRON_GAUGE || cron.trim() === '5 * * * *';
}

/**
 * Run one scheduled step. Never throws — logs a structured JSON line either way.
 */
export async function runCronStep<T>(
  kind: string,
  fn: () => Promise<T>,
  log: (line: string) => void = console.log,
): Promise<CronStepResult<T>> {
  const ts = new Date().toISOString();
  try {
    const result = await fn();
    const extra =
      result && typeof result === 'object' && !Array.isArray(result)
        ? (result as Record<string, unknown>)
        : { result };
    log(JSON.stringify({ ts, kind, ok: true, ...extra }));
    return { ok: true, kind, result };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    log(JSON.stringify({ ts, kind, ok: false, error }));
    return { ok: false, kind, error };
  }
}
