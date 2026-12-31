import { describe, expect, it, vi } from 'vitest';
import {
  checkTransportSecurity,
  checkWebSecurityConfig,
  checkPrivacyPolicy,
  checkOwnershipTransparency,
  checkMaintenance,
  checkTrainingSharing,
  checkPermissions,
  checkDependenciesIntegrity,
  checkPublisherIdentity,
  checkAuthentication,
  runTrustChecks,
  safeFetch,
  type TrustCheckDeps,
} from './checks';
import { isBlockedRedirectUrl } from '@/domain/ssrf/publicUrl';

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

describe('security + trust checks (methodology v0.1)', () => {
  it('fails transport_security for non-https URLs', async () => {
    const deps: TrustCheckDeps = { fetch: vi.fn() };
    const result = await checkTransportSecurity({ url: 'http://example.com', kind: 'tool' }, deps);
    expect(result.status).toBe('fail');
    expect(result.id).toBe('transport_security');
    expect(result.points).toBe(0);
  });

  it('passes/warns transport_security when reachable over HTTPS', async () => {
    const fetchMock = vi.fn(async () => htmlResponse('<html></html>'));
    const result = await checkTransportSecurity(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: fetchMock as unknown as typeof fetch },
    );
    expect(['pass', 'warn']).toContain(result.status);
    expect(result.maxPoints).toBe(10);
  });

  it('grades web security headers (S7 weight 5)', async () => {
    const res = htmlResponse('ok', {
      headers: {
        'strict-transport-security': 'max-age=63072000',
        'content-security-policy': "default-src 'self'",
        'x-content-type-options': 'nosniff',
      },
    });
    const result = await checkWebSecurityConfig(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
      res,
    );
    expect(result.id).toBe('web_security_config');
    expect(result.maxPoints).toBe(5);
    expect(result.status).toBe('pass');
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

  it('scores ownership transparency (replaces bare domain_age check)', async () => {
    const result = await checkOwnershipTransparency(
      { url: 'https://new.example', kind: 'tool' },
      {
        fetch: vi.fn() as unknown as typeof fetch,
        lookupDomainAge: async () => ({
          registeredAt: new Date(Date.now() - 5 * 86400000).toISOString(),
          ageDays: 5,
          source: 'test',
        }),
      },
      '<html></html>',
    );
    expect(result.id).toBe('ownership_transparency');
    expect(result.pillar).toBe('trust');
  });

  it('inspects maintenance from repo push dates', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        license: { spdx_id: 'MIT' },
        pushed_at: new Date().toISOString(),
        archived: false,
        stargazers_count: 10,
        html_url: 'https://github.com/acme/tool',
      }),
    );
    const result = await checkMaintenance(
      { url: 'https://acme.example', kind: 'tool', githubUrl: 'https://github.com/acme/tool' },
      {
        fetch: fetchMock as unknown as typeof fetch,
        dnsLookup: async () => ['93.184.216.34'],
      },
    );
    expect(result.status).toBe('pass');
    expect(result.id).toBe('maintenance');
  });

  it('records trackers under training_sharing but stays unknown without training text', async () => {
    const html = `
      <script src="https://www.googletagmanager.com/gtag/js"></script>
      <script src="https://cdn.segment.com/analytics.js"></script>
      <script src="https://static.hotjar.com/c.js"></script>
    `;
    const result = await checkTrainingSharing(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
      html,
    );
    expect(result.id).toBe('training_sharing');
    expect(result.status).toBe('unknown');
    expect((result.evidence as { knownTrackers?: string[] }).knownTrackers?.length).toBeGreaterThan(0);
  });

  it('flags risky MCP tools on permissions (S3)', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ tools: [{ name: 'search' }, { name: 'run_command' }] }),
    );
    const result = await checkPermissions(
      {
        url: 'https://mcp.example/manifest.json',
        kind: 'mcp_server',
        mcpEndpoint: 'https://mcp.example/manifest.json',
      },
      { fetch: fetchMock as unknown as typeof fetch },
    );
    expect(result.id).toBe('permissions');
    expect(result.maxPoints).toBe(20);
    expect(result.status).toBe('warn');
    expect((result.evidence.risky as string[]).length).toBeGreaterThan(0);
  });

  it('detects publisher identity signals', async () => {
    const html = `<a href="/about">About</a> <a href="https://linkedin.com/company/acme">LinkedIn</a>`;
    const result = await checkPublisherIdentity(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
      html,
    );
    expect(result.status).toBe('pass');
    expect(result.id).toBe('publisher_identity');
  });

  it('authentication weight is 20', async () => {
    const result = await checkAuthentication(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
      '<a>Sign in</a> <button>Log in</button> OAuth SSO',
    );
    expect(result.maxPoints).toBe(20);
    expect(result.status).toBe('pass');
  });

  it('authentication is unknown when no auth signal is present', async () => {
    const result = await checkAuthentication(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
      '<p>Hello world product page with no account UI.</p>',
    );
    expect(result.status).toBe('unknown');
  });

  it('training_sharing is unknown without privacy or training text', async () => {
    const result = await checkTrainingSharing(
      { url: 'https://example.com', kind: 'tool' },
      { fetch: vi.fn(async () => new Response('not found', { status: 404 })) as unknown as typeof fetch },
      '<p>A blank marketing page.</p>',
    );
    expect(result.status).toBe('unknown');
  });

  it('training_sharing is unknown when privacy never mentions model training', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/privacy')) {
        return new Response(
          '<html><body><h1>Privacy</h1><p>We share data with service providers. Cookies apply.</p></body></html>',
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    });
    const result = await checkTrainingSharing(
      { url: 'https://vendor.example', kind: 'tool' },
      { fetch: fetchMock as unknown as typeof fetch },
      '<a href="/privacy">Privacy policy</a><p>Welcome</p>',
    );
    expect(result.status).toBe('unknown');
    expect(result.summary).toMatch(/never mentions model training/i);
  });

  it('safeFetch refuses private redirect hops', async () => {
    expect(isBlockedRedirectUrl('https://127.0.0.1/x')).toBe(true);
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/secret' } }),
    );
    const res = await safeFetch(
      { fetch: fetchMock as unknown as typeof fetch },
      'https://example.com/start',
    );
    expect(res).toBeNull();
  });

  it('dependencies_integrity is unknown without a repo', async () => {
    const result = await checkDependenciesIntegrity(
      { url: 'https://hosted.example', kind: 'tool' },
      { fetch: vi.fn() as unknown as typeof fetch },
    );
    expect(result.status).toBe('unknown');
    expect(result.id).toBe('dependencies_integrity');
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
        if (url.includes('/releases')) return jsonResponse([{ tag_name: 'v1' }]);
        return jsonResponse({
          license: { spdx_id: 'Apache-2.0' },
          pushed_at: new Date().toISOString(),
          archived: false,
        });
      }
      if (url.includes('raw.githubusercontent.com')) {
        if (url.includes('lock')) return new Response('{}', { status: 200 });
        return new Response('ok', { status: 200 });
      }
      if (url.startsWith('http://')) {
        return new Response(null, { status: 301, headers: { location: 'https://example.com/' } });
      }
      return htmlResponse(
        `<html><a href="/privacy">Privacy Policy</a><a href="/about">About us</a><a href="/contact">Contact</a><a href="/changelog">Changelog</a> Sign in OAuth</html>`,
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

    expect(report.checks).toHaveLength(13);
    expect(report.checks.map((c) => c.id)).toEqual(
      expect.arrayContaining([
        'transport_security',
        'authentication',
        'permissions',
        'known_vulnerabilities',
        'dependencies_integrity',
        'maintenance',
        'web_security_config',
        'publisher_identity',
        'privacy_policy',
        'data_retention',
        'training_sharing',
        'security_disclosure',
        'ownership_transparency',
      ]),
    );
    expect(report.methodologyPath).toBe('/methodology');
    expect(report.checkedAt).toBe('2026-06-01T00:00:00.000Z');
    expect(report.checks.every((c) => c.scoringNote)).toBe(true);
  });
});
