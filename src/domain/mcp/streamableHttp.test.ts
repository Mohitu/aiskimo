import { describe, expect, it } from 'vitest';
import { handleMcpPost, legacySseEndpointEvent, MCP_SERVER_INFO } from './streamableHttp';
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

  it('legacy SSE endpoint event points at message URL', () => {
    expect(legacySseEndpointEvent('https://aiskimo.com/mcp/sse/message?sessionId=1')).toContain(
      '/mcp/sse/message',
    );
    expect(legacySseEndpointEvent('https://aiskimo.com/mcp/sse/message?sessionId=1')).toContain(
      'event: endpoint',
    );
  });

});
