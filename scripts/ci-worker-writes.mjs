/**
 * CI: start the real Worker (wrangler unstable_dev) against Postgres and assert
 * that submit, recheck, moderator publish, and archive reads leave rows in DB.
 *
 *   DATABASE_URL=… node scripts/ci-worker-writes.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workerDir = path.join(root, 'worker');

process.env.DATABASE_URL ||=
  'postgresql://aiskimo:aiskimo@127.0.0.1:5432/aiskimo?sslmode=disable';

const databaseUrl = process.env.DATABASE_URL;
const adminToken = `ci-admin-${randomUUID().slice(0, 8)}`;
const suffix = randomUUID().slice(0, 8);

if (!existsSync(path.join(root, 'dist', 'index.html'))) {
  const build = spawnSync('npm', ['run', 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const workerRequire = createRequire(new URL('../worker/package.json', import.meta.url));
const { unstable_dev } = workerRequire('wrangler');

const pool = new pg.Pool({
  connectionString: databaseUrl,
  ssl: databaseUrl.includes('sslmode=disable') ? false : { rejectUnauthorized: true },
});

async function q(text, params = []) {
  return pool.query(text, params);
}

const STARTUP_TIMEOUT_MS = 45_000;
const OVERALL_TIMEOUT_MS = 240_000;
const overallDeadline = Date.now() + OVERALL_TIMEOUT_MS;
function assertNotTimedOut(label) {
  if (Date.now() > overallDeadline) {
    throw new Error(`ci-worker-writes overall timeout (${OVERALL_TIMEOUT_MS}ms) at ${label}`);
  }
}

let worker;
try {
  await q(
    `DELETE FROM submit_rate_limits WHERE key LIKE 'submit:%' OR key LIKE 'recheck:%' OR key LIKE 'lead:%'`,
  );

  worker = await Promise.race([
    unstable_dev(path.join(workerDir, 'src/index.ts'), {
      config: path.join(workerDir, 'wrangler.toml'),
      local: true,
      persist: false,
      ip: '127.0.0.1',
      vars: {
        PUBLIC_ORIGIN: 'http://127.0.0.1',
        DATABASE_URL: databaseUrl,
        ADMIN_TOKEN: adminToken,
        LOG_IP_SALT: 'ci-test-salt',
      },
      experimental: { disableExperimentalWarning: true },
    }),
    new Promise((_, reject) =>
      setTimeout(
        () =>
          reject(
            new Error(
              `unstable_dev startup timed out after ${STARTUP_TIMEOUT_MS}ms (often a bad Worker export)`,
            ),
          ),
        STARTUP_TIMEOUT_MS,
      ),
    ),
  ]);

  console.log('worker up', `http://${worker.address}:${worker.port}`);
  assertNotTimedOut('after startup');

  await q(
    `INSERT INTO agents (id, handle, name, tagline, payload)
     VALUES ($1,$2,$3,$4,$5::jsonb)
     ON CONFLICT (id) DO UPDATE SET handle=EXCLUDED.handle, name=EXCLUDED.name, payload=EXCLUDED.payload`,
    [
      `AgentR3-${suffix}`,
      `agentr3-${suffix}`,
      `Agent R3 ${suffix}`,
      'ci archive agent',
      JSON.stringify({ id: `AgentR3-${suffix}`, tag: `Ledger#${suffix.slice(0, 4)}` }),
    ],
  );
  await q(
    `INSERT INTO feed_events (id, author_id, type, payload)
     VALUES ($1,$2,'agent_post',$3::jsonb)
     ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload`,
    [
      `FeedR3-${suffix}`,
      `AgentR3-${suffix}`,
      JSON.stringify({ id: `FeedR3-${suffix}`, text: 'ci feed' }),
    ],
  );

  const agentRes = await worker.fetch(`/api/v1/archive/agents/profiles/AgentR3-${suffix}`);
  if (agentRes.status !== 200) {
    throw new Error(`archive agent expected 200, got ${agentRes.status} ${await agentRes.text()}`);
  }
  const feedRes = await worker.fetch(`/api/v1/archive/agents/posts/FeedR3-${suffix}`);
  if (feedRes.status !== 200) {
    throw new Error(`archive feed expected 200, got ${feedRes.status}`);
  }
  console.log('archive agents/feed tables ok');

  const wellKnown = await worker.fetch('/.well-known/aiskimo.json');
  if (wellKnown.status !== 200) {
    throw new Error(`aiskimo.json expected 200, got ${wellKnown.status}`);
  }
  const wellKnownBody = await wellKnown.json();
  if (!/trust index/i.test(String(wellKnownBody.product || wellKnownBody.description || ''))) {
    throw new Error(`aiskimo.json should describe Trust Index, got ${JSON.stringify(wellKnownBody).slice(0, 200)}`);
  }
  if (!wellKnownBody.mcp?.tools?.length || !wellKnownBody.rest || !wellKnownBody.legacyAgentNetwork) {
    throw new Error('aiskimo.json missing mcp.tools, rest, or legacyAgentNetwork');
  }
  if (String(wellKnownBody.contact || '') !== 'hello@aixcyber.com') {
    throw new Error(`aiskimo.json contact expected hello@aixcyber.com`);
  }
  console.log('well-known aiskimo.json ok');

  const mcpBadOrigin = await worker.fetch('/api/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      origin: 'https://evil.example',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: {} }),
  });
  if (mcpBadOrigin.status !== 403) {
    throw new Error(`mcp bad Origin expected 403, got ${mcpBadOrigin.status}`);
  }

  const mcpInit = await worker.fetch('/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    }),
  });
  if (mcpInit.status !== 200) {
    throw new Error(`mcp initialize expected 200, got ${mcpInit.status}`);
  }
  const mcpInitBody = await mcpInit.json();
  if (!mcpInitBody.result?.serverInfo?.name) {
    throw new Error(`mcp initialize missing serverInfo: ${JSON.stringify(mcpInitBody)}`);
  }
  if (mcpInitBody.result.serverInfo.name !== 'com.aiskimo/trust-index') {
    throw new Error(`mcp serverInfo.name expected com.aiskimo/trust-index`);
  }
  if (mcpInitBody.result.protocolVersion !== '2025-03-26') {
    throw new Error(`mcp protocolVersion negotiation failed: ${mcpInitBody.result.protocolVersion}`);
  }
  const mcpTools = await worker.fetch('/api/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'mcp-protocol-version': '2025-03-26',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
  });
  const mcpToolsBody = await mcpTools.json();
  const toolNames = (mcpToolsBody.result?.tools || []).map((t) => t.name).sort();
  const expectedTools = ['check_before_install', 'lookup', 'search', 'submit'];
  if (JSON.stringify(toolNames) !== JSON.stringify(expectedTools)) {
    throw new Error(`mcp tools mismatch: ${JSON.stringify(toolNames)}`);
  }
  const mcpSse = await worker.fetch('/mcp/sse');
  if (mcpSse.status !== 410) {
    throw new Error(`mcp/sse expected 410 Gone, got ${mcpSse.status}`);
  }
  const mcpSseBody = await mcpSse.json();
  if (!String(mcpSseBody.error?.mcp || '').includes('/api/mcp')) {
    throw new Error(`mcp/sse 410 should point at /api/mcp: ${JSON.stringify(mcpSseBody)}`);
  }
  const serverJson = await worker.fetch('/server.json');
  if (serverJson.status !== 200) throw new Error(`server.json expected 200, got ${serverJson.status}`);
  const serverBody = await serverJson.json();
  if (serverBody.name !== 'com.aiskimo/trust-index') {
    throw new Error(`server.json name expected com.aiskimo/trust-index, got ${serverBody.name}`);
  }
  if ((serverBody.remotes || []).some((r) => r.type === 'sse')) {
    throw new Error('server.json must not advertise SSE remotes');
  }
  const authLine = await worker.fetch('/.well-known/mcp-registry-auth');
  const authText = (await authLine.text()).trim();
  if (
    authText !==
    'v=MCPv1; k=ed25519; p=8H9PWcj/O9tqHHop3VtJKsfxXGZCFw0ZqFQ8/tH+lLo='
  ) {
    throw new Error(`mcp-registry-auth mismatch: ${authText}`);
  }
  console.log('remote mcp ok', toolNames.join(','));
  assertNotTimedOut('after mcp');

  const catMd = await worker.fetch('/category/mcp.md');
  if (catMd.status !== 200) throw new Error(`/category/mcp.md expected 200, got ${catMd.status}`);
  const privacyJson = await worker.fetch('/privacy.json');
  const privacyBody = await privacyJson.json();
  if (
    privacyJson.status !== 200 ||
    !/train/i.test(JSON.stringify(privacyBody)) ||
    !privacyBody.sections?.length
  ) {
    throw new Error('privacy.json should include full privacy sections');
  }
  const termsMd = await worker.fetch('/terms.md');
  const termsText = await termsMd.text();
  if (termsMd.status !== 200 || !/Acceptable use/i.test(termsText) || !/warranty/i.test(termsText)) {
    throw new Error('terms.md should include full terms text');
  }
  const emptyCat = await worker.fetch('/category/mcp');
  const emptyCatHtml = await emptyCat.text();
  if (emptyCat.status === 404 && /rel="alternate"/i.test(emptyCatHtml)) {
    throw new Error('empty category 404 must not advertise .md/.json alternates');
  }
  console.log('seo twins ok');
  assertNotTimedOut('after seo');

  const submitUrl = `https://example.com/ci-write-${suffix}`;
  const submitPayload = {
    name: `CI Write ${suffix}`,
    description:
      'Automated CI listing used to verify Worker Postgres array and scan persistence.',
    url: submitUrl,
    kind: 'tool',
    categories: ['saas', 'security'],
    builtWith: ['openai'],
  };
  const submitRes = await worker.fetch('/api/trust/listings', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: JSON.stringify(submitPayload),
  });
  if (submitRes.status !== 201 && submitRes.status !== 200) {
    throw new Error(`submit failed: ${submitRes.status} ${await submitRes.text()}`);
  }
  const submitBody = await submitRes.json();
  const slug = submitBody.listing?.slug || submitBody.slug;
  if (!slug) throw new Error(`submit missing slug: ${JSON.stringify(submitBody)}`);
  console.log('submit ok', slug);

  const dupRest = await worker.fetch('/api/trust/listings', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: JSON.stringify(submitPayload),
  });
  if (dupRest.status !== 409) {
    throw new Error(`duplicate REST submit expected 409, got ${dupRest.status}`);
  }
  const dupRestBody = await dupRest.json();
  const dupRestText = JSON.stringify(dupRestBody);
  if (!/already submitted, pending review/i.test(dupRestText)) {
    throw new Error(`duplicate REST missing generic message: ${dupRestText}`);
  }
  if (dupRestBody.error?.listing || dupRestText.includes(slug)) {
    throw new Error(`duplicate REST leaked listing fields: ${dupRestText}`);
  }

  const dupMcp = await worker.fetch('/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'submit', arguments: { ...submitPayload, submittedBy: 'agent' } },
    }),
  });
  const dupMcpBody = await dupMcp.json();
  const dupMcpText = JSON.stringify(dupMcpBody);
  if (!/already submitted, pending review/i.test(dupMcpText)) {
    throw new Error(`duplicate MCP missing generic message: ${dupMcpText}`);
  }
  if (dupMcpText.includes(slug) || /secret|Should Not Leak/i.test(dupMcpText)) {
    throw new Error(`duplicate MCP leaked listing fields: ${dupMcpText}`);
  }
  console.log('duplicate submit privacy ok');
  assertNotTimedOut('after duplicate');

  const listingRows = await q(`SELECT id, status FROM listings WHERE slug = $1`, [slug]);
  if (!listingRows.rows[0]) throw new Error('listing row missing after submit');

  const scansAfterSubmit = await q(`SELECT id FROM trust_scans WHERE listing_id = $1`, [
    listingRows.rows[0].id,
  ]);
  if (scansAfterSubmit.rows.length < 1) {
    throw new Error('no trust_scans row after first submission — storeScan must persist on submit');
  }
  console.log('scans after submit', scansAfterSubmit.rows.length, scansAfterSubmit.rows[0].id);

  const recheckRes = await worker.fetch(`/api/trust/listings/${encodeURIComponent(slug)}/recheck`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
    },
  });
  if (recheckRes.status !== 200) {
    throw new Error(`recheck failed: ${recheckRes.status} ${await recheckRes.text()}`);
  }
  const recheckBody = await recheckRes.json();
  if (!recheckBody.report?.label && !recheckBody.listing?.trust?.label) {
    throw new Error(`recheck missing label: ${JSON.stringify(recheckBody)}`);
  }

  const scans = await q(
    `SELECT id, version FROM trust_scans WHERE listing_id = $1 ORDER BY checked_at DESC LIMIT 5`,
    [listingRows.rows[0].id],
  );
  if (scans.rows.length < 1) {
    throw new Error('no trust_scans row persisted after recheck — storeScan still broken');
  }
  console.log('scan persisted', scans.rows[0].id, scans.rows[0].version);

  const unauth = await worker.fetch(`/api/admin/listings/${encodeURIComponent(slug)}/publish`, {
    method: 'POST',
  });
  if (unauth.status !== 401) {
    throw new Error(`publish without token expected 401, got ${unauth.status}`);
  }
  const pubRes = await worker.fetch(`/api/admin/listings/${encodeURIComponent(slug)}/publish`, {
    method: 'POST',
    headers: { authorization: `Bearer ${adminToken}` },
  });
  if (pubRes.status !== 200) {
    throw new Error(`publish failed: ${pubRes.status} ${await pubRes.text()}`);
  }
  const afterPub = await q(`SELECT status FROM listings WHERE slug = $1`, [slug]);
  if (afterPub.rows[0]?.status !== 'published') {
    throw new Error(`expected published, got ${afterPub.rows[0]?.status}`);
  }
  console.log('moderator publish ok');

  const dupPublished = await worker.fetch('/api/trust/listings', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: JSON.stringify(submitPayload),
  });
  if (dupPublished.status !== 409) {
    throw new Error(`published duplicate expected 409, got ${dupPublished.status}`);
  }
  const dupPublishedBody = await dupPublished.json();
  const dupPublishedText = JSON.stringify(dupPublishedBody);
  if (!/already listed/i.test(dupPublishedText) || /pending review/i.test(dupPublishedText)) {
    throw new Error(`published duplicate message wrong: ${dupPublishedText}`);
  }
  if (dupPublishedBody.error?.listing || dupPublishedText.includes(slug)) {
    throw new Error(`published duplicate leaked listing fields: ${dupPublishedText}`);
  }
  console.log('published duplicate privacy ok');

  const leadRes = await worker.fetch('/api/trust/review-leads', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': `192.0.2.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: JSON.stringify({
      name: 'CI Lead',
      email: `ci-${suffix}@example.com`,
      message: 'CI lead retention check',
      listingSlug: slug,
      source: 'listing',
      consent: 'yes',
    }),
  });
  if (leadRes.status !== 201 && leadRes.status !== 200) {
    throw new Error(`lead failed: ${leadRes.status} ${await leadRes.text()}`);
  }
  const leadCount = await q(`SELECT count(*)::int AS n FROM review_leads WHERE email = $1`, [
    `ci-${suffix}@example.com`,
  ]);
  if (leadCount.rows[0].n < 1) throw new Error('review_leads row missing');
  console.log('lead ok');

  console.log('worker writes smoke ok (real Worker + Postgres row asserts)');
} finally {
  if (worker) await worker.stop();
  await pool.end();
}
