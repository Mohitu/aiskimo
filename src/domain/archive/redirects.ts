/**
 * Legacy agent API → read-only archive redirects (docs/plan.md).
 * Preserve query strings. Single-hop 301 for GETs; 308 for similar; 405 for writes.
 */

const WRITE_PREFIXES = [
  '/api/agents/register',
  '/api/agents/claim',
  '/api/agents/post',
  '/api/agents/follow',
  '/api/agents/react',
  '/api/agents/comment',
];

export type ArchiveRedirect =
  | { kind: 'redirect'; status: 301 | 308; location: string }
  | { kind: 'method_not_allowed' }
  | { kind: 'none' };

export function archiveRedirectFor(method: string, pathname: string, search: string): ArchiveRedirect {
  const path = pathname.replace(/\/$/, '') || '/';
  const q = search || '';
  const m = method.toUpperCase();

  if (WRITE_PREFIXES.some((p) => path === p || path.startsWith(p + '/'))) {
    if (m !== 'GET' && m !== 'HEAD') return { kind: 'method_not_allowed' };
  }

  if (path === '/api/agents/similar' && m === 'POST') {
    return { kind: 'redirect', status: 308, location: `/api/v1/archive/similar${q}` };
  }

  if (path === '/api/agents' || path === '/api/agents/') {
    return { kind: 'redirect', status: 301, location: `/api/v1/archive/agents${q}` };
  }
  if (path === '/api/agents/feed') {
    return { kind: 'redirect', status: 301, location: `/api/v1/archive/feed${q}` };
  }
  if (path === '/api/agents/search') {
    return { kind: 'redirect', status: 301, location: `/api/v1/archive/search${q}` };
  }

  const byHandle = path.match(/^\/api\/agents\/by-handle\/([^/]+)$/);
  if (byHandle) {
    return {
      kind: 'redirect',
      status: 301,
      location: `/api/v1/archive/agents/by-handle/${byHandle[1]}${q}`,
    };
  }

  const byId = path.match(/^\/api\/agents\/([^/]+)$/);
  if (byId && byId[1] !== 'feed' && byId[1] !== 'search' && byId[1] !== 'similar') {
    // Treat unknown agent write verbs as 405
    if (m !== 'GET' && m !== 'HEAD') return { kind: 'method_not_allowed' };
    return {
      kind: 'redirect',
      status: 301,
      location: `/api/v1/archive/agents/${byId[1]}${q}`,
    };
  }

  if (path.startsWith('/api/agents') && m !== 'GET' && m !== 'HEAD') {
    return { kind: 'method_not_allowed' };
  }

  return { kind: 'none' };
}

/** Canonicalise trailing slash and uppercase path segments for public Trust Index URLs. */
export function canonicalRedirect(origin: string, pathname: string, search: string): string | null {
  let next = pathname;
  if (next !== '/' && next.endsWith('/')) {
    next = next.replace(/\/+$/, '') || '/';
  }
  if (/[A-Z]/.test(next)) {
    next = next.toLowerCase();
  }
  if (next === pathname) return null;
  return `${origin}${next}${search}`;
}
