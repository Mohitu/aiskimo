import { describe, expect, it, vi } from 'vitest';
import {
  checkHttpsTls,
  checkSecurityHeaders,
  checkPrivacyPolicy,
  checkDomainAge,
  checkRepoHealth,
  checkThirdParties,
  checkMcpPermissions,
  checkExposedSecrets,
  checkCompanyIdentity,
  runTrustChecks,
  type TrustCheckDeps,
} from './checks';

function htmlResponse(body: string, init?: { status?: number; headers?: Record<string, string> }) {
  return new Response(body, {
    status: init?.status ?? 200,
    headers: { 'content-type': 'text/html', ...(init?.headers ?? {}) },
  });
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('security + trust checks', () => {
  it('fails https_tls for non-https URLs', async () => {
    const deps: TrustCheckDeps = { fetch: vi.fn() };
    const result = await checkHttpsTls({ url: 'http://example.com', kind: 'tool' }, deps);
    expect(result.status).toBe('fail');
    expect(result.pillar).toBe('security');
    expect(result.points).toBe(0);
  });

  it('passes https_tls when reachable', async () => {
    const fetchMock = vi.fn(async () => htmlResponse('<html></html>'));
    const result = await checkHttpsTls(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: fetchMock as unknown as typeof fetch },
    );
    expect(result.status).toBe('pass');
    expect(result.points).toBe(result.maxPoints);
  });

  it('grades security headers into the security pillar', async () => {
    const res = htmlResponse('ok', {
      headers: {
        'strict-transport-security': 'max-age=63072000',
        'content-security-policy': "default-src 'self'",
        'x-content-type-options': 'nosniff',
      },
    });
    const result = await checkSecurityHeaders(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
      res,
    );
    expect(result.pillar).toBe('security');
    expect(result.status).toBe('pass');
  });

  it('flags exposed secret patterns', async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('README.md')) {
        return new Response('token = "ghp_123456789012345678901234567890123456"\n', { status: 200 });
      }
      return new Response('missing', { status: 404 });
    });
    const result = await checkExposedSecrets(
      { url: 'https://acme.example', kind: 'tool', githubUrl: 'https://github.com/acme/tool' },
      { fetch: fetchMock as unknown as typeof fetch },
    );
    expect(result.status).toBe('fail');
    expect(result.pillar).toBe('security');
  });

  it('finds privacy policy for trust pillar', async () => {
    const html = `<a href="/privacy-policy">Privacy Policy</a>`;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/privacy')) {
        return htmlResponse('<html>Our privacy policy explains data use. '.repeat(20) + '</html>');
      }
      return htmlResponse(html);
    });
    const result = await checkPrivacyPolicy(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: fetchMock as unknown as typeof fetch },
      html,
    );
    expect(result.pillar).toBe('trust');
    expect(result.status).toBe('pass');
  });

  it('scores domain age on the trust pillar', async () => {
    const young = await checkDomainAge(
      { url: 'https://new.example', kind: 'tool' },
      {
        fetch: vi.fn() as unknown as typeof fetch,
        lookupDomainAge: async () => ({
          registeredAt: new Date(Date.now() - 5 * 86400000).toISOString(),
          ageDays: 5,
          source: 'test',
        }),
      },
    );
    expect(young.pillar).toBe('trust');
    expect(young.status).toBe('fail');
  });

  it('inspects repo health', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        license: { spdx_id: 'MIT' },
        pushed_at: new Date().toISOString(),
        archived: false,
        stargazers_count: 10,
        html_url: 'https://github.com/acme/tool',
      }),
    );
    const result = await checkRepoHealth(
      { url: 'https://acme.example', kind: 'tool', githubUrl: 'https://github.com/acme/tool' },
      { fetch: fetchMock as unknown as typeof fetch },
    );
    expect(result.status).toBe('pass');
    expect(result.pillar).toBe('trust');
  });

  it('detects trackers on trust pillar', async () => {
    const html = `
      <script src="https://www.googletagmanager.com/gtag/js"></script>
      <script src="https://cdn.segment.com/analytics.js"></script>
    `;
    const result = await checkThirdParties(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
      html,
    );
    expect(result.pillar).toBe('trust');
    expect(result.status).toBe('warn');
  });

  it('flags risky MCP tools on security pillar', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ tools: [{ name: 'search' }, { name: 'run_command' }] }),
    );
    const result = await checkMcpPermissions(
      {
        url: 'https://mcp.example/manifest.json',
        kind: 'mcp_server',
        mcpEndpoint: 'https://mcp.example/manifest.json',
      },
      { fetch: fetchMock as unknown as typeof fetch },
    );
    expect(result.pillar).toBe('security');
    expect(result.status).toBe('warn');
    expect((result.evidence.risky as string[]).length).toBeGreaterThan(0);
  });

  it('detects company identity signals', async () => {
    const html = `<a href="/about">About</a> <a href="https://linkedin.com/company/acme">LinkedIn</a>`;
    const result = await checkCompanyIdentity(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
      html,
    );
    expect(result.status).toBe('pass');
  });

  it('runTrustChecks returns dual scores with methodology link', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('rdap.org')) {
        return jsonResponse({
          events: [{ eventAction: 'registration', eventDate: '2020-01-01T00:00:00Z' }],
        });
      }
      if (url.includes('api.github.com')) {
        if (url.includes('security-advisories')) return jsonResponse([]);
        return jsonResponse({
          license: { spdx_id: 'Apache-2.0' },
          pushed_at: new Date().toISOString(),
          archived: false,
        });
      }
      if (url.includes('raw.githubusercontent.com')) return new Response('ok', { status: 200 });
      return htmlResponse(
        `<html><a href="/privacy">Privacy Policy</a><a href="/terms">Terms</a><a href="/about">About us</a><a href="/contact">Contact</a></html>`,
        {
          headers: {
            'strict-transport-security': 'max-age=1',
            'content-security-policy': "default-src 'self'",
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
          },
        },
      );
    });

    const report = await runTrustChecks(
      {
        url: 'https://example.com',
        kind: 'tool',
        githubUrl: 'https://github.com/acme/tool',
      },
      { fetch: fetchMock as unknown as typeof fetch, now: () => new Date('2026-06-01T00:00:00Z') },
    );

    expect(report.security.score).not.toBeNull();
    expect(report.trust.score).not.toBeNull();
    expect(report.methodologyPath).toBe('/methodology');
    expect(report.checkedAt).toBe('2026-06-01T00:00:00.000Z');
    expect(report.checks.every((c) => c.scoringNote)).toBe(true);
  });
});
