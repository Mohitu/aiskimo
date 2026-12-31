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

/** Collections / paths the migrator plans to touch (for dry-run reporting). */
export const MIGRATE_PLAN = {
  dedicated: ['agents', 'feedEvents', 'listings'],
  privateMetadataOnly: ['agentCredentials'],
  archiveKnown: [
    'agents',
    'feedEvents',
    'listings',
    'agentCredentials',
    // plus any other root collections discovered at runtime (private by default)
  ],
  publicSubcollections: ['agents/{id}/faq', 'agents/{id}/jobs', 'feedEvents/{id}/comments'],
  secrets: 'metadata-only (no raw secret/key/token material)',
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
  return { ok: true, fixtures: fixtures.length, plan: MIGRATE_PLAN };
}
