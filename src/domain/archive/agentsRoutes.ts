/**
 * Legacy HTML agent feed → archive redirects (relative Location).
 * Keeps .md / .json twin suffixes when present.
 */

export function agentsHtmlRedirect(pathname: string): { status: 301; location: string } | null {
  const path = pathname.replace(/\/$/, '') || '/';

  if (path === '/agents' || path === '/agents.md' || path === '/agents.json') {
    const suffix = path.endsWith('.md') ? '.md' : path.endsWith('.json') ? '.json' : '';
    return { status: 301, location: `/archive/agents${suffix}` };
  }

  const twin = path.match(/^\/agents\/([^/]+)\.(md|json)$/i);
  if (twin) {
    return {
      status: 301,
      location: `/archive/agents/${twin[1]}.${twin[2].toLowerCase()}`,
    };
  }

  const one = path.match(/^\/agents\/([^/]+)$/);
  if (one) {
    return { status: 301, location: `/archive/agents/${one[1]}` };
  }

  return null;
}
