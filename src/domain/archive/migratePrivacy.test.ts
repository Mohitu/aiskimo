import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Helpers = {
  credentialHasSecret: (data: unknown) => boolean;
  MIGRATE_PLAN: {
    privateByDefault: string[];
  };
  redactAgentCredentialsPayload: (docId: string, data: unknown) => Record<string, unknown>;
  redactAgentSecretsPayload: (data: unknown) => Record<string, unknown>;
  runDryRunFixtures: () => { ok: boolean; fixtures: number };
};

async function loadHelpers(): Promise<Helpers> {
  const href = pathToFileURL(
    path.resolve('scripts/migrate-firestore-helpers.mjs'),
  ).href;
  return import(href) as Promise<Helpers>;
}

describe('Firestore → Postgres migration privacy', () => {
  it('marks metrics archive rows as private in the migrate plan', async () => {
    const { MIGRATE_PLAN } = await loadHelpers();
    expect(MIGRATE_PLAN.privateByDefault).toContain('metrics');
    // tagStats stays private by default (discovered / denied client reads).
    expect(MIGRATE_PLAN.privateByDefault).toContain('tagStats');
  });

  it('agentSecrets rows contain no secret fields', async () => {
    const { redactAgentSecretsPayload } = await loadHelpers();
    const out = redactAgentSecretsPayload({
      claimCode: 'CLAIM-SECRET',
      claimCodeHash: 'abc',
      claimCodeExpiresAt: '2026-02-01T00:00:00.000Z',
      apiKey: 'should-not-copy',
      token: 'nope',
    });
    expect(out).toEqual({
      note: 'secret material omitted by design',
      claimCodeExpiresAt: '2026-02-01T00:00:00.000Z',
    });
    expect(Object.keys(out).sort()).toEqual(['claimCodeExpiresAt', 'note']);
  });

  it('agentCredentials with hash get hasSecret true and no hash stored', async () => {
    const { credentialHasSecret, redactAgentCredentialsPayload } = await loadHelpers();
    expect(credentialHasSecret({ hash: 'deadbeef' })).toBe(true);
    expect(credentialHasSecret({ keyHash: 'x' })).toBe(true);
    expect(credentialHasSecret({ secret: 'x' })).toBe(true);
    expect(credentialHasSecret({ token: 'x' })).toBe(true);
    expect(credentialHasSecret({ agentId: 'a1' })).toBe(false);

    const out = redactAgentCredentialsPayload('cred_9', {
      agentId: 'agent_1',
      hash: 'deadbeef',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      secret: 'raw-secret',
      token: 'raw-token',
      keyHash: 'kh',
    });
    expect(out.hasSecret).toBe(true);
    expect(out).not.toHaveProperty('hash');
    expect(out).not.toHaveProperty('secret');
    expect(out).not.toHaveProperty('token');
    expect(out).not.toHaveProperty('keyHash');
    expect(out).toMatchObject({
      id: 'cred_9',
      agentId: 'agent_1',
      note: 'secret material omitted by design',
    });
  });

  it('dry-run fixtures still pass after privacy helpers', async () => {
    const { runDryRunFixtures } = await loadHelpers();
    const result = runDryRunFixtures();
    expect(result.ok).toBe(true);
    expect(result.fixtures).toBeGreaterThan(0);
  });
});
