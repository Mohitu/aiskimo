/**
 * Shared helpers for Firestore → Postgres migration (no Firebase/pg deps).
 * Used by the migrator and by CI dry-run / parse checks.
 */

/**
 * Subcollections default to private unless they were public in Firestore rules.
 * Known public: agents/{id}/faq, agents/{id}/jobs, feedEvents/{id}/comments.
 */
export function isKnownPublicSubcollection(pathPrefix, subName) {
  if (/^agents\/[^/]+$/.test(pathPrefix) && (subName === 'faq' || subName === 'jobs')) {
    return true;
  }
  if (/^feedEvents\/[^/]+$/.test(pathPrefix) && subName === 'comments') {
    return true;
  }
  return false;
}

/**
 * agentSecrets payloads: keep only claimCodeExpiresAt; never copy secret material.
 */
export function redactAgentSecretsPayload(data) {
  const src = data && typeof data === 'object' ? data : {};
  const out = {
    note: 'secret material omitted by design',
  };
  if (src.claimCodeExpiresAt != null) out.claimCodeExpiresAt = src.claimCodeExpiresAt;
  return out;
}

/** True when a credential doc indicates secret material existed (without storing it). */
export function credentialHasSecret(data) {
  const d = data && typeof data === 'object' ? data : {};
  return Boolean(d.secret || d.keyHash || d.token || d.hash);
}

/**
 * agentCredentials: metadata only. Detect hasSecret via secret/keyHash/token/hash.
 * Never copy hash/secret/token/keyHash themselves.
 */
export function redactAgentCredentialsPayload(docId, data) {
  const d = data && typeof data === 'object' ? data : {};
  return {
    id: docId,
    agentId: d.agentId ?? null,
    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
    hasSecret: credentialHasSecret(d),
    note: 'secret material omitted by design',
  };
}

/** Collections / paths the migrator plans to touch (for dry-run reporting). */
export const MIGRATE_PLAN = {
  dedicated: ['agents', 'feedEvents', 'listings'],
  privateMetadataOnly: ['agentCredentials', 'agentSecrets'],
  privateByDefault: ['metrics', 'tagStats'],
  archiveKnown: [
    'agents',
    'feedEvents',
    'listings',
    'agentCredentials',
    'agentSecrets',
    'metrics',
    // plus any other root collections discovered at runtime (private by default)
  ],
  publicSubcollections: ['agents/{id}/faq', 'agents/{id}/jobs', 'feedEvents/{id}/comments'],
  secrets: 'metadata-only (no raw secret/key/token/hash material)',
};

export function runDryRunFixtures() {
  const fixtures = [
    ['agents/abc', 'faq', true],
    ['agents/abc', 'jobs', true],
    ['agents/abc', 'secrets', false],
    ['feedEvents/xyz', 'comments', true],
    ['feedEvents/xyz', 'meta', false],
    ['listings/1', 'faq', false],
  ];
  for (const [prefix, sub, expect] of fixtures) {
    const got = isKnownPublicSubcollection(prefix, sub);
    if (got !== expect) {
      throw new Error(`fixture failed: ${prefix}/${sub} expected ${expect} got ${got}`);
    }
  }

  const secrets = redactAgentSecretsPayload({
    claimCode: 'SECRET',
    claimCodeExpiresAt: '2026-01-01T00:00:00Z',
    apiKey: 'x',
  });
  if (secrets.claimCode || secrets.apiKey) {
    throw new Error('agentSecrets redaction leaked secret fields');
  }
  if (secrets.note !== 'secret material omitted by design') {
    throw new Error('agentSecrets missing omission note');
  }
  if (secrets.claimCodeExpiresAt !== '2026-01-01T00:00:00Z') {
    throw new Error('agentSecrets should keep claimCodeExpiresAt');
  }

  const cred = redactAgentCredentialsPayload('cred1', {
    agentId: 'a1',
    hash: 'abc123',
    secret: 'nope',
  });
  if (cred.hash || cred.secret) {
    throw new Error('agentCredentials redaction leaked hash/secret');
  }
  if (cred.hasSecret !== true) {
    throw new Error('agentCredentials with hash must set hasSecret true');
  }

  return { ok: true, fixtures: fixtures.length, plan: MIGRATE_PLAN };
}
