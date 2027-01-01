import { describe, expect, it } from 'vitest';
import { checkBeforeInstallVerdict, handleMcpPost, MCP_SERVER_INFO } from './streamableHttp';
import type { Sql } from '@/db/sql';
import { MCP_REGISTRY_NAME } from '@/domain/mcp/registryMeta';

function mockSql(handlers: Record<string, unknown[]> = {}): Sql {
  return {
    async query<T = Record<string, unknown>>(text: string) {
      for (const [needle, rows] of Object.entries(handlers)) {
        if (text.includes(needle)) return { rows: rows as T[], rowCount: rows.length };
      }
      return { rows: [] as T[], rowCount: 0 };
    },
  };
}

function publishedE2bRow() {
  return {
    id: 'lst_e2b',
    slug: 'e2b',
    name: 'E2B',
    description: 'Code interpreting sandbox for AI agents with enough characters here.',
    url: 'https://github.com/e2b-dev/e2b',
    kind: 'tool',
    categories: '{coding}',
    github_url: 'https://github.com/e2b-dev/e2b',
    mcp_endpoint: null,
    logo_url: null,
    built_with: '{}',
    submitted_by: 'seed',
    status: 'published',
    host: 'github.com',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    security_score: 88,
    trust_score: 90,
    last_checked_at: new Date().toISOString(),
    latest_scan_id: 'scn_1',
    coverage: 95,
    combined_label: 'strong',
    stale: false,
  };
}

describe('handleMcpPost', () => {
  it('initializes and lists tools', async () => {
    const sql = mockSql();
    const init = await handleMcpPost(
      sql,
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      {},
    );
    expect(init.status).toBe(200);
    expect((init.body as { result: { serverInfo: unknown } }).result.serverInfo).toEqual(
      MCP_SERVER_INFO,
    );
    expect(MCP_SERVER_INFO.name).toBe(MCP_REGISTRY_NAME);

    const listed = await handleMcpPost(
      sql,
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      {},
    );
    const tools = (listed.body as { result: { tools: Array<{ name: string }> } }).result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual([
      'check_before_install',
      'lookup',
      'search',
      'submit',
    ]);
  });

  it('returns 202 for notifications-only posts', async () => {
    const sql = mockSql();
    const res = await handleMcpPost(
      sql,
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      {},
    );
    expect(res.status).toBe(202);
    expect(res.body).toBeNull();
  });

  it('search tool returns listings', async () => {
    const sql = mockSql({
      'FROM listings': [
        {
          id: 'lst_1',
          slug: 'demo',
          name: 'Demo',
          description: 'A demo tool with enough characters for validation elsewhere.',
          url: 'https://example.com',
          kind: 'tool',
          categories: '{saas}',
          github_url: null,
          mcp_endpoint: null,
          logo_url: null,
          built_with: '{}',
          submitted_by: 'seed',
          status: 'published',
          host: 'example.com',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          security_score: 80,
          trust_score: 70,
          last_checked_at: null,
          latest_scan_id: null,
          coverage: 90,
          combined_label: 'good',
          stale: false,
        },
      ],
    });
    const res = await handleMcpPost(
      sql,
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'search', arguments: { limit: 5 } },
      },
      {},
    );
    expect(res.status).toBe(200);
    const text = (res.body as { result: { content: Array<{ text: string }> } }).result.content[0]
      .text;
    expect(text).toContain('demo');
  });

  it('checkBeforeInstallVerdict matches URL casing, .git, trailing slash, and scheme', async () => {
    const sql = mockSql({ 'FROM listings': [publishedE2bRow()] });
    const variants = [
      'https://github.com/e2b-dev/e2b',
      'https://github.com/e2b-dev/E2B',
      'http://www.github.com/e2b-dev/e2b/',
      'https://github.com/e2b-dev/e2b.git',
      'https://github.com/e2b-dev/e2b?ref=main#readme',
      'github.com/e2b-dev/E2B',
    ];
    for (const url of variants) {
      const out = await checkBeforeInstallVerdict(sql, { url });
      expect(out.verdict, url).toBe('pass');
      expect((out.listing as { slug: string } | null)?.slug, url).toBe('e2b');
    }
  });

  it('checkBeforeInstallVerdict matches npm, PyPI, and bare domains', async () => {
    const npmRow = {
      ...publishedE2bRow(),
      id: 'lst_npm',
      slug: 'mcp-sdk',
      name: 'MCP SDK',
      url: 'https://www.npmjs.com/package/@modelcontextprotocol/sdk',
      github_url: null,
      host: 'npmjs.com',
    };
    const pypiRow = {
      ...publishedE2bRow(),
      id: 'lst_pypi',
      slug: 'mcp-py',
      name: 'mcp',
      url: 'https://pypi.org/project/mcp/',
      github_url: null,
      host: 'pypi.org',
    };
    const bareRow = {
      ...publishedE2bRow(),
      id: 'lst_bare',
      slug: 'e2b-site',
      name: 'E2B site',
      url: 'https://www.e2b.dev/',
      github_url: null,
      host: 'e2b.dev',
    };
    const sql = mockSql({ 'FROM listings': [npmRow, pypiRow, bareRow] });
    expect(
      (await checkBeforeInstallVerdict(sql, {
        url: 'https://npmjs.com/package/@ModelContextProtocol/SDK',
      })).verdict,
    ).toBe('pass');
    expect(
      (await checkBeforeInstallVerdict(sql, { url: 'http://pypi.org/project/MCP' })).verdict,
    ).toBe('pass');
    expect((await checkBeforeInstallVerdict(sql, { url: 'e2b.dev' })).verdict).toBe('pass');
  });

  it('MCP check_before_install tool uses the same normalised matching', async () => {
    const sql = mockSql({ 'FROM listings': [publishedE2bRow()] });
    const res = await handleMcpPost(
      sql,
      {
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: {
          name: 'check_before_install',
          arguments: { url: 'https://github.com/e2b-dev/E2B' },
        },
      },
      {},
    );
    expect(res.status).toBe(200);
    const text = (res.body as { result: { content: Array<{ text: string }> } }).result.content[0]
      .text;
    const payload = JSON.parse(text) as { verdict: string; listing: { slug: string } };
    expect(payload.verdict).toBe('pass');
    expect(payload.listing.slug).toBe('e2b');
  });
});
