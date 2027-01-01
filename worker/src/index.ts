/**
 * Cloudflare Worker : AIskimo Trust Index SSR + API against Hexdiv Postgres.
 * Requires Wrangler 4+ (see worker/package.json).
 */

import postgres from 'postgres';
import { LISTING_CATEGORIES, type ListingSubmission, type ReviewLeadSubmission } from '../../src/domain/listings/types';
import {
  isLlmsFullPageInRange,
  renderLlmsFullTxt,
  renderLlmsTxt,
} from '../../src/domain/listings/llmsTxt';
import {
  BUILT_WITH_PAGE_SIZE,
  DIRECTORY_PAGE_SIZE,
  isPageInRange,
  paginateSlice,
  parsePageParam,
  totalPages,
} from '../../src/domain/listings/pagination';
import { sortByTrustScore } from '../../src/domain/listings/mosaic';
import {
  filterByUseTag,
  isUseTag,
  isUseTagPageIndexable,
  listingMatchesSearch,
  resolveUseTagQuery,
} from '../../src/domain/listings/useTags';
import { getPublishedCatalogue } from '../../src/db/catalogueCache';
import { asCacheKv } from '../../src/domain/listings/cacheKv';
import {
  EDGE_HTML_TTL_SECONDS,
  getCachedSsrPage,
  mosaicCacheRequest,
  SSR_CACHE_TTL_SECONDS,
  ssrCacheHeaders,
  ssrEdgeCacheHeaders,
  ssrPageCacheKey,
} from '../../src/domain/listings/mosaicCache';
import {
  loadPeerPoolForListing,
  loadTopBySecurity,
} from '../../src/domain/listings/altsCandidateIndex';
import {
  loadOrderedListIdsIndex,
  sliceOrderedIds,
} from '../../src/domain/listings/listOrderedIds';
import {
  rebuildSeoCaches,
  SEO_CACHE_WRITE_WARN,
  SEO_REBUILD_DEBOUNCE_MS,
} from '../../src/domain/listings/seoCacheRebuild';
import {
  isAllowedComparePairFromKv,
  loadCompareGeneration,
  loadCompareListingShardDetailed,
  loadCompareListingsBySlug,
  loadComparePairShardDetailed,
  loadComparePeerSlugs,
} from '../../src/domain/listings/comparePairsCache';
import { createTimingTracker } from '../../src/domain/listings/serverTiming';
import {
  loadHomeHtml,
  loadLlmsFullTxt,
  loadLlmsTxt,
} from '../../src/domain/listings/textPageCache';
import { loadScaleHubHtml } from '../../src/domain/listings/scaleHubCache';
import {
  serveSitemapChildFromKv,
  serveSitemapIndexFromKv,
} from '../../src/domain/listings/sitemapCache';
import {
  displayedAlternatives,
  isAlternativesIndexable,
  isListingIndexable,
  isSafetyIndexable,
} from '../../src/domain/listings/seoIndexability';
import { adminBearerAuthorized } from '../../src/domain/listings/adminAuth';
import {
  CRON_PURGE_RESCAN,
  CRON_SEO_CACHE,
  SCHEDULED_RESCAN_LIMIT,
  fetchGithubRateLimitRemaining,
  scheduledRescanLimitFromEnv,
  isGaugeCron,
  isSeoCacheCron,
  runCronStep,
} from '../../src/domain/listings/cronSteps';
import {
  buildThreatGaugeSnapshot,
  fetchPublicAiCves,
  gaugeArchiveIndexPath,
  gaugeChangeCount,
  listIndexableGaugeDayKeys,
  loadThreatGaugeSnapshot,
  parseGaugeDayPath,
  storeThreatGaugeSnapshot,
} from '../../src/domain/listings/threatGauge';
import { isWorkerStaticAssetPath } from '../../src/domain/listings/workerStaticPaths';
import { agentsHtmlRedirect } from '../../src/domain/archive/agentsRoutes';
import { archiveRedirectFor, canonicalRedirect } from '../../src/domain/archive/redirects';
import { apexHttpsRedirectUrl, hstsHeaderForHost } from '../../src/domain/listings/hostRedirects';
import {
  indexNowKey,
  isIndexNowKeyPath,
  syncIndexNowQueue,
} from '../../src/domain/listings/indexNow';
import { listingSitemapEntries } from '../../src/domain/listings/sitemap';
import type { SitemapChildKind } from '../../src/domain/listings/sitemapCache';
import { robotsNoindexForHost } from '../../src/ssr/requestHost';
import { METHODOLOGY } from '../../src/domain/trust/methodology';
import {
  assertIpRateLimit,
  countPublished,
  getBySlug,
  isRateLimited,
  listByCategory,
  listByCategoryPage,
  listByBuiltWithPage,
  listByIdsOrdered,
  listPublished,
  listPublishedBySlugs,
  listPublishedPage,
  listSuggestIndex,
  publishListing,
  purgeExpiredReviewLeads,
  RateLimitedError,
  recheckListing,
  rescanDueListings,
  searchPublished,
  setDefaultDnsLookup,
  submitDispute,
  submitListing,
  submitReviewLead,
} from '../../src/db/listingsRepo';
import { sha256Hex } from '../../src/db/crypto';
import type { Sql } from '../../src/db/sql';
import { cloudflareDohLookup } from '../../src/domain/ssrf/publicUrl';
import {
  checkBeforeInstallVerdict,
  handleMcpPost,
  MCP_PROTOCOL_VERSION,
} from '../../src/domain/mcp/streamableHttp';
import {
  buildMcpServerJson,
  isAllowedMcpOrigin,
  isSupportedMcpProtocolVersion,
  MCP_PREFERRED_PROTOCOL_VERSION,
  MCP_REGISTRY_AUTH_BODY,
} from '../../src/domain/mcp/registryMeta';
import {
  analyticsSampleRate,
  shouldSampleAnalytics,
} from '../../src/domain/analytics/sampleRate';
import type { CheckVerdict } from '../../src/domain/analytics/visits';
import {
  bufferCheckVerdict,
  bufferVisit,
  flushVisitsIfNeeded,
  readVisitsPayload,
} from '../../src/domain/analytics/visitsStore';
import {
  ARCHIVE_PAGE_SIZE,
  archiveAgentByKey,
  archiveCountAgents,
  archiveCountFeed,
  archiveFeedEvent,
  archiveListAgents,
  archiveListFeed,
  archiveProfileSubcollection,
  archiveSearch,
  archiveThread,
} from '../../src/domain/archive/queries';
import { staticPageJson, staticPageMarkdown } from '../../src/ssr/staticMachine';
import { toolsPayloadFromListings } from '../../src/ssr/toolsPayload';
import {
  listingsMarkdown,
  renderAlternatives,
  renderBuiltWith,
  renderCategory,
  renderCategoryPermissionsPage,
  renderComparePage,
  renderDirectory,
  renderHome,
  renderIsSafePage,
  renderListingBadgeSvg,
  renderPermissionTagPage,
  renderSearch,
  renderUseTag,
  renderMethodology,
  renderNotFound,
  renderAbout,
  renderArchive,
  renderConnect,
  renderMcp,
  renderPrivacy,
  renderSafetyFragment,
  renderSafetyPage,
  renderScaffoldPage,
  renderSubmit,
  renderAdvertise,
  renderTerms,
  renderGaugeArchiveIndex,
  renderThreatGaugePage,
  safetyAnswerSentence,
} from '../../src/ssr/pages';
import {
  comparePath,
  isAllowedComparePair,
  listingsForPermissionTag,
  listingsWithPermissionEvidence,
  parseCategoryPermissionsPath,
  parseComparePath,
  parseIsSafePath,
  parsePermissionTagPath,
} from '../../src/domain/listings/scalePages';

export interface Env {
  ASSETS: Fetcher;
  /** Preferred: Hyperdrive binding targeting Hexdiv Postgres (db.hexdiv.com:6432, TLS). */
  HYPERDRIVE?: { connectionString: string };
  /** Fallback when Hyperdrive is unset (local scripts / emergency). Prefer HYPERDRIVE in prod. */
  DATABASE_URL?: string;
  PUBLIC_ORIGIN: string;
  FUNCTIONS_ORIGIN?: string;
  /** Shared secret for POST recheck (optional; IP rate limit always applies). */
  RECHECK_TOKEN?: string;
  /** Moderator bearer token for publishing pending listings. */
  ADMIN_TOKEN?: string;
  /** Optional salt mixed into request-log IP hashes (defaults to PUBLIC_ORIGIN). */
  LOG_IP_SALT?: string;
  /** Cloudflare Web Analytics token : injected once per SSR HTML page. */
  CF_WEB_ANALYTICS_TOKEN?: string;
  /** Optional Cloudflare beacon token. When set, injects the Web Analytics script. */
  CF_BEACON_TOKEN?: string;
  /** Optional IndexNow key override (32 hex). Defaults to the committed constant. */
  INDEXNOW_KEY?: string;
  /** Set to 1 to allow IndexNow outside production; 0 forces it off. */
  INDEXNOW_ENABLED?: string;
  /** Scheduled rescan batch size (default 10). */
  SCHEDULED_RESCAN_LIMIT?: string;
  /** Analytics Engine dataset binding : optional at runtime; missing/broken is a no-op. */
  AISKIMO_AE?: {
    writeDataPoint: (data: { blobs?: string[]; doubles?: number[]; indexes?: string[] }) => void;
  };
  /**
   * Workers KV for prebuilt sitemaps + alternatives candidate index.
   * Create the namespace at deploy; request handlers never build sitemaps inline.
   * Also hosts the visits:v1:rollup blob when AISKIMO_VISITS_KV_WRITE is enabled.
   */
  AISKIMO_CACHE?: KVNamespace;
  /**
   * Preview-safe gate for durable visit counter KV puts.
   * Unset / 0 = memory-only (default for preview). Set to 1 to flush rollups.
   */
  AISKIMO_VISITS_KV_WRITE?: string;
  /** Preview-only: fill invented sample sponsors on `/` (never default). */
  AISKIMO_SPONSORS_SAMPLE?: string;
  /** Optional deploy/build id appended to SSR Cache API keys (preview/production uploads). */
  AISKIMO_DEPLOY_ID?: string;
  /** Cloudflare Workers version metadata binding when configured in wrangler. */
  CF_VERSION_METADATA?: { id?: string; tag?: string };
  /** Optional GitHub token for authenticated advisories / repo API (5k req/hr). */
  GITHUB_TOKEN?: string;
}

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'SAMEORIGIN',
  'permissions-policy': 'geolocation=(), microphone=(), camera=()',
};

/** Apply security headers; workers.dev noindex uses *this request's* hostname only. */
function withSecurity(res: Response, requestHost: string): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  const hsts = hstsHeaderForHost(requestHost);
  if (hsts) headers.set('Strict-Transport-Security', hsts);
  if (robotsNoindexForHost(requestHost)) headers.set('X-Robots-Tag', 'noindex');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function ssrDeployId(env: Env): string | null {
  const fromEnv = env.AISKIMO_DEPLOY_ID?.trim();
  if (fromEnv) return fromEnv;
  const meta = env.CF_VERSION_METADATA;
  const id = meta?.id?.trim() || meta?.tag?.trim();
  return id || null;
}


function relativeRedirect(location: string, status: 301 | 308): Response {
  return new Response(null, { status, headers: { Location: location } });
}

function isStaticAssetPath(p: string): boolean {
  return isWorkerStaticAssetPath(p);
}

/** postgres.js result is an array with a non-enumerable `count` (affected rows). */
type PgResult<T> = T[] & { count?: number };

function createSql(env: Env): Sql & { end?: () => Promise<void> } {
  // Prefer Hyperdrive (Cloudflare → Hexdiv TLS at db.hexdiv.com:6432).
  const connectionString = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'Set HYPERDRIVE (preferred: Hyperdrive → Hexdiv db.hexdiv.com:6432 TLS) or DATABASE_URL.',
    );
  }
  const viaHyperdrive = Boolean(env.HYPERDRIVE?.connectionString);
  const disableSsl = connectionString.includes('sslmode=disable');
  const sql = postgres(connectionString, {
    max: 5,
    // Workers: avoid OID type queries; decode arrays/jsonb in src/db/decode.ts
    fetch_types: false,
    // Hyperdrive terminates TLS to Hexdiv; localConnectionString may disable SSL.
    ssl: viaHyperdrive || disableSsl ? false : 'require',
  });

  const makeQuery = (client: {
    unsafe: (text: string, params?: never[]) => Promise<unknown>;
  }) => {
    return async function query<T>(text: string, params: unknown[] = []) {
      const result = (await client.unsafe(text, params as never[])) as PgResult<T>;
      const rows = Array.from(result) as T[];
      const rowCount = typeof result.count === 'number' ? result.count : rows.length;
      return { rows, rowCount };
    };
  };

  return {
    query: makeQuery(sql),
    async transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
      // postgres.js rejects raw BEGIN after the pool has been used : use sql.begin.
      return sql.begin(async (tx) => fn({ query: makeQuery(tx) })) as Promise<T>;
    },
    async end() {
      await sql.end({ timeout: 2 });
    },
  };
}

// Resolve public hostnames before submit/scan/redirect hops (DoH works in Workers).
setDefaultDnsLookup(cloudflareDohLookup);

function publicOrigin(req: Request, env: Env): string {
  const url = new URL(req.url);
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    return `${url.protocol}//${url.host}`;
  }
  return (env.PUBLIC_ORIGIN || 'https://aiskimo.com').replace(/\/$/, '');
}

function injectAnalytics(body: string, env: Env): string {
  const token = env.CF_BEACON_TOKEN?.trim() || env.CF_WEB_ANALYTICS_TOKEN?.trim();
  if (!token) return body.replace('<!--cf-web-analytics-->', '');
  const beacon = JSON.stringify({ token }).replace(/'/g, '\\u0027');
  const tag = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${beacon}'></script>`;
  return body.includes('<!--cf-web-analytics-->')
    ? body.replace('<!--cf-web-analytics-->', tag)
    : body.replace('</body>', `${tag}</body>`);
}

function html(body: string, env: Env, status = 200, cacheSeconds = 60): Response {
  return new Response(injectAnalytics(body, env), {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': `public, max-age=${cacheSeconds}`,
    },
  });
}

function classifyUa(ua: string): 'ai' | 'search' | 'bot' | 'human' {
  const u = ua.toLowerCase();
  if (/gptbot|claudebot|anthropic|perplexity|bytespider|ccbot|chatgpt|ai htt|cohere|meta-external/.test(u))
    return 'ai';
  if (/googlebot|bingbot|duckduckbot|yandex|baiduspider|applebot|slurp/.test(u)) return 'search';
  if (/bot|crawl|spider|slurp|wget|curl|python-requests|httpclient/.test(u)) return 'bot';
  return 'human';
}

async function hashIpForLog(env: Env, req: Request): Promise<string | undefined> {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
  if (!ip) return undefined;
  const salt = env.LOG_IP_SALT || env.PUBLIC_ORIGIN || 'aiskimo';
  return (await sha256Hex(`${salt}|${ip}`)).slice(0, 16);
}

function writeAnalyticsPoint(
  env: Env,
  data: { blobs?: string[]; doubles?: number[]; indexes?: string[] },
): void {
  const ae = env.AISKIMO_AE;
  if (!ae || typeof ae.writeDataPoint !== 'function') return;
  try {
    ae.writeDataPoint(data);
  } catch {
    /* Binding absent, local discard, or runtime error : never fail the request. */
  }
}

async function logRequest(env: Env, req: Request, path: string, status: number, kind: string) {
  const ua = req.headers.get('user-agent') || '';
  const audience = classifyUa(ua);
  const ipHash = await hashIpForLog(env, req);
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    path,
    method: req.method,
    status,
    kind,
    audience,
    ipHash,
  });
  console.log(line);
  if (!shouldSampleAnalytics(status, kind)) return;
  writeAnalyticsPoint(env, {
    blobs: [path, kind, audience, req.method, ipHash || ''],
    doubles: [status, analyticsSampleRate(status, kind)],
    indexes: [audience],
  });
}

function mcpOriginForbidden(): Response {
  return Response.json(
    { jsonrpc: '2.0', error: { code: -32000, message: 'Invalid Origin' }, id: null },
    { status: 403 },
  );
}

function mcpBadProtocolVersion(): Response {
  return Response.json(
    {
      jsonrpc: '2.0',
      error: { code: -32600, message: 'Unsupported MCP-Protocol-Version' },
      id: null,
    },
    { status: 400 },
  );
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('application/json')) return (await req.json()) as Record<string, unknown>;
  if (ct.includes('application/x-www-form-urlencoded')) {
    const text = await req.text();
    return Object.fromEntries(new URLSearchParams(text));
  }
  return {};
}

function toSubmission(body: Record<string, unknown>): ListingSubmission {
  const categories =
    typeof body.categories === 'string'
      ? body.categories.split(',').map((s) => s.trim()).filter(Boolean)
      : Array.isArray(body.categories)
        ? (body.categories as string[])
        : [];
  const builtWith =
    typeof body.builtWith === 'string'
      ? body.builtWith.split(',').map((s) => s.trim()).filter(Boolean)
      : Array.isArray(body.builtWith)
        ? (body.builtWith as string[])
        : [];
  return {
    name: String(body.name ?? ''),
    description: String(body.description ?? ''),
    url: String(body.url ?? ''),
    kind: body.kind as ListingSubmission['kind'],
    categories,
    githubUrl: body.githubUrl ? String(body.githubUrl) : undefined,
    mcpEndpoint: body.mcpEndpoint ? String(body.mcpEndpoint) : undefined,
    builtWith,
    website: body.website ? String(body.website) : undefined,
    // Ignore client submittedBy for authority : repo forces human/seed.
  };
}

function toLead(body: Record<string, unknown>): ReviewLeadSubmission & {
  consent?: string;
} {
  const topic = body.topic ? String(body.topic).trim() : '';
  const rawMessage = body.message ? String(body.message) : undefined;
  const message =
    topic && rawMessage
      ? `[topic:${topic}] ${rawMessage}`
      : topic
        ? `[topic:${topic}]`
        : rawMessage;
  const sourceRaw = body.source ? String(body.source) : undefined;
  const source =
    sourceRaw === 'sponsorship' || topic === 'sponsorship'
      ? 'sponsorship'
      : (sourceRaw as ReviewLeadSubmission['source'] | undefined);
  return {
    name: String(body.name ?? ''),
    email: String(body.email ?? ''),
    // Design form uses name="url" for Tool URL; API historically used company.
    company: body.company
      ? String(body.company)
      : body.url
        ? String(body.url)
        : undefined,
    message,
    listingSlug: body.listingSlug ? String(body.listingSlug) : undefined,
    source,
    website: body.website ? String(body.website) : undefined,
    consent: body.consent ? String(body.consent) : undefined,
  };
}

async function serveSpa(env: Env, req: Request, opts?: { noindex?: boolean }): Promise<Response> {
  const asset = await env.ASSETS.fetch(req);
  if (asset.status !== 404) {
    if (!opts?.noindex) return asset;
    const headers = new Headers(asset.headers);
    headers.set('X-Robots-Tag', 'noindex, follow');
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  }
  const index = await env.ASSETS.fetch(new URL('/index.html', req.url));
  let body = await index.text();
  if (opts?.noindex && !/name="robots"/i.test(body)) {
    body = body.replace(
      /<head([^>]*)>/i,
      '<head$1>\n  <meta name="robots" content="noindex,follow" />',
    );
  }
  const headers: Record<string, string> = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'public, max-age=60',
  };
  if (opts?.noindex) headers['X-Robots-Tag'] = 'noindex, follow';
  return new Response(body, { status: 200, headers });
}

async function rebuildSeoCacheJob(
  env: Env,
  sql: Sql,
  opts?: { debounce?: boolean },
): Promise<Record<string, unknown>> {
  const kv = asCacheKv(env.AISKIMO_CACHE);
  if (!kv) {
    return { skipped: true, reason: 'AISKIMO_CACHE unbound' };
  }
  const origin = (env.PUBLIC_ORIGIN || 'https://aiskimo.com').replace(/\/$/, '');
  const [listings, agents, feed, gaugeDays] = await Promise.all([
    getPublishedCatalogue(sql),
    archiveCountAgents(sql),
    archiveCountFeed(sql),
    listIndexableGaugeDayKeys(kv, { limit: 366 }),
  ]);
  const result = await rebuildSeoCaches(kv, origin, listings, [...LISTING_CATEGORIES], {
    debounce: opts?.debounce ?? true,
    archiveCounts: { agents, feed },
    gaugeDays,
    deployId: ssrDeployId(env),
  });
  if (result.warned || result.writesToday >= SEO_CACHE_WRITE_WARN) {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        kind: 'seo_cache_write_warn',
        writesToday: result.writesToday,
        warnAt: SEO_CACHE_WRITE_WARN,
        message: 'KV Free plan allows 1000 writes/day; soft budget exceeded',
      }),
    );
  }
  const sitemapUrls = listingSitemapEntries(origin, listings, [...LISTING_CATEGORIES], {
    archiveCounts: { agents, feed },
    gaugeDays,
  });
  const indexNow = await syncIndexNowQueue({
    kv,
    desired: sitemapUrls.map((row) => ({ loc: row.loc, hash: row.lastmod || row.loc })),
    origin,
    host: new URL(origin).hostname,
    key: indexNowKey(env.INDEXNOW_KEY),
    envFlag: env.INDEXNOW_ENABLED,
  });
  return {
    debounced: result.debounced,
    debounceMs: SEO_REBUILD_DEBOUNCE_MS,
    totalPuts: result.totalPuts,
    skipped: result.skipped,
    writesToday: result.writesToday,
    sitemapKeys: result.sitemap.keys.length,
    childPaths: result.sitemap.childPaths.length,
    altsKeys: result.alts.keys.length,
    listKeys: result.lists.keys.length,
    gaugeDays: result.gaugeDays,
    indexNow,
    categories: result.alts.categories,
    archiveAgents: agents,
    archiveFeed: feed,
  };
}

function edgeCache(): Cache | undefined {
  return typeof caches !== 'undefined' ? (caches as { default?: Cache }).default : undefined;
}

/** Peer pool for listing / safety / alternatives: prefer KV index, else catalogue. */
/**
 * Peer pool for listing / safety pages: avoid the ~5.9MB alternatives KV index.
 * Prefer a small top-by-security slice when present; otherwise empty (SSR still works).
 */
async function lightPeerPoolForListing(
  env: Env,
  listing: Parameters<typeof loadPeerPoolForListing>[1],
) {
  const top = await loadTopBySecurity(asCacheKv(env.AISKIMO_CACHE));
  if (!top.length) return [];
  return top.filter((l) => l.id !== listing.id);
}

/** Full alternatives candidate index: only for /alternatives routes. */
async function altsPeerPoolForListing(
  env: Env,
  sql: Sql,
  listing: Parameters<typeof loadPeerPoolForListing>[1],
) {
  const fromKv = await loadPeerPoolForListing(asCacheKv(env.AISKIMO_CACHE), listing);
  if (fromKv) return fromKv;
  return getPublishedCatalogue(sql);
}

export default {
  async scheduled(event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    const cron = (event as ScheduledEvent & { cron?: string }).cron;
    const sql = createSql(env);
    try {
      // Dedicated SEO-cache cron: never waits on purge/rescan.
      if (isSeoCacheCron(cron)) {
        await runCronStep('seo_cache_rebuild', () =>
          rebuildSeoCacheJob(env, sql, { debounce: true }),
        );
        return;
      }

      // Hourly threat gauge → AISKIMO_CACHE (current + daily archive).
      if (isGaugeCron(cron)) {
        await runCronStep('threat_gauge_rebuild', async () => {
          const kv = asCacheKv(env.AISKIMO_CACHE);
          if (!kv) return { skipped: true, reason: 'no_kv' };
          const listings = await getPublishedCatalogue(sql);
          const { cves: publicCves, failed: publicCvesFailed } = await fetchPublicAiCves({
            limit: 8,
          });
          const snapshot = buildThreatGaugeSnapshot(listings, { publicCves, publicCvesFailed });
          const stored = await storeThreatGaugeSnapshot(kv, snapshot);
          const origin = (env.PUBLIC_ORIGIN || 'https://aiskimo.com').replace(/\/$/, '');
          const desired = [{ loc: `${origin}/threat-gauge`, hash: snapshot.hourKey }];
          const indexNow = await syncIndexNowQueue({
            kv,
            desired,
            origin,
            host: new URL(origin).hostname,
            key: indexNowKey(env.INDEXNOW_KEY),
            envFlag: env.INDEXNOW_ENABLED,
            removeMissing: false,
          });
          return {
            ...stored,
            published: snapshot.totals.published,
            newTools: snapshot.newTools.length,
            advisories: snapshot.advisories.length,
            publicCves: snapshot.publicCves.length,
            indexNow,
          };
        });
        return;
      }

      // Purge + rescan cron: each step isolated so one failure cannot skip the other.
      await runCronStep('lead_purge', async () => {
        const deleted = await purgeExpiredReviewLeads(sql);
        return { deleted };
      });
      await runCronStep('scheduled_rescan', async () => {
        const limit = scheduledRescanLimitFromEnv(env.SCHEDULED_RESCAN_LIMIT);
        const started = Date.now();
        const result = await rescanDueListings(sql, {
          limit,
          olderThanDays: 3,
          githubToken: env.GITHUB_TOKEN,
        });
        const cpuMs = Date.now() - started;
        const githubRateLimitRemaining = await fetchGithubRateLimitRemaining({
          token: env.GITHUB_TOKEN,
        });
        return {
          ...result,
          limit,
          defaultLimit: SCHEDULED_RESCAN_LIMIT,
          cpuMs,
          githubRateLimitRemaining,
        };
      });
      // Rebuild is owned by CRON_SEO_CACHE; do not chain it here (Free-plan CPU).
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          kind: 'seo_cache_deferred',
          cron: cron ?? CRON_PURGE_RESCAN,
          next: CRON_SEO_CACHE,
        }),
      );
    } finally {
      if (sql.end) await sql.end().catch(() => undefined);
    }
  },

  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    let path = url.pathname;
    const method = req.method.toUpperCase();
    const pub = publicOrigin(req, env);
    const requestHost = url.hostname;
    const secure = (res: Response) => withSecurity(res, requestHost);

    const scheduleVisitCount = (countPath: string) => {
      if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') return;
      if (isStaticAssetPath(countPath)) return;
      const ua = req.headers.get('user-agent') || '';
      ctx.waitUntil(
        (async () => {
          bufferVisit(countPath, ua);
          await flushVisitsIfNeeded(env.AISKIMO_CACHE, env);
        })().catch(() => undefined),
      );
    };

    // www → apex and http → https (leave *.workers.dev preview hosts alone)
    const hostCanon = apexHttpsRedirectUrl(req);
    if (hostCanon && (method === 'GET' || method === 'HEAD')) {
      await logRequest(env, req, path, 301, 'host_redirect');
      return secure(Response.redirect(hostCanon, 301));
    }

    // Canonical trailing-slash / uppercase
    const canon = canonicalRedirect(pub, path, url.search);
    if (canon && method === 'GET') {
      return secure(Response.redirect(canon, 301));
    }
    path = path.replace(/\/$/, '') || '/';

    // Live AI stats: buffer AI crawler / MCP / assistant / API hits (never KV-per-request).
    scheduleVisitCount(path);

    // Legacy agent API redirects / 405 (relative Location — same-origin)
    if (path.startsWith('/api/agents')) {
      const redir = archiveRedirectFor(method, path, url.search);
      if (redir.kind === 'method_not_allowed') {
        const res = new Response('Legacy writes are closed. The agent network is a read-only archive.', {
          status: 405,
          headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' },
        });
        await logRequest(env, req, path, 405, 'archive_write_blocked');
        return secure(res);
      }
      if (redir.kind === 'redirect') {
        await logRequest(env, req, path, redir.status, 'archive_redirect');
        return secure(relativeRedirect(redir.location, redir.status));
      }
    }

    // Legacy HTML agent feed → archive (relative Location); keep .md/.json twins.
    const agentsRedir = agentsHtmlRedirect(path);
    if (agentsRedir) {
      await logRequest(env, req, path, agentsRedir.status, 'agents_redirect');
      return secure(relativeRedirect(agentsRedir.location, agentsRedir.status));
    }

    // SPA surfaces: admin remains a noindex shell.
    if (path === '/admin' || path.startsWith('/admin/')) {
      const res = await serveSpa(env, req, { noindex: true });
      await logRequest(env, req, path, res.status, 'spa');
      return secure(res);
    }

    // IndexNow key file: /<32-hex>.txt (before static .txt handling)
    if ((method === 'GET' || method === 'HEAD') && isIndexNowKeyPath(path, indexNowKey(env.INDEXNOW_KEY))) {
      const key = indexNowKey(env.INDEXNOW_KEY);
      await logRequest(env, req, path, 200, 'indexnow');
      return secure(
        new Response(method === 'HEAD' ? null : `${key}\n`, {
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'public, max-age=86400',
          },
        }),
      );
    }

    // Static assets via Worker so workers.dev noindex applies (run_worker_first).
    // llms*.txt, /badge/*, and the IndexNow key file are excluded in isStaticAssetPath.
    if (method === 'GET' || method === 'HEAD') {
      if (isStaticAssetPath(path)) {
        const asset = await env.ASSETS.fetch(req);
        await logRequest(env, req, path, asset.status, 'asset');
        return secure(asset);
      }
    }

    const page = (body: string, status = 200, cacheSeconds = 60) => html(body, env, status, cacheSeconds);

    let sql: ReturnType<typeof createSql> | null = null;
    try {
      const needsDb =
        path.startsWith('/api/trust') ||
        path.startsWith('/api/mcp') ||
        path.startsWith('/api/admin/') ||
        path.startsWith('/api/v1/archive') ||
        path === '/search' ||
        path.startsWith('/use/') ||
        path.startsWith('/methodology') ||
        path === '/privacy' ||
        path === '/terms' ||
        path === '/about' ||
        path === '/submit' ||
        path === '/mcp' ||
        path === '/connect' ||
        path === '/sitemap.xml' ||
        path.startsWith('/sitemaps/') ||
        path === '/llms.txt' ||
        path === '/llms-full.txt' ||
        path.startsWith('/llms-') ||
        path.startsWith('/l/') ||
        path.startsWith('/tools/') ||
        path.startsWith('/alternatives/') ||
        path.startsWith('/category/') ||
        path.startsWith('/built-with/') ||
        path.startsWith('/badge/') ||
        path.startsWith('/permissions/') ||
        Boolean(parseCategoryPermissionsPath(path)) ||
        path.startsWith('/archive') ||
        path === '/agent-security' ||
        path === '/security-skills' ||
        path === '/checked' ||
        path === '/threat-gauge' ||
        path === '/gauge' ||
        path.startsWith('/gauge/') ||
        path === '/check' ||
        (path.endsWith('.md') && !path.startsWith('/.well-known/')) ||
        (path.endsWith('.json') && !path.startsWith('/.well-known/'));

      if (needsDb) sql = createSql(env);
      const requireSql = () => {
        if (!sql) sql = createSql(env);
        return sql;
      };

      // Legacy SSE transport is retired (Workers cancels long-lived streams). Point clients at Streamable HTTP.
      if (path === '/mcp/sse' || path.startsWith('/mcp/sse/')) {
        const res = Response.json(
          {
            error: {
              code: 'gone',
              message:
                'Legacy MCP SSE transport is no longer available. Use Streamable HTTP at /api/mcp.',
              mcp: `${pub}/api/mcp`,
            },
          },
          { status: 410, headers: { allow: 'POST' } },
        );
        await logRequest(env, req, path, 410, 'mcp');
        return secure(res);
      }

      // ----- Remote MCP (Streamable HTTP) -----
      if (path === '/api/mcp') {
        if (!isAllowedMcpOrigin(req.headers.get('origin'), pub)) {
          const res = mcpOriginForbidden();
          await logRequest(env, req, path, 403, 'mcp');
          return secure(res);
        }
        const protocolHeader = req.headers.get('mcp-protocol-version');
        if (protocolHeader && !isSupportedMcpProtocolVersion(protocolHeader)) {
          const res = mcpBadProtocolVersion();
          await logRequest(env, req, path, 400, 'mcp');
          return secure(res);
        }
        if (method === 'GET') {
          // Streamable HTTP GET is optional for server→client streams; we accept POST.
          const res = new Response('', {
            status: 405,
            headers: { allow: 'POST', 'content-type': 'text/plain; charset=utf-8' },
          });
          await logRequest(env, req, path, 405, 'mcp');
          return secure(res);
        }
        if (method === 'DELETE') {
          const res = new Response(null, { status: 405 });
          await logRequest(env, req, path, 405, 'mcp');
          return secure(res);
        }
        if (method === 'POST') {
          let body: unknown;
          try {
            body = await req.json();
          } catch {
            const res = Response.json(
              { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
              { status: 400 },
            );
            await logRequest(env, req, path, 400, 'mcp');
            return secure(res);
          }
          const result = await handleMcpPost(sql!, body, {
            ip: req.headers.get('cf-connecting-ip') ?? undefined,
            userAgent: req.headers.get('user-agent') ?? undefined,
          });
          const version =
            result.protocolVersion ||
            protocolHeader ||
            MCP_PREFERRED_PROTOCOL_VERSION ||
            MCP_PROTOCOL_VERSION;
          if (result.status === 202) {
            const res = new Response(null, {
              status: 202,
              headers: { 'mcp-protocol-version': version },
            });
            await logRequest(env, req, path, 202, 'mcp');
            return secure(res);
          }
          const res = Response.json(result.body, {
            status: result.status,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'mcp-protocol-version': version,
            },
          });
          await logRequest(env, req, path, result.status, 'mcp');
          return secure(res);
        }
      }

      // ----- Trust API -----
      if (path === '/api/trust/tools-ui.json' && method === 'GET') {
        const slugsParam = url.searchParams.get('slugs') || '';
        const slugOne = url.searchParams.get('slug') || '';
        const slugs = [
          ...slugsParam.split(','),
          slugOne,
        ]
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 150);
        if (!slugs.length) {
          const res = Response.json(
            {},
            { headers: { 'cache-control': 'public, max-age=60', 'content-type': 'application/json; charset=utf-8' } },
          );
          await logRequest(env, req, path, 200, 'api');
          return secure(res);
        }
        const listings = await listPublishedBySlugs(sql!, slugs);
        const body = JSON.stringify(toolsPayloadFromListings(listings));
        const res = new Response(body, {
          status: 200,
          headers: {
            'cache-control': 'public, max-age=60',
            'content-type': 'application/json; charset=utf-8',
          },
        });
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      if (path === '/api/trust/suggest.json' && method === 'GET') {
        const cache = edgeCache();
        const cacheKey = ssrPageCacheKey(['api', 'suggest', 'v2'], { deployId: ssrDeployId(env) });
        const cached = await getCachedSsrPage(
          cache,
          cacheKey,
          async () => {
            const db = requireSql();
            // Full published set, lightweight id/name/slug index (not top-500).
            const rows = await listSuggestIndex(db);
            const items = rows.map((r) => {
              const cats = r.categories.map((c) => c.toLowerCase());
              let ty = 'prod';
              if (r.kind === 'mcp_server' || cats.includes('mcp')) ty = 'mcp';
              else if (r.kind === 'agent' || cats.includes('agent')) ty = 'agent';
              else if (cats.includes('coding') || cats.includes('devops')) ty = 'code';
              else if (cats.includes('security')) ty = 'sec';
              else if (cats.includes('voice') || cats.includes('image') || cats.includes('design'))
                ty = 'media';
              else if (cats.includes('search') || cats.includes('data')) ty = 'data';
              else if (cats.includes('llm') || cats.includes('saas') || cats.includes('open-source'))
                ty = 'plat';
              return {
                id: r.id,
                slug: r.slug,
                name: r.name,
                trust: r.trust,
                ty,
              };
            });
            return JSON.stringify({ items });
          },
          SSR_CACHE_TTL_SECONDS,
        );
        const res = new Response(cached.body, {
          status: 200,
          headers: {
            ...ssrCacheHeaders(cached.cacheStatus, 120),
            'content-type': 'application/json; charset=utf-8',
          },
        });
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      if (path === '/api/trust/listings.json' && method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const listings = q
          ? await searchPublished(sql!, q, 500)
          : await listPublished(sql!, 5000);
        const res = Response.json(
          {
            product: 'AIskimo',
            company: 'AI×CYBER',
            companyUrl: 'https://aixcyber.com',
            methodology: `${pub}/methodology`,
            query: q || undefined,
            count: listings.length,
            listings: listings.map((l) => ({
              ...l,
              trust: l.trust
                ? {
                    ...l.trust,
                    label: l.trust.label,
                    coverage: l.trust.coverage,
                    stale: l.trust.stale,
                  }
                : undefined,
            })),
          },
          { headers: { 'cache-control': 'public, max-age=120' } },
        );
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      if (path === '/api/trust/listings.md' && method === 'GET') {
        const listings = await listPublished(sql!, 5000);
        const res = new Response(listingsMarkdown(pub, listings), {
          headers: { 'content-type': 'text/markdown; charset=utf-8' },
        });
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      if (path === '/api/trust/visits' && method === 'GET') {
        const payload = await readVisitsPayload(env.AISKIMO_CACHE);
        const res = Response.json(payload, {
          headers: {
            'cache-control': 'public, max-age=20',
            'access-control-allow-origin': '*',
          },
        });
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      if (path === '/api/trust/check-before-install' && method === 'GET') {
        const verdictBody = await checkBeforeInstallVerdict(sql!, {
          url: url.searchParams.get('url') || undefined,
          slug: url.searchParams.get('slug') || undefined,
        });
        const v = (verdictBody as { verdict?: string }).verdict;
        if (v === 'pass' || v === 'caution' || v === 'block' || v === 'unknown') {
          bufferCheckVerdict(v as CheckVerdict);
        }
        const res = Response.json(verdictBody);
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      if (path === '/api/trust/listings' && method === 'POST') {
        const body = await readJson(req);
        const result = await submitListing(sql!, toSubmission(body), {
          ip: req.headers.get('cf-connecting-ip') ?? undefined,
          userAgent: req.headers.get('user-agent') ?? undefined,
          runChecks: true,
        });
        const isForm = (req.headers.get('content-type') || '').includes(
          'application/x-www-form-urlencoded',
        );
        if (!result.ok) {
          const res = isForm
            ? page(renderNotFound(pub, '/submit').replace('Not found', 'Submission failed'), result.status)
            : Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return secure(res);
        }
        // Pending moderation : thank-you, not public listing redirect
        if (isForm) {
          const res = page(
            `<!doctype html><html><body style="font-family:Instrument Sans,system-ui;padding:2rem"><h1>Thanks</h1><p>Your listing was received and is pending review. Contact <a href="mailto:hello@aixcyber.com">hello@aixcyber.com</a>.</p><a href="/">Back</a></body></html>`,
            201,
          );
          await logRequest(env, req, path, 201, 'api');
          return secure(res);
        }
        const res = Response.json(
          { listing: result.listing, status: result.listing.status },
          { status: 201 },
        );
        await logRequest(env, req, path, 201, 'api');
        return secure(res);
      }

      const recheck = path.match(/^\/api\/trust\/listings\/([^/]+)\/recheck$/);
      if (recheck && method === 'POST') {
        const token = req.headers.get('x-aiskimo-recheck-token') || '';
        if (env.RECHECK_TOKEN && token !== env.RECHECK_TOKEN) {
          const res = Response.json({ error: { code: 'unauthorized' } }, { status: 401 });
          await logRequest(env, req, path, 401, 'api');
          return secure(res);
        }
        const result = await recheckListing(sql!, decodeURIComponent(recheck[1]), {
          ip: req.headers.get('cf-connecting-ip') ?? undefined,
          githubToken: env.GITHUB_TOKEN,
        });
        if (!result.ok) {
          const res = Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return secure(res);
        }
        const res = Response.json({ listing: result.listing, report: result.report });
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      const listingApi = path.match(/^\/api\/trust\/listings\/([^/]+)$/);
      if (listingApi && method === 'GET') {
        const listing = await getBySlug(sql!, decodeURIComponent(listingApi[1]));
        if (!listing || listing.status !== 'published') {
          const res = Response.json({ error: { code: 'not_found' } }, { status: 404 });
          await logRequest(env, req, path, 404, 'api');
          return secure(res);
        }
        const res = Response.json(
          { listing },
          { headers: { 'cache-control': 'public, max-age=60' } },
        );
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      if (path === '/api/trust/disputes' && method === 'POST') {
        const body = await readJson(req);
        const result = await submitDispute(
          sql!,
          {
            listingSlug: body.listingSlug ? String(body.listingSlug) : undefined,
            name: body.name ? String(body.name) : undefined,
            email: body.email ? String(body.email) : undefined,
            message: String(body.message ?? ''),
          },
          { ip: req.headers.get('cf-connecting-ip') ?? undefined },
        );
        if (!result.ok) {
          const res = Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return secure(res);
        }
        const isForm = (req.headers.get('content-type') || '').includes(
          'application/x-www-form-urlencoded',
        );
        if (isForm) {
          return secure(
            page(
              `<!doctype html><html><body style="font-family:Instrument Sans,system-ui;padding:2rem"><h1>Thanks</h1><p>Correction received (stored privately). Contact <a href="mailto:hello@aixcyber.com">hello@aixcyber.com</a>.</p><a href="/">Back</a></body></html>`,
              201,
            ),
          );
        }
        return secure(Response.json({ ok: true, id: result.id }, { status: 201 }));
      }

      if (path === '/api/trust/review-leads' && method === 'POST') {
        const body = await readJson(req);
        const leadIn = toLead(body);
        if (!leadIn.consent || leadIn.consent !== 'yes') {
          const res = Response.json(
            { error: { code: 'consent_required', message: 'Consent is required.' } },
            { status: 422 },
          );
          await logRequest(env, req, path, 422, 'api');
          return secure(res);
        }
        const result = await submitReviewLead(sql!, leadIn, {
          ip: req.headers.get('cf-connecting-ip') ?? undefined,
          userAgent: req.headers.get('user-agent') ?? undefined,
          consentVersion: 'privacy-consent-v1',
          consentText:
            'I agree that AIskimo / AI×CYBER may store my contact details and message to follow up about this review request. We’ll follow up from hello@aixcyber.com. No automated emails are sent. Leads are retained for up to 12 months, then deleted.',
        });
        if (!result.ok) {
          const res = Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return secure(res);
        }
        const isForm = (req.headers.get('content-type') || '').includes(
          'application/x-www-form-urlencoded',
        );
        if (isForm) {
          const res = page(
            `<!doctype html><html><body style="font-family:Instrument Sans,system-ui;padding:2rem"><h1>Thanks</h1><p>We'll follow up by email from hello@aixcyber.com. No automated emails are sent.</p><a href="/">Back to AIskimo</a></body></html>`,
            201,
          );
          await logRequest(env, req, path, 201, 'api');
          return secure(res);
        }
        const res = Response.json(
          {
            ok: true,
            leadId: result.lead.id,
            emailed: false,
            message: "We'll follow up by email from hello@aixcyber.com. No automated emails are sent.",
          },
          { status: 201 },
        );
        await logRequest(env, req, path, 201, 'api');
        return secure(res);
      }

      // Moderator publish (pending → published)
      const publishMatch = path.match(/^\/api\/admin\/listings\/([^/]+)\/publish$/);
      if (publishMatch && method === 'POST') {
        if (!(await adminBearerAuthorized(req.headers.get('authorization'), env.ADMIN_TOKEN))) {
          const res = Response.json({ error: { code: 'unauthorized' } }, { status: 401 });
          await logRequest(env, req, path, 401, 'api');
          return secure(res);
        }
        const result = await publishListing(sql!, decodeURIComponent(publishMatch[1]));
        if (!result.ok) {
          const res = Response.json({ error: result.error }, { status: result.status });
          await logRequest(env, req, path, result.status, 'api');
          return secure(res);
        }
        const res = Response.json({ ok: true, listing: result.listing });
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      // Manual SEO cache rebuild (KV sitemap + alts index). Debounced + IP rate limited.
      if (path === '/api/admin/rebuild-cache' && method === 'POST') {
        if (!(await adminBearerAuthorized(req.headers.get('authorization'), env.ADMIN_TOKEN))) {
          const res = Response.json({ error: { code: 'unauthorized' } }, { status: 401 });
          await logRequest(env, req, path, 401, 'api');
          return secure(res);
        }
        try {
          const ip = req.headers.get('cf-connecting-ip') || 'unknown';
          const rateKey = `admin:rebuild:${await sha256Hex(ip)}`;
          await assertIpRateLimit(sql!, rateKey, 12);
        } catch (err) {
          if (isRateLimited(err) || err instanceof RateLimitedError) {
            const res = Response.json({ error: { code: 'rate_limited' } }, { status: 429 });
            await logRequest(env, req, path, 429, 'api');
            return secure(res);
          }
          throw err;
        }
        const outcome = await runCronStep('admin_seo_cache_rebuild', () =>
          rebuildSeoCacheJob(env, sql!, { debounce: true }),
        );
        if (!outcome.ok) {
          const res = Response.json(
            { error: { code: 'rebuild_failed', message: outcome.error } },
            { status: 500 },
          );
          await logRequest(env, req, path, 500, 'api');
          return secure(res);
        }
        const res = Response.json({ ok: true, ...outcome.result });
        await logRequest(env, req, path, 200, 'api');
        return secure(res);
      }

      // Archive API : dedicated agents/feed_events/threads tables; private archive rows stay 404
      if (path.startsWith('/api/v1/archive') && method === 'GET') {
        try {
          if (path === '/api/v1/archive/agents') {
            const items = await archiveListAgents(sql!);
            const res = Response.json({
              archive: true,
              message: 'Read-only agent directory.',
              items,
            });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }
          if (path === '/api/v1/archive/feed') {
            const items = await archiveListFeed(sql!);
            const res = Response.json({
              archive: true,
              message: 'Read-only agent feed archive.',
              items,
            });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }
          if (path === '/api/v1/archive/search') {
            const q = url.searchParams.get('q') || '';
            const result = await archiveSearch(sql!, q);
            const res = Response.json({ archive: true, query: q, ...result });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }
          if (path === '/api/v1/archive/threads') {
            const { rows } = await sql!.query<{ id: string; payload: unknown }>(
              `SELECT id, payload FROM threads ORDER BY id LIMIT 50`,
            );
            const res = Response.json({
              archive: true,
              items: rows.map((r) => ({
                collection: 'threads',
                doc_id: r.id,
                payload: r.payload,
                source: 'threads',
              })),
            });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }
          if (path === '/api/v1/archive/similar') {
            const res = Response.json({
              archive: true,
              message: 'Similar-match is read-only; POST body accepted as search q.',
              items: [],
            });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }

          const profileSub = path.match(
            /^\/api\/v1\/archive\/agents\/profiles\/([^/]+)\/(jobs|faq|connections)$/,
          );
          if (profileSub) {
            const sub = profileSub[2] as 'jobs' | 'faq' | 'connections';
            const found = await archiveProfileSubcollection(sql!, profileSub[1], sub);
            if (!found) {
              const res = Response.json({ error: 'not_found', archive: true }, { status: 404 });
              await logRequest(env, req, path, 404, 'archive');
              return secure(res);
            }
            const res = Response.json({ archive: true, agent: found.agent, items: found.items });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }

          const profile = path.match(/^\/api\/v1\/archive\/agents\/profiles\/([^/]+)$/);
          const byHandle = path.match(/^\/api\/v1\/archive\/agents\/by-handle\/([^/]+)$/);
          const agentId = path.match(/^\/api\/v1\/archive\/agents\/([^/]+)$/);
          const agentKey = profile?.[1] || byHandle?.[1] || agentId?.[1];
          if (
            agentKey &&
            !['profiles', 'posts', 'threads', 'by-handle', 'feed', 'search'].includes(agentKey)
          ) {
            const item = await archiveAgentByKey(sql!, agentKey);
            if (!item) {
              const res = Response.json({ error: 'not_found', archive: true }, { status: 404 });
              await logRequest(env, req, path, 404, 'archive');
              return secure(res);
            }
            const res = Response.json({ archive: true, item });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }

          const post = path.match(/^\/api\/v1\/archive\/agents\/posts\/([^/]+)$/);
          if (post) {
            const item = await archiveFeedEvent(sql!, post[1]);
            if (!item) {
              const res = Response.json({ error: 'not_found', archive: true }, { status: 404 });
              await logRequest(env, req, path, 404, 'archive');
              return secure(res);
            }
            const res = Response.json({ archive: true, item });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }

          const thread = path.match(/^\/api\/v1\/archive\/agents\/threads\/([^/]+)$/);
          if (thread) {
            const item = await archiveThread(sql!, thread[1]);
            if (!item) {
              const res = Response.json({ error: 'not_found', archive: true }, { status: 404 });
              await logRequest(env, req, path, 404, 'archive');
              return secure(res);
            }
            const res = Response.json({ archive: true, item });
            await logRequest(env, req, path, 200, 'archive');
            return secure(res);
          }

          // Private / unknown archive routes → 404 (do not dump mixed collections)
          const res = Response.json({ error: 'not_found', archive: true, path }, { status: 404 });
          await logRequest(env, req, path, 404, 'archive');
          return secure(res);
        } catch (err) {
          console.error('archive api', err);
          const res = Response.json(
            { error: 'archive_unavailable', archive: true, path },
            { status: 500 },
          );
          await logRequest(env, req, path, 500, 'archive');
          return secure(res);
        }
      }

      if (path === '/sitemap.xml' && method === 'GET') {
        // Serve prebuilt XML from KV only — never build on the request path (Free-plan CPU).
        const res = await serveSitemapIndexFromKv(asCacheKv(env.AISKIMO_CACHE), pub, req);
        await logRequest(env, req, path, res.status, 'seo');
        return secure(res);
      }

      const sitemapChild = path.match(
        /^\/sitemaps\/(listings|categories|resources|compare|permissions|is-safe|gauge)(?:-(\d+))?\.xml$/,
      );
      if (sitemapChild && method === 'GET') {
        const kind = sitemapChild[1] as SitemapChildKind;
        const partNum = sitemapChild[2] ? Number(sitemapChild[2]) : 1;
        const res = await serveSitemapChildFromKv(
          asCacheKv(env.AISKIMO_CACHE),
          kind,
          partNum,
          req,
        );
        await logRequest(env, req, path, res.status, 'seo');
        return secure(res);
      }

      if (path === '/llms.txt' && method === 'GET') {
        const kv = asCacheKv(env.AISKIMO_CACHE);
        const cached = await loadLlmsTxt(kv, ssrDeployId(env));
        const body =
          cached ??
          renderLlmsTxt(pub, await getPublishedCatalogue(sql!));
        const res = new Response(body, {
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'public, max-age=300',
            ...(cached ? { 'x-aiskimo-cache': 'kv' } : { 'x-aiskimo-cache': 'miss' }),
          },
        });
        await logRequest(env, req, path, 200, 'seo');
        return secure(res);
      }

      if (path === '/llms-full.txt' && method === 'GET') {
        const page = parsePageParam(url.searchParams.get('page'));
        if (page == null) {
          const res = new Response('Not found\n', { status: 404 });
          await logRequest(env, req, path, 404, 'seo');
          return secure(res);
        }
        const kv = asCacheKv(env.AISKIMO_CACHE);
        const cached = await loadLlmsFullTxt(kv, page, ssrDeployId(env));
        if (cached) {
          const res = new Response(cached, {
            headers: {
              'content-type': 'text/plain; charset=utf-8',
              'cache-control': 'public, max-age=300',
              'x-aiskimo-cache': 'kv',
            },
          });
          await logRequest(env, req, path, 200, 'seo');
          return secure(res);
        }
        const listings = await getPublishedCatalogue(sql!);
        const publishedCount = listings.filter((l) => isListingIndexable(l)).length;
        if (!isLlmsFullPageInRange(publishedCount, page)) {
          const res = new Response('Not found\n', {
            status: 404,
            headers: { 'content-type': 'text/plain; charset=utf-8' },
          });
          await logRequest(env, req, path, 404, 'seo');
          return secure(res);
        }
        const res = new Response(renderLlmsFullTxt(pub, listings, { page }), {
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'public, max-age=300',
            'x-aiskimo-cache': 'miss',
          },
        });
        await logRequest(env, req, path, 200, 'seo');
        return secure(res);
      }

      if (
        (path === '/.well-known/aiskimo.json' || path === '/.well-known/aiskimo.legacy.json') &&
        method === 'GET'
      ) {
        const asset = await env.ASSETS.fetch(new Request(new URL(path, req.url)));
        if (asset.status === 200) {
          await logRequest(env, req, path, 200, 'well_known');
          return secure(
            new Response(asset.body, {
              status: 200,
              headers: {
                'content-type': 'application/json; charset=utf-8',
                'cache-control': 'public, max-age=300',
              },
            }),
          );
        }
        const res = Response.json({ error: 'not_found' }, { status: 404 });
        await logRequest(env, req, path, 404, 'well_known');
        return secure(res);
      }

      // Must run before generic /.json SEO twins (otherwise /server.json → 404).
      if ((path === '/server.json' || path === '/.well-known/mcp/server.json') && method === 'GET') {
        const body = buildMcpServerJson(pub);
        const res = Response.json(body, {
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'public, max-age=300',
          },
        });
        await logRequest(env, req, path, 200, 'well_known');
        return secure(res);
      }

      if (path === '/.well-known/mcp-registry-auth' && method === 'GET') {
        const res = new Response(MCP_REGISTRY_AUTH_BODY + '\n', {
          headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'public, max-age=300',
          },
        });
        await logRequest(env, req, path, 200, 'well_known');
        return secure(res);
      }

      if (path === '/.well-known/security.txt' && method === 'GET') {
        const body = [
          'Contact: mailto:hello@aixcyber.com',
          'Preferred-Languages: en',
          `Canonical: ${pub}/.well-known/security.txt`,
          'Expires: 2027-12-31T00:00:00.000Z',
        ].join('\n');
        return secure(
          new Response(body, {
            headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' },
          }),
        );
      }

      const badge = path.match(/^\/badge\/([^/]+)\.svg$/);
      if (badge && (method === 'GET' || method === 'HEAD')) {
        const listing = await getBySlug(sql!, decodeURIComponent(badge[1]));
        const svg = renderListingBadgeSvg(listing, pub);
        const res = new Response(method === 'HEAD' ? null : `${svg}\n`, {
          headers: {
            'content-type': 'image/svg+xml; charset=utf-8',
            'cache-control': 'public, max-age=3600',
            'access-control-allow-origin': '*',
          },
        });
        await logRequest(env, req, path, 200, 'badge');
        return secure(res);
      }

      if (method === 'GET' || method === 'HEAD') {
        if (path === '/') {
          const q = url.searchParams.get('q')?.trim() || '';
          if (q) {
            // Prefer dedicated /search so GET forms and crawlers share one URL.
            return secure(Response.redirect(`${pub}/search?q=${encodeURIComponent(q)}`, 302));
          }
          const sampleSponsors =
            url.searchParams.get('sponsors') === 'sample' ||
            env.AISKIMO_SPONSORS_SAMPLE === '1' ||
            env.AISKIMO_SPONSORS_SAMPLE === 'true';
          if (sampleSponsors) {
            // Preview-only filled inventeds; never cache into the live homepage key.
            const db = requireSql();
            const totalPublished = await countPublished(db);
            const listings = await listPublished(db, 120);
            const html = renderHome(pub, listings, { totalPublished, sampleSponsors: true });
            const res = page(html, 200, 0);
            await logRequest(env, req, path, 200, 'ssr');
            return secure(res);
          }
          const cache = edgeCache();
          // Prefer cron-built KV HTML, then edge cache, then Postgres.
          const cached = await getCachedSsrPage(
            cache,
            ssrPageCacheKey(['page', 'home'], { deployId: ssrDeployId(env) }),
            async () => {
              const fromKv = await loadHomeHtml(asCacheKv(env.AISKIMO_CACHE), ssrDeployId(env));
              if (fromKv) return fromKv;
              const db = requireSql();
              const totalPublished = await countPublished(db);
              // Featured (~23) + more pills (~80) need ~103; pad for ranking headroom.
              const listings = await listPublished(db, 120);
              return renderHome(pub, listings, { totalPublished });
            },
            SSR_CACHE_TTL_SECONDS,
          );
          const res = new Response(injectAnalytics(cached.body, env), {
            status: 200,
            headers: ssrCacheHeaders(cached.cacheStatus, 60),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        if (path === '/search') {
          const q = url.searchParams.get('q')?.trim() || '';
          let listings = q ? await searchPublished(sql!, q, 200) : [];
          if (q) {
            const tag = resolveUseTagQuery(q);
            if (tag) {
              const pool = await getPublishedCatalogue(sql!);
              const tagged = filterByUseTag(pool, tag);
              const byId = new Map(listings.map((l) => [l.id, l]));
              for (const l of tagged) byId.set(l.id, l);
              listings = [...byId.values()].filter((l) => listingMatchesSearch(l, q));
            }
          }
          const body = renderSearch(pub, listings, { query: q });
          const res = page(body, 200, 0);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const usePageMatch = path.match(/^\/use\/([^/]+)(?:\/page\/(\d+))?$/);
        if (usePageMatch) {
          const rawTag = decodeURIComponent(usePageMatch[1]).toLowerCase();
          if (!isUseTag(rawTag)) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const pageNum = parsePageParam(usePageMatch[2] ?? url.searchParams.get('page'));
          if (pageNum == null) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const cache = edgeCache();
          const cacheKey = ssrPageCacheKey(['page', 'use', rawTag, pageNum], { deployId: ssrDeployId(env) });
          if (cache) {
            try {
              const hit = await cache.match(mosaicCacheRequest(cacheKey));
              if (hit) {
                const body = await hit.text();
                if (body) {
                  const noindex = /name="robots" content="noindex/i.test(body);
                  const res = new Response(injectAnalytics(body, env), {
                    status: 200,
                    headers: {
                      ...ssrCacheHeaders('HIT', noindex ? 60 : 120),
                      ...(noindex ? { 'X-Robots-Tag': 'noindex, follow' } : {}),
                    },
                  });
                  await logRequest(env, req, path, 200, 'ssr');
                  return secure(res);
                }
              }
            } catch {
              /* fall through */
            }
          }
          const db = requireSql();
          const kvIds = await loadOrderedListIdsIndex(asCacheKv(env.AISKIMO_CACHE));
          const ordered = kvIds?.use[rawTag];
          let listings: Awaited<ReturnType<typeof listByIdsOrdered>>;
          let total: number;
          if (ordered) {
            const sliced = sliceOrderedIds(ordered, pageNum, DIRECTORY_PAGE_SIZE);
            total = sliced.total;
            if (
              !isPageInRange(pageNum, total, DIRECTORY_PAGE_SIZE) ||
              (total > 0 && pageNum > 1 && sliced.pageIds.length === 0)
            ) {
              const res = page(renderNotFound(pub, path), 404);
              await logRequest(env, req, path, 404, 'ssr');
              return secure(res);
            }
            listings = await listByIdsOrdered(db, sliced.pageIds);
          } else {
            const pool = await getPublishedCatalogue(db);
            const matched = sortByTrustScore(filterByUseTag(pool, rawTag));
            total = matched.length;
            if (
              !isPageInRange(pageNum, total, DIRECTORY_PAGE_SIZE) ||
              (total > 0 && pageNum > 1 && paginateSlice(matched, pageNum).length === 0)
            ) {
              const res = page(renderNotFound(pub, path), 404);
              await logRequest(env, req, path, 404, 'ssr');
              return secure(res);
            }
            listings = paginateSlice(matched, pageNum, DIRECTORY_PAGE_SIZE);
          }
          const noindex = !isUseTagPageIndexable(listings);
          const body = renderUseTag(pub, rawTag, listings, {
            page: pageNum,
            total,
            noindex,
          });
          if (cache) {
            try {
              await cache.put(
                mosaicCacheRequest(cacheKey),
                new Response(body, {
                  headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': `public, max-age=${SSR_CACHE_TTL_SECONDS}`,
                  },
                }),
              );
            } catch {
              /* ignore */
            }
          }
          const res = new Response(injectAnalytics(body, env), {
            status: 200,
            headers: {
              ...ssrCacheHeaders('MISS', noindex ? 60 : 120),
              ...(noindex ? { 'X-Robots-Tag': 'noindex, follow' } : {}),
            },
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const directoryPageMatch = path.match(/^\/directory(?:\/page\/(\d+))?$/);
        if (directoryPageMatch) {
          const pageNum = parsePageParam(directoryPageMatch[1] ?? url.searchParams.get('page'));
          if (pageNum == null) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const cache = edgeCache();
          const cacheKey = ssrPageCacheKey(['page', 'dir', pageNum], { deployId: ssrDeployId(env) });
          // Cache lookup BEFORE connecting to Postgres so HIT skips the DB entirely.
          if (cache) {
            try {
              const hit = await cache.match(mosaicCacheRequest(cacheKey));
              if (hit) {
                const body = await hit.text();
                if (body) {
                  const res = new Response(injectAnalytics(body, env), {
                    status: 200,
                    headers: ssrCacheHeaders('HIT', 120),
                  });
                  await logRequest(env, req, path, 200, 'ssr');
                  return secure(res);
                }
              }
            } catch {
              /* fall through to MISS */
            }
          }
          const db = requireSql();
          const kvIds = await loadOrderedListIdsIndex(asCacheKv(env.AISKIMO_CACHE));
          let listings: Awaited<ReturnType<typeof listByIdsOrdered>>;
          let total: number;
          if (kvIds?.directory?.length) {
            const sliced = sliceOrderedIds(kvIds.directory, pageNum, DIRECTORY_PAGE_SIZE);
            total = sliced.total;
            if (
              !isPageInRange(pageNum, total, DIRECTORY_PAGE_SIZE) ||
              (total > 0 && sliced.pageIds.length === 0)
            ) {
              const res = page(renderNotFound(pub, path), 404);
              await logRequest(env, req, path, 404, 'ssr');
              return secure(res);
            }
            listings = await listByIdsOrdered(db, sliced.pageIds);
          } else {
            const pageResult = await listPublishedPage(db, pageNum, DIRECTORY_PAGE_SIZE);
            listings = pageResult.listings;
            total = pageResult.total;
            if (
              !isPageInRange(pageNum, total, DIRECTORY_PAGE_SIZE) ||
              (total > 0 && listings.length === 0)
            ) {
              const res = page(renderNotFound(pub, path), 404);
              await logRequest(env, req, path, 404, 'ssr');
              return secure(res);
            }
          }
          const body = renderDirectory(pub, listings, { page: pageNum, total });
          if (cache) {
            try {
              await cache.put(
                mosaicCacheRequest(cacheKey),
                new Response(body, {
                  headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': `public, max-age=${SSR_CACHE_TTL_SECONDS}`,
                  },
                }),
              );
            } catch {
              /* ignore */
            }
          }
          const res = new Response(injectAnalytics(body, env), {
            status: 200,
            headers: ssrCacheHeaders('MISS', 120),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/methodology') {
          const res = page(renderMethodology(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/methodology/security-score') {
          const res = page(renderMethodology(pub, 'security'), 200, 300);
          return secure(res);
        }
        if (path === '/methodology/trust-score') {
          const res = page(renderMethodology(pub, 'trust'), 200, 300);
          return secure(res);
        }
        if (path === '/methodology/changelog') {
          const res = page(renderMethodology(pub, 'changelog'), 200, 300);
          return secure(res);
        }
        if (path === '/privacy') {
          const res = page(renderPrivacy(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/submit') {
          const res = page(renderSubmit(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/advertise') {
          const res = page(renderAdvertise(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/mcp') {
          // Design v4: connect page owns this surface; keep /mcp working via 301.
          return secure(Response.redirect(`${pub}/connect`, 301));
        }
        if (path === '/connect') {
          const res = page(renderConnect(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        // Machine-readable listing pages BEFORE HTML /l/{slug} (slug must not swallow .md/.json)
        const listingMdEarly = path.match(/^\/l\/([^/]+)\.md$/);
        if (listingMdEarly) {
          const listing = await getBySlug(sql!, decodeURIComponent(listingMdEarly[1]));
          if (!listing || listing.status !== 'published') {
            const res = new Response('Not found\n', { status: 404 });
            await logRequest(env, req, path, 404, 'seo');
            return secure(res);
          }
          const md = [
            `# ${listing.name}`,
            '',
            listing.description,
            '',
            `- Label: ${listing.trust?.labelText ?? 'Not checked'}`,
            `- Security: ${listing.trust?.security.score ?? 'n/a'} (coverage ${listing.trust?.security.coverage ?? 'n/a'}%)`,
            `- Trust: ${listing.trust?.trust.score ?? 'n/a'} (coverage ${listing.trust?.trust.coverage ?? 'n/a'}%)`,
            `- Coverage: ${listing.trust?.coverage ?? 'n/a'}%`,
            `- Canonical: ${pub}/tools/${listing.slug}/safety`,
            `- Safety: ${pub}/tools/${listing.slug}/safety`,
            '',
            '## Checks',
            ...(listing.trust?.checks ?? []).map(
              (c) =>
                `- **${c.id}** (${c.status}): ${c.summary} : ${c.points}/${c.maxPoints}`,
            ),
            '',
          ].join('\n');
          const res = new Response(md, {
            headers: {
              'content-type': 'text/markdown; charset=utf-8',
              link: `<${pub}/tools/${listing.slug}/safety>; rel="canonical"`,
            },
          });
          await logRequest(env, req, path, 200, 'seo');
          return secure(res);
        }

        const listingJsonEarly = path.match(/^\/l\/([^/]+)\.json$/);
        if (listingJsonEarly) {
          const listing = await getBySlug(sql!, decodeURIComponent(listingJsonEarly[1]));
          if (!listing || listing.status !== 'published') {
            const res = Response.json({ error: 'not_found' }, { status: 404 });
            await logRequest(env, req, path, 404, 'seo');
            return secure(res);
          }
          const res = Response.json(
            {
              canonical: `${pub}/tools/${listing.slug}/safety`,
              listing,
              security: listing.trust?.security.score ?? null,
              trust: listing.trust?.trust.score ?? null,
              coverage: listing.trust?.coverage ?? null,
              label: listing.trust?.label ?? null,
            },
            {
              headers: {
                'content-type': 'application/json; charset=utf-8',
                link: `<${pub}/tools/${listing.slug}/safety>; rel="canonical"`,
              },
            },
          );
          await logRequest(env, req, path, 200, 'seo');
          return secure(res);
        }

        if (path === '/openapi.json') {
          const res = Response.json({
            openapi: '3.0.3',
            info: {
              title: 'AIskimo Trust Index API',
              version: '0.1.0',
              contact: { email: 'hello@aixcyber.com', url: 'https://aixcyber.com' },
            },
            paths: {
              '/api/trust/listings.json': { get: { summary: 'List published listings' } },
              '/api/trust/listings.md': { get: { summary: 'Markdown directory' } },
              '/api/trust/listings': { post: { summary: 'Submit listing (pending moderation)' } },
              '/api/trust/listings/{slug}': { get: { summary: 'Get one listing' } },
              '/api/trust/listings/{slug}/recheck': {
                post: { summary: 'Re-run Security and Trust checks (IP rate limited)' },
              },
              '/api/trust/check-before-install': {
                get: { summary: 'Pass/caution/block/unknown verdict (published, fresh only)' },
              },
              '/api/trust/review-leads': {
                post: { summary: 'Request a deeper AI×CYBER review (consent required; no automated email)' },
              },
              '/api/mcp': {
                post: { summary: 'Remote MCP Streamable HTTP (search, lookup, check_before_install, submit)' },
              },
              '/api/admin/listings/{slug}/publish': {
                post: { summary: 'Moderator publish (Bearer ADMIN_TOKEN)' },
              },
              '/api/admin/rebuild-cache': {
                post: {
                  summary:
                    'Rebuild sitemap/alts KV cache (Bearer ADMIN_TOKEN; rate limited; debounced)',
                },
              },
            },
          });
          await logRequest(env, req, path, 200, 'seo');
          return secure(res);
        }

        // HTML routes must not treat /category/x.md (etc.) as HTML slugs : leave those for SEO handlers below.
        const isSeoTwinPath = /\.(md|json)$/i.test(path);

        // Legacy /l/<slug> HTML consolidates into the merged tool page.
        const listingMatch = !isSeoTwinPath ? path.match(/^\/l\/([^/]+)$/) : null;
        if (listingMatch) {
          const slug = decodeURIComponent(listingMatch[1]);
          const target = `${pub}/tools/${encodeURIComponent(slug)}/safety${url.search}`;
          await logRequest(env, req, path, 301, 'ssr');
          return secure(Response.redirect(target, 301));
        }

        const safetyMatch = !isSeoTwinPath ? path.match(/^\/tools\/([^/]+)\/safety$/) : null;
        if (safetyMatch) {
          const slug = decodeURIComponent(safetyMatch[1]);
          const wantFragment = url.searchParams.get('fragment') === '1';
          const cache = edgeCache();
          const cacheKey = wantFragment
            ? ssrPageCacheKey(['page', 'safety-frag', slug], { deployId: ssrDeployId(env) })
            : ssrPageCacheKey(['page', 'safety', slug], { deployId: ssrDeployId(env) });
          if (cache) {
            try {
              const hit = await cache.match(mosaicCacheRequest(cacheKey));
              if (hit) {
                const body = await hit.text();
                if (body) {
                  const res = new Response(wantFragment ? body : injectAnalytics(body, env), {
                    status: 200,
                    headers: {
                      ...ssrCacheHeaders('HIT', 120),
                      ...(wantFragment
                        ? { 'content-type': 'text/html; charset=utf-8' }
                        : {}),
                    },
                  });
                  await logRequest(env, req, path, 200, 'ssr');
                  return secure(res);
                }
              }
            } catch {
              /* fall through */
            }
          }
          const listing = await getBySlug(sql!, slug);
          if (!listing || listing.status !== 'published') {
            const res = wantFragment
              ? new Response('<p class="muted">Not found.</p>', {
                  status: 404,
                  headers: { 'content-type': 'text/html; charset=utf-8' },
                })
              : page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const body = wantFragment
            ? renderSafetyFragment(listing)
            : renderSafetyPage(pub, listing, await lightPeerPoolForListing(env, listing));
          if (cache) {
            try {
              await cache.put(
                mosaicCacheRequest(cacheKey),
                new Response(body, {
                  headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': `public, max-age=${SSR_CACHE_TTL_SECONDS}`,
                  },
                }),
              );
            } catch {
              /* ignore */
            }
          }
          const res = new Response(wantFragment ? body : injectAnalytics(body, env), {
            status: 200,
            headers: {
              ...ssrCacheHeaders('MISS', 120),
              ...(wantFragment ? { 'content-type': 'text/html; charset=utf-8' } : {}),
            },
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const isSafeSlug = !isSeoTwinPath ? parseIsSafePath(path) : null;
        if (isSafeSlug) {
          const timing = createTimingTracker();
          const kv = asCacheKv(env.AISKIMO_CACHE);
          const cache = edgeCache();
          timing.mark('kv');
          const gen = (await loadCompareGeneration(kv)) ?? 'stale';
          timing.end('kv');
          const cached = await getCachedSsrPage(
            cache,
            ssrPageCacheKey(['page', 'url', path, 'g', gen], { deployId: ssrDeployId(env) }),
            async () => {
              timing.mark('kv');
              const loaded = await loadCompareListingShardDetailed(kv, isSafeSlug);
              timing.end('kv');
              if (loaded.status === 'disallowed') return '';
              if (loaded.status === 'hit' && loaded.value.listing.status === 'published') {
                timing.mark('render');
                const htmlBody = renderIsSafePage(pub, loaded.value.listing, [
                  loaded.value.listing,
                  ...loaded.value.peers,
                ]);
                timing.end('render');
                return htmlBody;
              }
              // Stale / missing shard: Hyperdrive fallback so score changes still render.
              timing.mark('db');
              const db = requireSql();
              const listing = await getBySlug(db, isSafeSlug);
              if (!listing || listing.status !== 'published') {
                timing.end('db');
                return '';
              }
              const peerSlugs = await loadComparePeerSlugs(kv, listing.slug);
              let pool: Awaited<ReturnType<typeof getPublishedCatalogue>>;
              if (peerSlugs && peerSlugs.length) {
                const fromKv = await loadCompareListingsBySlug(kv, peerSlugs);
                pool =
                  fromKv && fromKv.length
                    ? [listing, ...fromKv.filter((l) => l.slug !== listing.slug)]
                    : await listPublishedBySlugs(db, [listing.slug, ...peerSlugs]);
              } else if (peerSlugs) {
                pool = [listing];
              } else {
                pool = await getPublishedCatalogue(db);
              }
              timing.end('db');
              timing.mark('render');
              const htmlBody = renderIsSafePage(pub, listing, pool);
              timing.end('render');
              return htmlBody;
            },
            EDGE_HTML_TTL_SECONDS,
          );
          if (!cached.body) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          timing.setCache(cached.cacheStatus === 'HIT' ? 'hit' : 'miss');
          const res = new Response(injectAnalytics(cached.body, env), {
            status: 200,
            headers: ssrEdgeCacheHeaders(cached.cacheStatus, {
              noindex: true,
              serverTiming: timing.header(),
              ttlSeconds: 120,
              swrSeconds: 30,
            }),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const compareSlugs = !isSeoTwinPath ? parseComparePath(path) : null;
        if (compareSlugs) {
          if (compareSlugs.a === compareSlugs.b) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const canonicalCompare = comparePath(compareSlugs.a, compareSlugs.b);
          if (path !== canonicalCompare) {
            await logRequest(env, req, path, 301, 'ssr');
            return secure(Response.redirect(`${pub}${canonicalCompare}`, 301));
          }
          const timing = createTimingTracker();
          const kv = asCacheKv(env.AISKIMO_CACHE);
          const cache = edgeCache();
          timing.mark('kv');
          const gen = (await loadCompareGeneration(kv)) ?? 'stale';
          timing.end('kv');
          const cached = await getCachedSsrPage(
            cache,
            ssrPageCacheKey(['page', 'url', path, 'g', gen], { deployId: ssrDeployId(env) }),
            async () => {
              timing.mark('kv');
              const loaded = await loadComparePairShardDetailed(kv, compareSlugs.a, compareSlugs.b);
              timing.end('kv');
              if (loaded.status === 'disallowed') return '';
              if (loaded.status === 'hit') {
                timing.mark('render');
                const htmlBody = renderComparePage(pub, loaded.value.a, loaded.value.b, [
                  loaded.value.a,
                  loaded.value.b,
                  ...loaded.value.related,
                ]);
                timing.end('render');
                return htmlBody;
              }
              const allowedKv = await isAllowedComparePairFromKv(
                kv,
                compareSlugs.a,
                compareSlugs.b,
              );
              if (allowedKv === false) return '';
              timing.mark('db');
              const db = requireSql();
              const left = await getBySlug(db, compareSlugs.a);
              const right = await getBySlug(db, compareSlugs.b);
              if (
                !left ||
                !right ||
                left.status !== 'published' ||
                right.status !== 'published'
              ) {
                timing.end('db');
                return '';
              }
              let pool: Awaited<ReturnType<typeof getPublishedCatalogue>>;
              if (allowedKv === true) {
                const peerSlugs = [
                  ...new Set<string>([
                    left.slug,
                    right.slug,
                    ...((await loadComparePeerSlugs(kv, left.slug)) ?? []),
                    ...((await loadComparePeerSlugs(kv, right.slug)) ?? []),
                  ]),
                ];
                const fromKv = await loadCompareListingsBySlug(kv, peerSlugs);
                if (fromKv && fromKv.length >= 2) {
                  const bySlug = new Map(fromKv.map((l) => [l.slug, l]));
                  bySlug.set(left.slug, left);
                  bySlug.set(right.slug, right);
                  pool = [...bySlug.values()];
                } else {
                  pool = await listPublishedBySlugs(db, peerSlugs);
                }
              } else {
                pool = await getPublishedCatalogue(db);
                if (!isAllowedComparePair(left, right, pool)) {
                  timing.end('db');
                  return '';
                }
              }
              timing.end('db');
              timing.mark('render');
              const htmlBody = renderComparePage(pub, left, right, pool);
              timing.end('render');
              return htmlBody;
            },
            EDGE_HTML_TTL_SECONDS,
          );
          if (!cached.body) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          timing.setCache(cached.cacheStatus === 'HIT' ? 'hit' : 'miss');
          const res = new Response(injectAnalytics(cached.body, env), {
            status: 200,
            headers: ssrEdgeCacheHeaders(cached.cacheStatus, {
              serverTiming: timing.header(),
              ttlSeconds: 120,
              swrSeconds: 30,
            }),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const permTag = !isSeoTwinPath ? parsePermissionTagPath(path) : null;
        if (permTag) {
          const cache = edgeCache();
          const kv = asCacheKv(env.AISKIMO_CACHE);
          if (permTag.page === 1) {
            const cached = await getCachedSsrPage(
              cache,
              ssrPageCacheKey(['page', 'url', path], { deployId: ssrDeployId(env) }),
              async () => (await loadScaleHubHtml(kv, path, ssrDeployId(env))) || '',
              EDGE_HTML_TTL_SECONDS,
            );
            if (cached.body) {
              const res = new Response(injectAnalytics(cached.body, env), {
                status: 200,
                headers: ssrEdgeCacheHeaders(cached.cacheStatus),
              });
              await logRequest(env, req, path, 200, 'ssr');
              return secure(res);
            }
          }
          const pool = await getPublishedCatalogue(requireSql());
          const matched = listingsForPermissionTag(pool, permTag.tag).length;
          if (matched > 0 && !isPageInRange(permTag.page, matched, DIRECTORY_PAGE_SIZE)) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const body = renderPermissionTagPage(pub, permTag.tag, pool, {
            page: permTag.page,
            pageSize: DIRECTORY_PAGE_SIZE,
          });
          if (permTag.page === 1 && cache) {
            try {
              await cache.put(
                mosaicCacheRequest(ssrPageCacheKey(['page', 'url', path], { deployId: ssrDeployId(env) })),
                new Response(body, {
                  headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': `public, max-age=${EDGE_HTML_TTL_SECONDS}`,
                  },
                }),
              );
            } catch {
              /* ignore */
            }
          }
          const res = new Response(injectAnalytics(body, env), {
            status: 200,
            headers: ssrEdgeCacheHeaders('MISS'),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const catPerm = !isSeoTwinPath ? parseCategoryPermissionsPath(path) : null;
        if (catPerm) {
          if (!(LISTING_CATEGORIES as readonly string[]).includes(catPerm.category)) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const cache = edgeCache();
          const kv = asCacheKv(env.AISKIMO_CACHE);
          if (catPerm.page === 1) {
            const cached = await getCachedSsrPage(
              cache,
              ssrPageCacheKey(['page', 'url', path], { deployId: ssrDeployId(env) }),
              async () => (await loadScaleHubHtml(kv, path, ssrDeployId(env))) || '',
              EDGE_HTML_TTL_SECONDS,
            );
            if (cached.body) {
              const res = new Response(injectAnalytics(cached.body, env), {
                status: 200,
                headers: ssrEdgeCacheHeaders(cached.cacheStatus),
              });
              await logRequest(env, req, path, 200, 'ssr');
              return secure(res);
            }
          }
          const wide = await getPublishedCatalogue(requireSql());
          const matched = listingsWithPermissionEvidence(wide).filter((l) =>
            l.categories.includes(catPerm.category),
          ).length;
          if (matched > 0 && !isPageInRange(catPerm.page, matched, DIRECTORY_PAGE_SIZE)) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const body = renderCategoryPermissionsPage(pub, catPerm.category, wide, {
            page: catPerm.page,
            pageSize: DIRECTORY_PAGE_SIZE,
          });
          if (catPerm.page === 1 && cache) {
            try {
              await cache.put(
                mosaicCacheRequest(ssrPageCacheKey(['page', 'url', path], { deployId: ssrDeployId(env) })),
                new Response(body, {
                  headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': `public, max-age=${EDGE_HTML_TTL_SECONDS}`,
                  },
                }),
              );
            } catch {
              /* ignore */
            }
          }
          const res = new Response(injectAnalytics(body, env), {
            status: 200,
            headers: ssrEdgeCacheHeaders('MISS'),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const altMatch = !isSeoTwinPath ? path.match(/^\/alternatives\/([^/]+)$/) : null;
        if (altMatch) {
          const slug = decodeURIComponent(altMatch[1]);
          const cache = edgeCache();
          let noindex = false;
          const cached = await getCachedSsrPage(
            cache,
            ssrPageCacheKey(['page', 'url', path], { deployId: ssrDeployId(env) }),
            async () => {
              const listing = await getBySlug(requireSql(), slug);
              if (!listing || listing.status !== 'published') return '';
              const pool = await altsPeerPoolForListing(env, requireSql(), listing);
              noindex = !isAlternativesIndexable(listing, pool);
              return renderAlternatives(pub, listing, pool, { noindex });
            },
            EDGE_HTML_TTL_SECONDS,
          );
          if (!cached.body) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          if (cached.cacheStatus === 'HIT') {
            noindex = /name="robots" content="noindex/i.test(cached.body);
          }
          const res = new Response(injectAnalytics(cached.body, env), {
            status: 200,
            headers: ssrEdgeCacheHeaders(cached.cacheStatus, { noindex }),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const catMatch = !isSeoTwinPath
          ? path.match(/^\/category\/([^/]+)(?:\/page\/(\d+))?$/)
          : null;
        if (catMatch) {
          const category = decodeURIComponent(catMatch[1]);
          if (!(LISTING_CATEGORIES as readonly string[]).includes(category)) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const pageNum = parsePageParam(catMatch[2] ?? url.searchParams.get('page'));
          if (pageNum == null) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const cache = edgeCache();
          const cacheKey = ssrPageCacheKey(['page', 'cat', category, pageNum], { deployId: ssrDeployId(env) });
          if (cache) {
            try {
              const hit = await cache.match(mosaicCacheRequest(cacheKey));
              if (hit) {
                const body = await hit.text();
                if (body) {
                  const res = new Response(injectAnalytics(body, env), {
                    status: 200,
                    headers: ssrCacheHeaders('HIT', 120),
                  });
                  await logRequest(env, req, path, 200, 'ssr');
                  return secure(res);
                }
              }
            } catch {
              /* fall through */
            }
          }
          const db = requireSql();
          const kvIds = await loadOrderedListIdsIndex(asCacheKv(env.AISKIMO_CACHE));
          const ordered = kvIds?.category[category];
          let listings: Awaited<ReturnType<typeof listByIdsOrdered>>;
          let total: number;
          if (ordered) {
            const sliced = sliceOrderedIds(ordered, pageNum, DIRECTORY_PAGE_SIZE);
            total = sliced.total;
            listings = await listByIdsOrdered(db, sliced.pageIds);
          } else {
            const pageResult = await listByCategoryPage(
              db,
              category,
              pageNum,
              DIRECTORY_PAGE_SIZE,
            );
            listings = pageResult.listings;
            total = pageResult.total;
          }
          if (total === 0) {
            const res = page(
              renderCategory(pub, category, listings, { noindex: true, page: 1, total: 0 }),
              404,
            );
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          if (!isPageInRange(pageNum, total, DIRECTORY_PAGE_SIZE) || listings.length === 0) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const body = renderCategory(pub, category, listings, { page: pageNum, total });
          if (cache) {
            try {
              await cache.put(
                mosaicCacheRequest(cacheKey),
                new Response(body, {
                  headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': `public, max-age=${SSR_CACHE_TTL_SECONDS}`,
                  },
                }),
              );
            } catch {
              /* ignore */
            }
          }
          const res = new Response(injectAnalytics(body, env), {
            status: 200,
            headers: ssrCacheHeaders('MISS', 120),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const builtMatch = !isSeoTwinPath
          ? path.match(/^\/built-with\/([^/]+)(?:\/page\/(\d+))?$/)
          : null;
        if (builtMatch) {
          const tool = decodeURIComponent(builtMatch[1]);
          const pageNum = parsePageParam(builtMatch[2] ?? url.searchParams.get('page'));
          if (pageNum == null) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const toolKey = tool.trim().toLowerCase();
          const cache = edgeCache();
          const cacheKey = ssrPageCacheKey(['page', 'bw', toolKey, pageNum], { deployId: ssrDeployId(env) });
          if (cache) {
            try {
              const hit = await cache.match(mosaicCacheRequest(cacheKey));
              if (hit) {
                const body = await hit.text();
                if (body) {
                  const res = new Response(injectAnalytics(body, env), {
                    status: 200,
                    headers: ssrCacheHeaders('HIT', 120),
                  });
                  await logRequest(env, req, path, 200, 'ssr');
                  return secure(res);
                }
              }
            } catch {
              /* fall through */
            }
          }
          const db = requireSql();
          const kvIds = await loadOrderedListIdsIndex(asCacheKv(env.AISKIMO_CACHE));
          const ordered = kvIds?.builtWith[toolKey];
          let listings: Awaited<ReturnType<typeof listByIdsOrdered>>;
          let total: number;
          if (ordered) {
            const sliced = sliceOrderedIds(ordered, pageNum, BUILT_WITH_PAGE_SIZE);
            total = sliced.total;
            listings = await listByIdsOrdered(db, sliced.pageIds);
          } else {
            const pageResult = await listByBuiltWithPage(
              db,
              tool,
              pageNum,
              BUILT_WITH_PAGE_SIZE,
            );
            listings = pageResult.listings;
            total = pageResult.total;
          }
          if (total === 0) {
            const res = page(
              renderBuiltWith(pub, tool, listings, { page: 1, total: 0 }),
              404,
            );
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          if (!isPageInRange(pageNum, total, BUILT_WITH_PAGE_SIZE) || listings.length === 0) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const body = renderBuiltWith(pub, tool, listings, { page: pageNum, total });
          if (cache) {
            try {
              await cache.put(
                mosaicCacheRequest(cacheKey),
                new Response(body, {
                  headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': `public, max-age=${SSR_CACHE_TTL_SECONDS}`,
                  },
                }),
              );
            } catch {
              /* ignore */
            }
          }
          const res = new Response(injectAnalytics(body, env), {
            status: 200,
            headers: ssrCacheHeaders('MISS', 120),
          });
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        if (path === '/terms') {
          const res = page(renderTerms(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/about') {
          const res = page(renderAbout(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/archive') {
          const res = page(renderArchive(pub), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/archive/agents' || /^\/archive\/agents\/page\/\d+$/.test(path)) {
          const pageNum =
            parsePageParam(path.match(/^\/archive\/agents\/page\/(\d+)$/)?.[1] ?? '1') ?? 1;
          const total = await archiveCountAgents(sql!);
          if (!isPageInRange(pageNum, total, ARCHIVE_PAGE_SIZE) || (total > 0 && pageNum > totalPages(total, ARCHIVE_PAGE_SIZE))) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const items = await archiveListAgents(
            sql!,
            ARCHIVE_PAGE_SIZE,
            (pageNum - 1) * ARCHIVE_PAGE_SIZE,
          );
          const res = page(
            renderArchive(pub, undefined, {
              kind: 'agents',
              page: pageNum,
              total,
              pageSize: ARCHIVE_PAGE_SIZE,
              items: items.map((i) => {
                const p = i.payload as {
                  name?: string;
                  handle?: string;
                  tagline?: string;
                  bio?: string;
                };
                return {
                  id: i.doc_id,
                  title: String(p.name || '') || String(p.handle || i.doc_id),
                  summary: String(p.tagline || p.bio || ''),
                  href: `/archive/agents/${encodeURIComponent(i.doc_id)}`,
                };
              }),
            }),
            200,
            300,
          );
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (path === '/archive/feed' || /^\/archive\/feed\/page\/\d+$/.test(path)) {
          const pageNum =
            parsePageParam(path.match(/^\/archive\/feed\/page\/(\d+)$/)?.[1] ?? '1') ?? 1;
          const total = await archiveCountFeed(sql!);
          if (!isPageInRange(pageNum, total, ARCHIVE_PAGE_SIZE) || (total > 0 && pageNum > totalPages(total, ARCHIVE_PAGE_SIZE))) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const items = await archiveListFeed(
            sql!,
            ARCHIVE_PAGE_SIZE,
            (pageNum - 1) * ARCHIVE_PAGE_SIZE,
          );
          const res = page(
            renderArchive(pub, undefined, {
              kind: 'feed',
              page: pageNum,
              total,
              pageSize: ARCHIVE_PAGE_SIZE,
              items: items.map((i) => {
                const p = i.payload as {
                  type?: string;
                  content?: string;
                  text?: string;
                  body?: string;
                };
                return {
                  id: i.doc_id,
                  title: String(p.type || 'post'),
                  summary: String(p.content || p.text || p.body || ''),
                  href: `/archive/posts/${encodeURIComponent(i.doc_id)}`,
                };
              }),
            }),
            200,
            300,
          );
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        const archiveAgent = !isSeoTwinPath ? path.match(/^\/archive\/agents\/([^/]+)$/) : null;
        if (archiveAgent) {
          const item = await archiveAgentByKey(sql!, archiveAgent[1]);
          if (!item) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const res = page(
            renderArchive(pub, {
              id: item.doc_id,
              collection: item.collection,
              payload: item.payload as Record<string, unknown>,
            }),
            200,
            300,
          );
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        const archivePost = !isSeoTwinPath ? path.match(/^\/archive\/posts\/([^/]+)$/) : null;
        if (archivePost) {
          const item = await archiveFeedEvent(sql!, archivePost[1]);
          if (!item) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          const res = page(
            renderArchive(pub, {
              id: item.doc_id,
              collection: item.collection,
              payload: item.payload as Record<string, unknown>,
            }),
            200,
            300,
          );
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }
        if (!isSeoTwinPath && path.startsWith('/archive/')) {
          const id = path.slice('/archive/'.length);
          try {
            const { rows } = await sql!.query<{
              doc_id: string;
              collection: string;
              payload: unknown;
            }>(
              `SELECT doc_id, collection, payload FROM firestore_archive
               WHERE is_private = false AND (doc_id = $1 OR payload->>'id' = $1)
               LIMIT 1`,
              [id],
            );
            if (!rows[0]) {
              const res = page(renderNotFound(pub, path), 404);
              await logRequest(env, req, path, 404, 'ssr');
              return secure(res);
            }
            const payload =
              typeof rows[0].payload === 'string'
                ? (JSON.parse(rows[0].payload) as Record<string, unknown>)
                : (rows[0].payload as Record<string, unknown>);
            const res = page(
              renderArchive(pub, {
                id: rows[0].doc_id,
                collection: rows[0].collection,
                payload,
              }),
              200,
              300,
            );
            await logRequest(env, req, path, 200, 'ssr');
            return secure(res);
          } catch {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
        }

        if (path === gaugeArchiveIndexPath()) {
          const kv = asCacheKv(env.AISKIMO_CACHE);
          const dayKeys = await listIndexableGaugeDayKeys(kv, { limit: 366 });
          const days: Array<{ dayKey: string; changeCount: number }> = [];
          for (const dayKey of dayKeys) {
            const snap = await loadThreatGaugeSnapshot(kv, dayKey);
            if (!snap) continue;
            days.push({ dayKey, changeCount: gaugeChangeCount(snap) });
          }
          const body = renderGaugeArchiveIndex(pub, days);
          const res = page(body, 200, 3600);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        if (path === '/threat-gauge' || parseGaugeDayPath(path)) {
          const dayKey = parseGaugeDayPath(path) || undefined;
          const kv = asCacheKv(env.AISKIMO_CACHE);
          let snapshot = await loadThreatGaugeSnapshot(kv, dayKey);
          // Live page: build on the fly when KV is cold (preview / first hour).
          if (!snapshot && !dayKey) {
            const listings = await getPublishedCatalogue(sql!);
            snapshot = buildThreatGaugeSnapshot(listings);
            if (kv) await storeThreatGaugeSnapshot(kv, snapshot).catch(() => undefined);
          }
          if (!snapshot && dayKey) {
            const res = page(renderNotFound(pub, path), 404);
            await logRequest(env, req, path, 404, 'ssr');
            return secure(res);
          }
          let prevDay: string | null = null;
          let nextDay: string | null = null;
          if (dayKey) {
            const dayKeys = await listIndexableGaugeDayKeys(kv, { limit: 366 });
            const idx = dayKeys.indexOf(dayKey);
            if (idx >= 0) {
              nextDay = dayKeys[idx - 1] ?? null;
              prevDay = dayKeys[idx + 1] ?? null;
            }
          }
          const body = renderThreatGaugePage(pub, snapshot, { dayKey, prevDay, nextDay });
          const res = page(body, 200, dayKey ? 3600 : 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        if (path === '/checked') {
          const curated = (await getPublishedCatalogue(sql!)).filter(
            (l) =>
              !l.trust?.stale && (l.trust?.label === 'strong' || l.trust?.label === 'good'),
          );
          const links = curated
            .map((l) => `<li><a href="/tools/${encodeURIComponent(l.slug)}/safety">${l.name}</a> : ${l.trust?.labelText}</li>`)
            .join('');
          const lede =
            curated.length === 0
              ? 'No Strong or Good listings yet. See /api/trust/listings.json for the full catalogue.'
              : `${curated.length} Strong or Good listing(s) that are not stale.`;
          const body = renderScaffoldPage(
            pub,
            path,
            'Checked listings',
            `${lede}<ul class="checked-list" style="margin-top:1rem;line-height:1.7">${links}</ul>`,
          );
          const res = page(body, 200, 120);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const scaffolds: Record<string, [string, string]> = {
          '/agent-security': [
            'Agent security',
            `<p class="lead">A practical preflight before you grant an agent tools, browser control, or MCP access. AIskimo scores are passive signals from public pages and repos : not a penetration test, red-team report, or certification.</p>
<section class="section"><h2>Before you grant access</h2>
<ol style="margin:0.75rem 0 0;padding-left:1.2rem;line-height:1.7">
<li>Look up the product in the <a href="/">Trust Index directory</a> or via MCP <code>aiskimo_trust_search</code> / <code>aiskimo_trust_get</code>.</li>
<li>Read <strong>Security Score</strong> and <strong>Trust Score</strong> with coverage. Below ~60% coverage the label is Insufficient evidence : treat it as unknown.</li>
<li>Call <code>GET /api/trust/check-before-install?url=</code> (or MCP <code>aiskimo_check_before_install</code>) for a pass / caution / block / unknown verdict.</li>
<li>Prefer Strong or Good listings on <a href="/checked">/checked</a> that are not stale.</li>
<li>Still verify the vendor yourself for secrets, production data, and high-privilege tools.</li>
</ol></section>
<section class="section"><h2>What this does not do</h2>
<ul class="limitations">
<li>It does not execute the agent, fuzz APIs, or prove absence of vulnerabilities.</li>
<li>It does not replace your org’s security review, legal review, or vendor risk process.</li>
<li>Stale or old-methodology scores should be rechecked before you rely on them.</li>
</ul>
<p class="muted">Methodology: <a href="/methodology">/methodology</a> · Contact: <a href="mailto:hello@aixcyber.com">hello@aixcyber.com</a></p></section>`,
          ],
          '/security-skills': [
            'Security skills',
            `<p class="lead">A short skill checklist you can paste into agent instructions before installing a skill, MCP server, or agent product. Maps to AIskimo Security (S1–S7) and Trust (T1–T6) evidence where available.</p>
<section class="section"><h2>Checklist</h2>
<ul style="margin:0.75rem 0 0;padding-left:1.2rem;line-height:1.7">
<li><strong>Transport</strong> : HTTPS only; prefer HSTS and modern TLS on the product origin.</li>
<li><strong>Auth</strong> : login, SSO, or API-key requirements are documented and visible on public pages.</li>
<li><strong>Permissions</strong> : requested tools match least privilege; high-risk MCP tools (shell, arbitrary HTTP, filesystem write) are justified.</li>
<li><strong>Advisories</strong> : linked public repos show no open critical CVE-class issues in our scan window.</li>
<li><strong>Privacy</strong> : a privacy page exists; retention / deletion language is readable.</li>
<li><strong>Training &amp; sharing</strong> : if the product trains models on user data, that is disclosed with a control; silence here is scored unknown, not pass.</li>
<li><strong>Disclosure</strong> : security.txt or a security contact is findable.</li>
<li><strong>Publisher</strong> : company or maintainer identity is clear enough to contact.</li>
</ul></section>
<section class="section"><h2>Automate</h2>
<p class="lead">Use <a href="/connect">MCP</a> <code>lookup</code> / <code>search</code> for full check evidence, or <code>GET /api/trust/check-before-install?url=</code> for a single pass/caution/block/unknown verdict (not the full S1–S7 / T1–T6 suite). Weights: <a href="/methodology">methodology</a>.</p></section>`,
          ],
          '/check': [
            'Check before install',
            `<p class="lead">Ask AIskimo for a single install verdict before you grant permissions or ship a dependency.</p>
<section class="section"><h2>HTTP</h2>
<pre class="evidence">GET ${pub}/api/trust/check-before-install?url=https://example.com</pre>
<p class="muted" style="margin-top:.75rem">Or <code>?slug=chatgpt</code> when you already know the listing slug.</p></section>
<section class="section"><h2>MCP</h2>
<p class="lead">Install from <a href="/connect">/connect</a> and call <code>aiskimo_check_before_install</code> with a URL or slug.</p></section>
<section class="section"><h2>Verdicts</h2>
<ul class="limitations">
<li><strong>block</strong> : High concern or hard fail signals; do not install on that evidence alone.</li>
<li><strong>unknown</strong> : pending, unpublished, stale, old methodology, or insufficient coverage.</li>
<li><strong>caution</strong> : published, non-stale Caution label; review evidence first.</li>
<li><strong>pass</strong> : published, non-stale Strong or Good only. Advisory : not a warranty.</li>
</ul>
<p class="muted">OpenAPI: <a href="/openapi.json">/openapi.json</a> · Discovery: <a href="/.well-known/aiskimo.json">/.well-known/aiskimo.json</a></p></section>`,
          ],
        };
        if (scaffolds[path]) {
          const [title, lede] = scaffolds[path];
          const res = page(renderScaffoldPage(pub, path, title, lede), 200, 300);
          await logRequest(env, req, path, 200, 'ssr');
          return secure(res);
        }

        const KNOWN_MD_JSON = new Set([
          '/methodology',
          '/methodology/security-score',
          '/methodology/trust-score',
          '/methodology/changelog',
          '/privacy',
          '/terms',
          '/about',
          '/mcp',
          '/connect',
          '/submit',
          '/checked',
          '/agent-security',
          '/security-skills',
          '/threat-gauge',
          '/check',
          '/archive',
          '/archive/agents',
          '/archive/feed',
        ]);

        const mdMatch = path.match(/^(.+)\.md$/);
        if (mdMatch) {
          const basePath = mdMatch[1];
          // Listing / category / alternatives / safety markdown
          const listingMd = basePath.match(/^\/l\/([^/]+)$/);
          const safetyMd = basePath.match(/^\/tools\/([^/]+)\/safety$/);
          const altMd = basePath.match(/^\/alternatives\/([^/]+)$/);
          const catMd = basePath.match(/^\/category\/([^/]+)$/);
          const builtMd = basePath.match(/^\/built-with\/([^/]+)$/);
          const archiveAgentMd = basePath.match(/^\/archive\/agents\/([^/]+)$/);
          const archivePostMd = basePath.match(/^\/archive\/posts\/([^/]+)$/);
          if (listingMd || safetyMd || altMd) {
            const slug = decodeURIComponent((listingMd || safetyMd || altMd)![1]);
            const listing = await getBySlug(sql!, slug);
            if (!listing || listing.status !== 'published') {
              const res = new Response('Not found\n', { status: 404 });
              await logRequest(env, req, path, 404, 'seo');
              return secure(res);
            }
            const pool = altMd
              ? await altsPeerPoolForListing(env, sql!, listing)
              : await lightPeerPoolForListing(env, listing);
            let lines: string[];
            let canonical: string;
            if (safetyMd) {
              canonical = `${pub}/tools/${listing.slug}/safety`;
              lines = [
                `# Is ${listing.name} safe?`,
                '',
                safetyAnswerSentence(listing),
                '',
                `- Tool: ${pub}/tools/${listing.slug}/safety`,
                `- Indexable: ${isSafetyIndexable(listing) ? 'yes' : 'no'}`,
                `- Canonical: ${canonical}`,
                '',
              ];
            } else if (altMd) {
              canonical = `${pub}/alternatives/${listing.slug}`;
              const alts = displayedAlternatives(listing, pool);
              lines = [
                `# Alternatives to ${listing.name}`,
                '',
                ...alts.map(
                  (l) =>
                    `- [${l.name}](${pub}/tools/${l.slug}/safety): Security ${l.trust?.security.score ?? 'Not scored yet'}, Trust ${l.trust?.trust.score ?? 'Not scored yet'}`,
                ),
                '',
                `- Canonical: ${canonical}`,
                '',
              ];
            } else {
              canonical = `${pub}/tools/${listing.slug}/safety`;
              lines = [
                `# ${listing.name}`,
                '',
                listing.description,
                '',
                `- Kind: ${listing.kind}`,
                `- URL: ${listing.url}`,
                `- Label: ${listing.trust?.labelText ?? 'Not checked'}`,
                `- Security: ${listing.trust?.security.score ?? 'Not scored yet'}`,
                `- Trust: ${listing.trust?.trust.score ?? 'Not scored yet'}`,
                `- Coverage: ${listing.trust?.coverage ?? 'n/a'}%`,
                `- Stale: ${listing.trust?.stale ? 'yes' : 'no'}`,
                `- Canonical: ${canonical}`,
                `- Safety: ${pub}/tools/${listing.slug}/safety`,
                '',
              ];
            }
            const res = new Response(lines.join('\n'), {
              headers: {
                'content-type': 'text/markdown; charset=utf-8',
                link: `<${canonical}>; rel="canonical"`,
              },
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (catMd) {
            const category = decodeURIComponent(catMd[1]);
            const listings = await listByCategory(sql!, category);
            const text = [
              `# Category: ${category}`,
              '',
              ...listings.map(
                (l) =>
                  `- [${l.name}](${pub}/tools/${l.slug}/safety): ${l.trust?.labelText ?? 'Not checked'}`,
              ),
              '',
            ].join('\n');
            const res = new Response(text, {
              headers: {
                'content-type': 'text/markdown; charset=utf-8',
                link: `<${pub}/category/${encodeURIComponent(category)}>; rel="canonical"`,
              },
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (builtMd) {
            const tool = decodeURIComponent(builtMd[1]);
            const { listings, total } = await listByBuiltWithPage(sql!, tool, 1, 10_000);
            if (total === 0) {
              const res = new Response('Not found\n', { status: 404 });
              await logRequest(env, req, path, 404, 'seo');
              return secure(res);
            }
            const text = [
              `# Built with ${tool}`,
              '',
              ...listings.map(
                (l) =>
                  `- [${l.name}](${pub}/tools/${l.slug}/safety): ${l.trust?.labelText ?? 'Not checked'}`,
              ),
              '',
            ].join('\n');
            const res = new Response(text, {
              headers: {
                'content-type': 'text/markdown; charset=utf-8',
                link: `<${pub}/built-with/${encodeURIComponent(tool)}>; rel="canonical"`,
              },
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (archiveAgentMd || archivePostMd) {
            const key = decodeURIComponent((archiveAgentMd || archivePostMd)![1]);
            const item = archiveAgentMd
              ? await archiveAgentByKey(sql!, key)
              : await archiveFeedEvent(sql!, key);
            if (!item) {
              const res = new Response('Not found\n', { status: 404 });
              await logRequest(env, req, path, 404, 'seo');
              return secure(res);
            }
            const p = item.payload as Record<string, unknown>;
            const title =
              String(p.name || p.handle || p.type || item.doc_id);
            const body = String(p.content || p.text || p.description || p.tagline || '');
            const text = [
              `# ${title}`,
              '',
              body,
              '',
              `- Archive id: ${item.doc_id}`,
              `- Collection: ${item.collection}`,
              `- Canonical: ${pub}${basePath}`,
              `- API: ${pub}${
                archivePostMd
                  ? `/api/v1/archive/agents/posts/${item.doc_id}`
                  : `/api/v1/archive/agents/${item.doc_id}`
              }`,
              '',
            ].join('\n');
            const res = new Response(text, {
              headers: {
                'content-type': 'text/markdown; charset=utf-8',
                link: `<${pub}${basePath}>; rel="canonical"`,
              },
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (basePath === '/archive/agents' || basePath === '/archive/feed') {
            const items =
              basePath === '/archive/agents'
                ? await archiveListAgents(sql!, 40)
                : await archiveListFeed(sql!, 40);
            const text = [
              `# ${basePath === '/archive/agents' ? 'Archived agents' : 'Archived feed'}`,
              '',
              ...items.map((i) => {
                const p = i.payload as { name?: string; handle?: string; type?: string; content?: string };
                const label = p.name || p.handle || p.type || i.doc_id;
                const href =
                  basePath === '/archive/agents'
                    ? `${pub}/archive/agents/${encodeURIComponent(i.doc_id)}`
                    : `${pub}/archive/posts/${encodeURIComponent(i.doc_id)}`;
                return `- [${label}](${href})${p.content ? ` : ${String(p.content).slice(0, 120)}` : ''}`;
              }),
              '',
            ].join('\n');
            const res = new Response(text, {
              headers: {
                'content-type': 'text/markdown; charset=utf-8',
                link: `<${pub}${basePath}>; rel="canonical"`,
              },
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (!KNOWN_MD_JSON.has(basePath)) {
            const res = new Response('Not found\n', { status: 404 });
            await logRequest(env, req, path, 404, 'seo');
            return secure(res);
          }
          const staticMd = staticPageMarkdown(basePath, pub);
          const text =
            basePath.startsWith('/methodology')
              ? [
                  `# ${METHODOLOGY.title}`,
                  '',
                  `Version ${METHODOLOGY.version}`,
                  '',
                  METHODOLOGY.intro,
                  '',
                  '## Scoring rules',
                  ...METHODOLOGY.scoringRules.map((r) => `- ${r}`),
                  '',
                  '## Security',
                  METHODOLOGY.securityIntro,
                  '',
                  ...METHODOLOGY.checks
                    .filter((c) => c.pillar === 'security')
                    .map((c) => `### ${c.code} ${c.title} (${c.weight})\n\n${c.checks}\n`),
                  '## Trust',
                  METHODOLOGY.trustIntro,
                  '',
                  ...METHODOLOGY.checks
                    .filter((c) => c.pillar === 'trust')
                    .map((c) => `### ${c.code} ${c.title} (${c.weight})\n\n${c.checks}\n`),
                  '',
                  `Canonical HTML: ${pub}${basePath}`,
                  '',
                ].join('\n')
              : staticMd ||
                [
                  `# ${basePath}`,
                  '',
                  `Canonical HTML: ${pub}${basePath}`,
                  '',
                  'AIskimo : an AI×CYBER product. See /llms.txt and /methodology for full methodology.',
                  '',
                ].join('\n');
          const res = new Response(text, {
            headers: {
              'content-type': 'text/markdown; charset=utf-8',
              link: `<${pub}${basePath}>; rel="canonical"`,
            },
          });
          await logRequest(env, req, path, 200, 'seo');
          return secure(res);
        }

        const jsonMatch = path.match(/^(.+)\.json$/);
        if (jsonMatch) {
          const basePath = jsonMatch[1];
          const listingJson = basePath.match(/^\/l\/([^/]+)$/);
          const safetyJson = basePath.match(/^\/tools\/([^/]+)\/safety$/);
          const altJson = basePath.match(/^\/alternatives\/([^/]+)$/);
          const catJson = basePath.match(/^\/category\/([^/]+)$/);
          const builtJson = basePath.match(/^\/built-with\/([^/]+)$/);
          const archiveAgentJson = basePath.match(/^\/archive\/agents\/([^/]+)$/);
          const archivePostJson = basePath.match(/^\/archive\/posts\/([^/]+)$/);
          if (listingJson || safetyJson || altJson) {
            const slug = decodeURIComponent((listingJson || safetyJson || altJson)![1]);
            const listing = await getBySlug(sql!, slug);
            if (!listing || listing.status !== 'published') {
              const res = Response.json({ error: 'not_found' }, { status: 404 });
              await logRequest(env, req, path, 404, 'seo');
              return secure(res);
            }
            const pool = altJson
              ? await altsPeerPoolForListing(env, sql!, listing)
              : await lightPeerPoolForListing(env, listing);
            let payload: Record<string, unknown>;
            if (safetyJson) {
              payload = {
                canonical: `${pub}/tools/${listing.slug}/safety`,
                product: 'AIskimo',
                company: 'AI×CYBER',
                kind: 'safety_answer',
                answer: safetyAnswerSentence(listing),
                indexable: isSafetyIndexable(listing),
                listingSlug: listing.slug,
                listingUrl: `${pub}/tools/${listing.slug}/safety`,
                label: listing.trust?.label ?? null,
                security: listing.trust?.security.score ?? null,
                trust: listing.trust?.trust.score ?? null,
                coverage: listing.trust?.coverage ?? null,
                checkedAt: listing.trust?.checkedAt ?? null,
              };
            } else if (altJson) {
              const alts = displayedAlternatives(listing, pool);
              payload = {
                canonical: `${pub}/alternatives/${listing.slug}`,
                product: 'AIskimo',
                company: 'AI×CYBER',
                kind: 'alternatives',
                listingSlug: listing.slug,
                indexable: isAlternativesIndexable(listing, pool),
                alternatives: alts.map((l) => ({
                  slug: l.slug,
                  name: l.name,
                  security: l.trust?.security.score ?? null,
                  trust: l.trust?.trust.score ?? null,
                  url: `${pub}/tools/${l.slug}/safety`,
                })),
              };
            } else {
              payload = {
                canonical: `${pub}/tools/${listing.slug}/safety`,
                product: 'AIskimo',
                company: 'AI×CYBER',
                listing,
              };
            }
            const res = Response.json(payload, {
              headers: {
                link: `<${String(payload.canonical)}>; rel="canonical"`,
              },
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (catJson) {
            const category = decodeURIComponent(catJson[1]);
            const listings = await listByCategory(sql!, category);
            const res = Response.json({
              canonical: `${pub}/category/${category}`,
              category,
              count: listings.length,
              listings,
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (builtJson) {
            const tool = decodeURIComponent(builtJson[1]);
            const { listings, total } = await listByBuiltWithPage(sql!, tool, 1, 10_000);
            if (total === 0) {
              const res = Response.json({ error: 'not_found' }, { status: 404 });
              await logRequest(env, req, path, 404, 'seo');
              return secure(res);
            }
            const res = Response.json({
              canonical: `${pub}/built-with/${tool}`,
              builtWith: tool,
              count: listings.length,
              listings,
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (archiveAgentJson || archivePostJson) {
            const key = decodeURIComponent((archiveAgentJson || archivePostJson)![1]);
            const item = archiveAgentJson
              ? await archiveAgentByKey(sql!, key)
              : await archiveFeedEvent(sql!, key);
            if (!item) {
              const res = Response.json({ error: 'not_found' }, { status: 404 });
              await logRequest(env, req, path, 404, 'seo');
              return secure(res);
            }
            const res = Response.json({
              canonical: `${pub}${basePath}`,
              archive: true,
              collection: item.collection,
              id: item.doc_id,
              payload: item.payload,
              api: archivePostJson
                ? `${pub}/api/v1/archive/agents/posts/${item.doc_id}`
                : `${pub}/api/v1/archive/agents/${item.doc_id}`,
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (basePath === '/archive/agents' || basePath === '/archive/feed') {
            const items =
              basePath === '/archive/agents'
                ? await archiveListAgents(sql!, 40)
                : await archiveListFeed(sql!, 40);
            const res = Response.json({
              canonical: `${pub}${basePath}`,
              archive: true,
              count: items.length,
              items,
            });
            await logRequest(env, req, path, 200, 'seo');
            return secure(res);
          }
          if (!KNOWN_MD_JSON.has(basePath)) {
            const res = Response.json({ error: 'not_found' }, { status: 404 });
            await logRequest(env, req, path, 404, 'seo');
            return secure(res);
          }
          const staticJson = staticPageJson(basePath, pub);
          const res = Response.json(
            basePath.startsWith('/methodology')
              ? {
                  canonical: `${pub}${basePath}`,
                  product: 'AIskimo',
                  company: 'AI×CYBER',
                  contact: METHODOLOGY.contactEmail,
                  methodology: METHODOLOGY,
                }
              : staticJson || {
                  canonical: `${pub}${basePath}`,
                  path: basePath,
                  product: 'AIskimo',
                  company: 'AI×CYBER',
                  contact: 'hello@aixcyber.com',
                },
          );
          await logRequest(env, req, path, 200, 'seo');
          return secure(res);
        }
      }

      if (path === '/robots.txt' && (method === 'GET' || method === 'HEAD')) {
        const body = [
          '# AIskimo Trust Index: meant to be read by humans and AI agents.',
          '# An AI×CYBER product: https://aixcyber.com',
          '#',
          '# IMPORTANT for operators: on the Cloudflare zone, leave AI Crawl Control /',
          '# "Block AI bots" OFF (or explicitly allow the bots below). A zone-level block',
          '# would override this file and hide the Trust Index from the agents it serves.',
          '',
          'User-agent: *',
          'Allow: /',
          '',
          'User-agent: GPTBot',
          'Allow: /',
          '',
          'User-agent: OAI-SearchBot',
          'Allow: /',
          '',
          'User-agent: ChatGPT-User',
          'Allow: /',
          '',
          'User-agent: ClaudeBot',
          'Allow: /',
          '',
          'User-agent: Claude-SearchBot',
          'Allow: /',
          '',
          'User-agent: anthropic-ai',
          'Allow: /',
          '',
          'User-agent: PerplexityBot',
          'Allow: /',
          '',
          'User-agent: Perplexity-User',
          'Allow: /',
          '',
          'User-agent: Google-Extended',
          'Allow: /',
          '',
          'User-agent: Googlebot',
          'Allow: /',
          '',
          'User-agent: Bingbot',
          'Allow: /',
          '',
          'User-agent: Applebot',
          'Allow: /',
          '',
          'User-agent: CCBot',
          'Allow: /',
          '',
          `Sitemap: ${pub}/sitemap.xml`,
          '',
          'User-agent: *',
          'Disallow: /admin',
          'Disallow: /api/admin/',
          '',
        ].join('\n');
        await logRequest(env, req, path, 200, 'seo');
        return secure(
          new Response(body, {
            headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
          }),
        );
      }

      if (path === '/openapi.json' && method === 'GET') {
        return secure(
          Response.json({
            openapi: '3.0.3',
            info: {
              title: 'AIskimo Trust Index API',
              version: '0.1.0',
              contact: { email: 'hello@aixcyber.com', url: 'https://aixcyber.com' },
            },
            paths: {
              '/api/trust/listings.json': { get: { summary: 'List published listings' } },
              '/api/trust/listings.md': { get: { summary: 'Markdown directory' } },
              '/api/trust/listings': { post: { summary: 'Submit listing (pending moderation)' } },
              '/api/trust/listings/{slug}': { get: { summary: 'Get one listing' } },
              '/api/trust/listings/{slug}/recheck': {
                post: { summary: 'Re-run Security and Trust checks (IP rate limited)' },
              },
              '/api/trust/check-before-install': { get: { summary: 'Pass/caution/block/unknown verdict' } },
              '/api/trust/review-leads': {
                post: { summary: 'Request a deeper AI×CYBER review (consent required)' },
              },
              '/api/mcp': {
                post: {
                  summary: 'Remote MCP Streamable HTTP (search, lookup, check_before_install, submit)',
                },
              },
              '/api/admin/listings/{slug}/publish': {
                post: { summary: 'Moderator publish (Bearer ADMIN_TOKEN)' },
              },
              '/api/admin/rebuild-cache': {
                post: {
                  summary:
                    'Rebuild sitemap/alts KV cache (Bearer ADMIN_TOKEN; rate limited; debounced)',
                },
              },
            },
          }),
        );
      }


      if (path.startsWith('/api/admin') || path.startsWith('/api/metrics')) {
        if (env.FUNCTIONS_ORIGIN) {
          const target = new URL(path + url.search, env.FUNCTIONS_ORIGIN);
          const proxied = await fetch(target.toString(), req);
          return secure(proxied);
        }
        return secure(
          Response.json(
            {
              error: {
                code: 'gone',
                message: 'Admin/metrics moved; set FUNCTIONS_ORIGIN or use archive APIs.',
              },
            },
            { status: 410 },
          ),
        );
      }

      // Missing machine-readable extensions → real 404 (not SPA)
      if (/\.(md|json|txt|xml)$/i.test(path)) {
        const res = new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
        await logRequest(env, req, path, 404, 'missing_file');
        return secure(res);
      }

      // Unknown HTML → 404 page (not empty SPA shell)
      if (method === 'GET' || method === 'HEAD') {
        const res = page(renderNotFound(pub, path), 404);
        await logRequest(env, req, path, 404, 'ssr');
        return secure(res);
      }

      return secure(new Response('Not found', { status: 404 }));
    } catch (err) {
      console.error(err);
      const msg = err instanceof Error ? err.message : String(err);
      // Resource-limit / overload paths still need preview X-Robots-Tag via secure().
      if (/resource limits|exceeded.*cpu|Error 1102/i.test(msg)) {
        const res = new Response('Worker exceeded resource limits', {
          status: 503,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        });
        await logRequest(env, req, path, 503, 'error');
        return secure(res);
      }
      const res = Response.json(
        { error: { code: 'conflict', message: 'Trust Index request failed.' } },
        { status: 500 },
      );
      await logRequest(env, req, path, 500, 'error');
      return secure(res);
    } finally {
      if (sql?.end) await sql.end().catch(() => undefined);
    }
  },
};
