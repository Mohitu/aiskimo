/**
 * Durable AI-visit counters for GET /api/trust/visits.
 *
 * Free-plan friendly: accumulate in isolate memory and flush a small number of
 * KV keys on a timer / threshold — never one KV put per request.
 *
 * Keys (AISKIMO_CACHE):
 * - visits:v1:rollup  — { total, days: {YYYY-MM-DD: [c,m,a,p,h]}, hoursDay, hours:[], bots:{day:{name:n}}, checks:{day:{...}}, updatedAt }
 *
 * Preview policy: do not write remote KV unless explicitly enabled
 * (AISKIMO_VISITS_KV_WRITE=1). Reads still merge any seeded rollup.
 *
 * There is no Cloudflare Analytics GraphQL / zone-history seed path in this
 * repo. Until a rollup exists in KV (or memory after the first flush with
 * writes enabled), GET /api/trust/visits stays empty and the homepage keeps
 * the Sample data label. With AISKIMO_VISITS_KV_WRITE on, counts appear in
 * the API after one successful flushVisitsIfNeeded.
 */

import {
  type CheckVerdict,
  type DayRow,
  type BotRow,
  type ChecksBucket,
  type VisitGroup,
  type VisitsPayload,
  EMPTY_CHECKS,
  classifyVisit,
  emptyPayload,
  sydneyDayRange,
  sydneyParts,
  KNOWN_AI_BOTS,
} from '@/domain/analytics/visits';

export const VISITS_ROLLUP_KEY = 'visits:v1:rollup';

export type VisitsKv = {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string, opts?: { expirationTtl?: number }) => Promise<void>;
};

type DayCounts = [number, number, number, number, number]; // c,m,a,p,human

type Rollup = {
  total: number;
  days: Record<string, DayCounts>;
  hoursDay: string;
  hours: number[];
  bots: Record<string, Record<string, number>>;
  checks: Record<string, ChecksBucket>;
  updatedAt: string;
};

type Pending = {
  totalDelta: number;
  days: Record<string, DayCounts>;
  hoursDay: string;
  hours: number[];
  bots: Record<string, Record<string, number>>;
  checks: Record<string, ChecksBucket>;
  dirty: boolean;
  lastFlush: number;
};

const GROUP_INDEX: Record<VisitGroup, 0 | 1 | 2 | 3 | 4> = {
  crawlers: 0,
  mcp: 1,
  assistants: 2,
  api: 3,
  human: 4,
};

function blankDay(): DayCounts {
  return [0, 0, 0, 0, 0];
}

function normalizeDay(cur: number[] | undefined): DayCounts {
  const c = cur ?? blankDay();
  return [c[0] || 0, c[1] || 0, c[2] || 0, c[3] || 0, c[4] || 0];
}

const BOT_VENDOR = new Map(KNOWN_AI_BOTS.map((b) => [b.name, b.vendor]));

const g = globalThis as typeof globalThis & { __aiskimoVisitsPending?: Pending };

function blankHours(): number[] {
  return Array.from({ length: 24 }, () => 0);
}

function emptyPending(): Pending {
  const { day } = sydneyParts();
  return {
    totalDelta: 0,
    days: {},
    hoursDay: day,
    hours: blankHours(),
    bots: {},
    checks: {},
    dirty: false,
    lastFlush: 0,
  };
}

function pending(): Pending {
  if (!g.__aiskimoVisitsPending) g.__aiskimoVisitsPending = emptyPending();
  return g.__aiskimoVisitsPending;
}

function addDay(map: Record<string, DayCounts>, day: string, group: VisitGroup, n = 1): void {
  const next = normalizeDay(map[day]);
  next[GROUP_INDEX[group]] += n;
  map[day] = next;
}

function addBot(map: Record<string, Record<string, number>>, day: string, name: string, n = 1): void {
  const row = map[day] ?? {};
  row[name] = (row[name] ?? 0) + n;
  map[day] = row;
}

function addCheck(map: Record<string, ChecksBucket>, day: string, verdict: CheckVerdict, n = 1): void {
  const row = { ...(map[day] ?? EMPTY_CHECKS()) };
  row[verdict] = (row[verdict] ?? 0) + n;
  map[day] = row;
}

function parseRollup(raw: string | null): Rollup {
  if (!raw) {
    const { day } = sydneyParts();
    return {
      total: 0,
      days: {},
      hoursDay: day,
      hours: blankHours(),
      bots: {},
      checks: {},
      updatedAt: new Date(0).toISOString(),
    };
  }
  try {
    const j = JSON.parse(raw) as Rollup;
    return {
      total: Number(j.total) || 0,
      days: j.days && typeof j.days === 'object' ? j.days : {},
      hoursDay: typeof j.hoursDay === 'string' ? j.hoursDay : sydneyParts().day,
      hours: Array.isArray(j.hours) ? j.hours.map((n) => Number(n) || 0) : blankHours(),
      bots: j.bots && typeof j.bots === 'object' ? j.bots : {},
      checks: j.checks && typeof j.checks === 'object' ? j.checks : {},
      updatedAt: typeof j.updatedAt === 'string' ? j.updatedAt : new Date(0).toISOString(),
    };
  } catch {
    const { day } = sydneyParts();
    return {
      total: 0,
      days: {},
      hoursDay: day,
      hours: blankHours(),
      bots: {},
      checks: {},
      updatedAt: new Date(0).toISOString(),
    };
  }
}

function mergeIntoRollup(base: Rollup, delta: Pending): Rollup {
  const { day, hour } = sydneyParts();
  const days = { ...base.days };
  for (const [d, counts] of Object.entries(delta.days)) {
    const cur = normalizeDay(days[d]);
    const add = normalizeDay(counts);
    days[d] = [cur[0] + add[0], cur[1] + add[1], cur[2] + add[2], cur[3] + add[3], cur[4] + add[4]];
  }

  let hoursDay = base.hoursDay;
  let hours = [...(base.hours.length === 24 ? base.hours : blankHours())];
  if (hoursDay !== day) {
    hoursDay = day;
    hours = blankHours();
  }
  if (delta.hoursDay === day) {
    for (let i = 0; i < 24; i++) hours[i] = (hours[i] ?? 0) + (delta.hours[i] ?? 0);
  }

  const bots = { ...base.bots };
  for (const [d, row] of Object.entries(delta.bots)) {
    const cur = { ...(bots[d] ?? {}) };
    for (const [name, n] of Object.entries(row)) cur[name] = (cur[name] ?? 0) + n;
    bots[d] = cur;
  }

  const checks = { ...base.checks };
  for (const [d, row] of Object.entries(delta.checks)) {
    const cur = { ...(checks[d] ?? EMPTY_CHECKS()) };
    for (const k of ['pass', 'caution', 'block', 'unknown'] as CheckVerdict[]) {
      cur[k] = (cur[k] ?? 0) + (row[k] ?? 0);
    }
    checks[d] = cur;
  }

  // Drop days older than ~70 Sydney days to keep the blob small.
  const keep = new Set(sydneyDayRange(60, new Date()));
  keep.add(day);
  for (const d of Object.keys(days)) if (!keep.has(d) && d !== day) delete days[d];
  for (const d of Object.keys(bots)) if (!keep.has(d) && d !== day) delete bots[d];
  for (const d of Object.keys(checks)) if (!keep.has(d) && d !== day) delete checks[d];

  void hour;
  return {
    total: base.total + delta.totalDelta,
    days,
    hoursDay,
    hours,
    bots,
    checks,
    updatedAt: new Date().toISOString(),
  };
}

function topBots(bots: Record<string, Record<string, number>>, days: string[], limit = 12): BotRow[] {
  const totals = new Map<string, number>();
  for (const d of days) {
    const row = bots[d];
    if (!row) continue;
    for (const [name, n] of Object.entries(row)) totals.set(name, (totals.get(name) ?? 0) + n);
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, n]) => [name, BOT_VENDOR.get(name) ?? 'Other', n]);
}

function sumChecks(checks: Record<string, ChecksBucket>, days: string[]): ChecksBucket {
  const out = EMPTY_CHECKS();
  for (const d of days) {
    const row = checks[d];
    if (!row) continue;
    for (const k of ['pass', 'caution', 'block', 'unknown'] as CheckVerdict[]) {
      out[k] += row[k] ?? 0;
    }
  }
  return out;
}

function rollupToPayload(r: Rollup, now: Date = new Date()): VisitsPayload {
  const { day, hour } = sydneyParts(now);
  const past = sydneyDayRange(60, now);
  const dayRows: DayRow[] = past
    .filter((d) => r.days[d])
    .map((d) => {
      const c = normalizeDay(r.days[d]);
      return [d, c[0], c[1], c[2], c[3], c[4]];
    });

  const hours =
    r.hoursDay === day
      ? r.hours.slice(0, hour + 1).map((n) => Number(n) || 0)
      : Array.from({ length: hour + 1 }, () => 0);

  const last7 = sydneyDayRange(7, now);
  const last30 = sydneyDayRange(30, now);
  // Include today in bot/check windows.
  const w7 = [...last7, day];
  const w30 = [...last30, day];

  return {
    total: r.total,
    days: dayRows,
    hours: hours.length ? hours : [0],
    bots: { '7': topBots(r.bots, w7, 12), '30': topBots(r.bots, w30, 12) },
    checks: { '7': sumChecks(r.checks, w7), '30': sumChecks(r.checks, w30) },
  };
}

/** Record one visit into the isolate buffer (no KV write). Human never increments total/hours. */
export function bufferVisit(path: string, ua: string, now: Date = new Date()): boolean {
  const classified = classifyVisit(path, ua);
  if (!classified) return false;
  const p = pending();
  const { day, hour } = sydneyParts(now);
  if (p.hoursDay !== day) {
    p.hoursDay = day;
    p.hours = blankHours();
  }
  addDay(p.days, day, classified.group, 1);
  if (classified.group !== 'human') {
    p.totalDelta += 1;
    p.hours[hour] = (p.hours[hour] ?? 0) + 1;
  }
  if (classified.bot) addBot(p.bots, day, classified.bot, 1);
  p.dirty = true;
  return true;
}

/** Record a check-before-install verdict (buffered). */
export function bufferCheckVerdict(verdict: CheckVerdict, now: Date = new Date()): void {
  const p = pending();
  const { day } = sydneyParts(now);
  addCheck(p.checks, day, verdict, 1);
  p.dirty = true;
}

export function visitsKvWritesEnabled(env: { AISKIMO_VISITS_KV_WRITE?: string }): boolean {
  return env.AISKIMO_VISITS_KV_WRITE === '1' || env.AISKIMO_VISITS_KV_WRITE === 'true';
}

/**
 * Flush pending deltas into the rollup KV key when dirty and either
 * enough time passed or the buffer is large. Returns whether a put ran.
 */
export async function flushVisitsIfNeeded(
  kv: VisitsKv | undefined,
  env: { AISKIMO_VISITS_KV_WRITE?: string },
  opts?: { force?: boolean; minIntervalMs?: number; minDelta?: number },
): Promise<boolean> {
  const p = pending();
  if (!p.dirty || !kv) return false;
  if (!visitsKvWritesEnabled(env)) return false;

  const minInterval = opts?.minIntervalMs ?? 60_000;
  const minDelta = opts?.minDelta ?? 25;
  const now = Date.now();
  if (!opts?.force && p.totalDelta < minDelta && now - p.lastFlush < minInterval) return false;

  const raw = await kv.get(VISITS_ROLLUP_KEY);
  const merged = mergeIntoRollup(parseRollup(raw), p);
  await kv.put(VISITS_ROLLUP_KEY, JSON.stringify(merged), {
    // Keep ~90 days; rollup self-prunes older day keys.
    expirationTtl: 60 * 60 * 24 * 90,
  });
  // Clear buffer after successful put.
  g.__aiskimoVisitsPending = emptyPending();
  g.__aiskimoVisitsPending!.lastFlush = now;
  return true;
}

/** Build the public JSON payload (memory buffer over KV rollup). */
export async function readVisitsPayload(kv: VisitsKv | undefined): Promise<VisitsPayload> {
  const raw = kv ? await kv.get(VISITS_ROLLUP_KEY) : null;
  const base = parseRollup(raw);
  const merged = mergeIntoRollup(base, pending());
  // Do not mutate KV on read; only project.
  return rollupToPayload(merged);
}

/** Seed helper for tests / CF analytics import (memory only unless flushed). */
export function seedPendingFromPayload(payload: VisitsPayload): void {
  const p = emptyPending();
  p.totalDelta = payload.total;
  for (const row of payload.days) {
    p.days[row[0]] = [row[1], row[2], row[3], row[4], row[5] ?? 0];
  }
  const { day } = sydneyParts();
  p.hoursDay = day;
  p.hours = blankHours();
  for (let i = 0; i < payload.hours.length && i < 24; i++) p.hours[i] = payload.hours[i];
  // Bots/checks: stash under today so windows include them.
  for (const [name, , n] of payload.bots['30'] ?? []) addBot(p.bots, day, name, n);
  p.checks[day] = { ...payload.checks['30'] };
  p.dirty = true;
  g.__aiskimoVisitsPending = p;
}

export function peekPendingForTests(): Pending {
  return pending();
}

export function resetVisitsBufferForTests(): void {
  g.__aiskimoVisitsPending = emptyPending();
}

export { emptyPayload, rollupToPayload, parseRollup, mergeIntoRollup };
