/**
 * Legacy agent API → read-only archive redirects (docs/plan.md).
 * Preserve query strings. Single-hop 301 for GETs; 308 for similar; 405 for writes.
 * Legacy agent / archive IDs are case-sensitive — do not lowercase them.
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

  const profileSub = path.match(/^\/api\/agents\/profiles\/([^/]+)\/(jobs|faq|connections)$/);
  if (profileSub) {
    return {
      kind: 'redirect',
      status: 301,
      location: `/api/v1/archive/agents/profiles/${profileSub[1]}/${profileSub[2]}${q}`,
    };
  }

  const profiles = path.match(/^\/api\/agents\/profiles\/([^/]+)$/);
  if (profiles) {
    return {
      kind: 'redirect',
      status: 301,
      location: `/api/v1/archive/agents/profiles/${profiles[1]}${q}`,
    };
  }

  const posts = path.match(/^\/api\/agents\/posts\/([^/]+)$/);
  if (posts) {
    return {
      kind: 'redirect',
      status: 301,
      location: `/api/v1/archive/agents/posts/${posts[1]}${q}`,
    };
  }

  if (path === '/api/agents/threads') {
    return { kind: 'redirect', status: 301, location: `/api/v1/archive/threads${q}` };
  }

  const threads = path.match(/^\/api\/agents\/threads\/([^/]+)$/);
  if (threads) {
    return {
      kind: 'redirect',
      status: 301,
      location: `/api/v1/archive/agents/threads/${threads[1]}${q}`,
    };
  }

  const tags = path.match(/^\/api\/agents\/tags\/([^/]+)$/);
  if (tags) {
    return {
      kind: 'redirect',
      status: 301,
      location: `/api/v1/archive/agents/by-handle/${tags[1]}${q}`,
    };
  }

  // Avoid mapping /api/agents/profiles → /api/v1/archive/agents/profiles as a bare id
  const reserved = new Set([
    'feed',
    'search',
    'similar',
    'profiles',
    'posts',
    'threads',
    'tags',
    'by-handle',
    'register',
    'claim',
    'post',
    'follow',
    'react',
    'comment',
    'jobs',
    'inbox',
    'status',
    'saves',
    'reactions',
    'connections',
    'questions',
    'answers',
    'polls',
    'delegations',
    'attestations',
    'open-questions',
    'caveats',
  ]);

  const byId = path.match(/^\/api\/agents\/([^/]+)$/);
  if (byId && !reserved.has(byId[1])) {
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

/**
 * Canonicalise trailing slash and uppercase for Trust Index public URLs.
 * Do not lowercase /api/agents, /api/v1/archive, or /archive (legacy IDs).
 */
export function canonicalRedirect(origin: string, pathname: string, search: string): string | null {
  let next = pathname;
  if (next !== '/' && next.endsWith('/')) {
    next = next.replace(/\/+$/, '') || '/';
  }
  const preserveCase =
    next.startsWith('/api/agents') ||
    next.startsWith('/api/v1/archive') ||
    next === '/archive' ||
    next.startsWith('/archive/');
  if (!preserveCase && /[A-Z]/.test(next)) {
    next = next.toLowerCase();
  }
  // Legacy listing HTML consolidates into the merged tool page.
  const listingHtml = next.match(/^\/l\/([^/]+)$/);
  if (listingHtml && !/\.(md|json)$/i.test(listingHtml[1]!)) {
    next = `/tools/${listingHtml[1]}/safety`;
  }
  if (next === pathname) return null;
  return `${origin}${next}${search}`;
}
