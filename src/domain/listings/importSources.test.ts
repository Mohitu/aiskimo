import { describe, expect, it, vi } from 'vitest';
import {
  candidateToSubmission,
  dedupeImportCandidates,
  ensureImportDescription,
  importDedupeKey,
  listingUrlsMatch,
  normalizeGithubRepoUrl,
  normalizeListingUrlKey,
  retryAfterMs,
} from './importSources';
import { fetchMcpRegistryCandidates } from './mcpRegistryImport';
import { fetchGithubTopicCandidates } from './githubTopicImport';

describe('normalizeGithubRepoUrl', () => {
  it('normalizes https, .git, trailing slash, and ssh forms', () => {
    expect(normalizeGithubRepoUrl('https://github.com/ModelContextProtocol/Servers.git')).toBe(
      'https://github.com/modelcontextprotocol/servers',
    );
    expect(normalizeGithubRepoUrl('https://github.com/Foo/Bar/')).toBe('https://github.com/foo/bar');
    expect(normalizeGithubRepoUrl('git@github.com:Foo/Bar.git')).toBe('https://github.com/foo/bar');
    expect(normalizeGithubRepoUrl('https://github.com/Foo/Bar/tree/main')).toBe(
      'https://github.com/foo/bar',
    );
  });

  it('rejects non-repo URLs', () => {
    expect(normalizeGithubRepoUrl('https://example.com/x')).toBeNull();
    expect(normalizeGithubRepoUrl('https://github.com/topics/mcp')).toBeNull();
    expect(normalizeGithubRepoUrl('')).toBeNull();
  });
});

describe('normalizeListingUrlKey (check-before-install matching)', () => {
  const e2bKey = 'github.com/e2b-dev/e2b';

  it('lowercases host and GitHub owner/repo', () => {
    expect(normalizeListingUrlKey('https://GitHub.com/E2B-Dev/E2B')).toBe(e2bKey);
    expect(normalizeListingUrlKey('https://github.com/e2b-dev/e2b')).toBe(e2bKey);
  });

  it('strips trailing slash, .git, query, fragment, and www.', () => {
    expect(normalizeListingUrlKey('https://www.github.com/e2b-dev/e2b/')).toBe(e2bKey);
    expect(normalizeListingUrlKey('https://github.com/e2b-dev/e2b.git')).toBe(e2bKey);
    expect(normalizeListingUrlKey('https://github.com/e2b-dev/e2b?utm=1#readme')).toBe(e2bKey);
  });

  it('treats http and https the same', () => {
    expect(normalizeListingUrlKey('http://github.com/e2b-dev/e2b')).toBe(e2bKey);
    expect(normalizeListingUrlKey('https://github.com/e2b-dev/e2b')).toBe(e2bKey);
  });

  it('matches npm package names case-insensitively', () => {
    const key = 'npmjs.com/package/@modelcontextprotocol/sdk';
    expect(normalizeListingUrlKey('https://www.npmjs.com/package/@ModelContextProtocol/SDK')).toBe(
      key,
    );
    expect(normalizeListingUrlKey('https://npmjs.com/package/@modelcontextprotocol/sdk/')).toBe(key);
  });

  it('matches PyPI package names case-insensitively', () => {
    const key = 'pypi.org/project/mcp';
    expect(normalizeListingUrlKey('https://pypi.org/project/MCP/')).toBe(key);
    expect(normalizeListingUrlKey('http://www.pypi.org/project/mcp')).toBe(key);
  });

  it('matches bare domains and scheme-less host/path', () => {
    expect(normalizeListingUrlKey('e2b.dev')).toBe('e2b.dev');
    expect(normalizeListingUrlKey('https://www.e2b.dev/')).toBe('e2b.dev');
    expect(normalizeListingUrlKey('github.com/e2b-dev/E2B')).toBe(e2bKey);
  });

  it('listingUrlsMatch covers the e2b casing regression', () => {
    expect(
      listingUrlsMatch('https://github.com/e2b-dev/e2b', 'https://github.com/e2b-dev/E2B'),
    ).toBe(true);
    expect(listingUrlsMatch('https://github.com/e2b-dev/e2b', 'http://www.github.com/e2b-dev/e2b.git')).toBe(
      true,
    );
  });
});

describe('import dedupe', () => {
  it('dedupes by repo URL across different listing URLs', () => {
    const a = {
      name: 'One',
      url: 'https://one.example',
      githubUrl: 'https://github.com/Acme/Tool',
      description: 'A long enough description for the first candidate entry.',
      kind: 'tool' as const,
      categories: ['coding'],
      builtWith: [],
      sourceId: 'github-topic' as const,
    };
    const b = {
      ...a,
      name: 'One MCP',
      url: 'https://other.example/mcp',
      githubUrl: 'https://github.com/acme/tool.git',
      sourceId: 'mcp-registry' as const,
      description:
        'A longer description that should win the collision because it has more detail and an endpoint.',
      mcpEndpoint: 'https://other.example/mcp',
      categories: ['mcp', 'coding'],
    };
    expect(importDedupeKey(a)).toBe(importDedupeKey(b));
    const out = dedupeImportCandidates([a, b]);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('One MCP');
    expect(out[0].mcpEndpoint).toBe('https://other.example/mcp');
  });

  it('keeps distinct monorepo subfolder MCP servers', () => {
    const a = {
      name: 'Pkg A',
      url: 'https://github.com/acme/mono/tree/main/packages/a',
      githubUrl: 'https://github.com/acme/mono',
      description: 'Package A MCP server in the monorepo with a long enough blurb.',
      kind: 'mcp_server' as const,
      categories: ['mcp'],
      builtWith: ['mcp'],
      sourceId: 'mcp-registry' as const,
      mcpEndpoint: 'https://github.com/acme/mono/tree/main/packages/a',
    };
    const b = {
      ...a,
      name: 'Pkg B',
      url: 'https://github.com/acme/mono/tree/main/packages/b',
      mcpEndpoint: 'https://github.com/acme/mono/tree/main/packages/b',
      description: 'Package B MCP server in the monorepo with a long enough blurb.',
    };
    expect(importDedupeKey(a)).not.toBe(importDedupeKey(b));
    expect(dedupeImportCandidates([a, b])).toHaveLength(2);
  });

  it('keeps distinct MCP registry packages that share a monorepo root', () => {
    const a = {
      name: 'Server A',
      url: 'https://github.com/acme/mono',
      githubUrl: 'https://github.com/acme/mono',
      description: 'MCP server A hosted from the shared monorepo root listing.',
      kind: 'mcp_server' as const,
      categories: ['mcp'],
      builtWith: ['mcp'],
      sourceId: 'mcp-registry' as const,
      sourceRef: 'acme/server-a',
    };
    const b = {
      ...a,
      name: 'Server B',
      sourceRef: 'acme/server-b',
      description: 'MCP server B hosted from the shared monorepo root listing.',
    };
    expect(importDedupeKey(a)).not.toBe(importDedupeKey(b));
    expect(dedupeImportCandidates([a, b])).toHaveLength(2);
  });

  it('merges a website-only candidate with the matching GitHub repo listing', () => {
    const withRepo = {
      name: 'Tool',
      url: 'https://tool.example',
      githubUrl: 'https://github.com/acme/tool',
      description: 'GitHub-backed tool listing with enough description text here.',
      kind: 'tool' as const,
      categories: ['coding'],
      builtWith: [],
      sourceId: 'github-topic' as const,
    };
    const websiteOnly = {
      ...withRepo,
      name: 'Tool Site',
      githubUrl: undefined,
      sourceId: 'mcp-registry' as const,
      description: 'Website-only duplicate of the same product with a longer description text.',
    };
    expect(dedupeImportCandidates([withRepo, websiteOnly])).toHaveLength(1);
  });

  it('pads short descriptions and maps to seed submissions', () => {
    expect(ensureImportDescription('Short', 'from mcp-registry').length).toBeGreaterThanOrEqual(40);
    const sub = candidateToSubmission({
      name: 'Demo',
      url: 'https://demo.example',
      githubUrl: 'https://github.com/Demo/Repo',
      description: 'Short blurb',
      kind: 'mcp_server',
      categories: ['mcp'],
      builtWith: ['mcp'],
      sourceId: 'mcp-registry',
      sourceRef: 'demo/repo',
    });
    expect(sub.submittedBy).toBe('seed');
    expect(sub.githubUrl).toBe('https://github.com/demo/repo');
    expect(sub.description.length).toBeGreaterThanOrEqual(40);
  });
});

describe('importers', () => {
  it('maps MCP registry pages into candidates and respects the limit', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          servers: [
            {
              server: {
                name: 'ac.demo/tool',
                title: 'Demo Tool',
                description: 'An official MCP server for demo purposes with enough text.',
                websiteUrl: 'https://demo.example',
                repository: { url: 'https://github.com/Demo/Tool' },
                remotes: [{ url: 'https://demo.example/mcp' }],
              },
              _meta: {
                'io.modelcontextprotocol.registry/official': { status: 'active', isLatest: true },
              },
            },
            {
              server: {
                name: 'ac.demo/gone',
                title: 'Gone',
                description: 'Should be skipped because status is not active.',
                websiteUrl: 'https://gone.example',
              },
              _meta: {
                'io.modelcontextprotocol.registry/official': { status: 'deleted', isLatest: true },
              },
            },
          ],
          metadata: {},
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const rows = await fetchMcpRegistryCandidates({ limit: 10, fetchImpl: fetchImpl as typeof fetch });
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('mcp_server');
    expect(rows[0].githubUrl).toBe('https://github.com/demo/tool');
    expect(rows[0].mcpEndpoint).toBe('https://demo.example/mcp');
    expect(rows[0].sourceId).toBe('mcp-registry');
  });

  it('maps GitHub topic hits and stops cleanly when unauthenticated rate limit hits', async () => {
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            items: [
              {
                full_name: 'Acme/Agent',
                name: 'Agent',
                html_url: 'https://github.com/Acme/Agent',
                description: 'An AI agent framework tagged for discovery on GitHub.',
                topics: ['ai-agent'],
                fork: false,
                archived: false,
                stargazers_count: 100,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('rate limited', {
        status: 403,
        headers: { 'retry-after': '0' },
      });
    });
    const rows = await fetchGithubTopicCandidates({
      topics: ['ai-agent'],
      limit: 50,
      maxPagesPerTopic: 3,
      pauseMs: 0,
      maxRetries: 2,
      fetchImpl: fetchImpl as typeof fetch,
      githubToken: '',
    });
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].githubUrl).toBe('https://github.com/acme/agent');
    expect(rows[0].sourceId).toBe('github-topic');
  });

  it('parses Retry-After headers', () => {
    expect(retryAfterMs('2', 1000)).toBe(2000);
    expect(retryAfterMs(null, 1500)).toBe(1500);
  });
});
