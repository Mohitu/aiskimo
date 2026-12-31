/** Canonical MCP Registry metadata (namespace + server.json body). */

export const MCP_REGISTRY_NAME = 'com.aiskimo/trust-index';

/** HTTP domain verification public key material (private key is never in the repo). */
export const MCP_REGISTRY_AUTH_BODY =
  'v=MCPv1; k=ed25519; p=8H9PWcj/O9tqHHop3VtJKsfxXGZCFw0ZqFQ8/tH+lLo=';

export const MCP_SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;

/** Preferred when the client omits or requests an unsupported version. */
export const MCP_PREFERRED_PROTOCOL_VERSION = '2025-03-26';

export function negotiateMcpProtocolVersion(requested: unknown): string {
  if (typeof requested === 'string' && (MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)) {
    return requested;
  }
  return MCP_PREFERRED_PROTOCOL_VERSION;
}

export function isSupportedMcpProtocolVersion(version: string | null | undefined): boolean {
  if (!version) return true; // missing → assume compatibility default at the transport layer
  return (MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(version);
}

export type McpServerJson = {
  $schema: string;
  name: string;
  title: string;
  description: string;
  version: string;
  websiteUrl: string;
  icons: Array<{ src: string; mimeType: string }>;
  remotes: Array<{ type: string; url: string }>;
};

export function buildMcpServerJson(origin: string): McpServerJson {
  const base = origin.replace(/\/$/, '') || 'https://aiskimo.com';
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    name: MCP_REGISTRY_NAME,
    title: 'AIskimo Trust Index',
    description:
      'Search, look up, check-before-install, and submit AI tools with Security and Trust scores.',
    version: '1.0.0',
    websiteUrl: `${base}/mcp`,
    icons: [
      {
        src: `${base}/aiskimo-logo.png`,
        mimeType: 'image/png',
      },
    ],
    remotes: [
      { type: 'streamable-http', url: `${base}/api/mcp` },
      { type: 'sse', url: `${base}/mcp/sse` },
    ],
  };
}

/**
 * Origin validation for Streamable HTTP / SSE (DNS rebinding protection).
 * Missing Origin (non-browser clients) is allowed. Present + invalid → reject (403).
 */
export function isAllowedMcpOrigin(originHeader: string | null, publicOrigin: string): boolean {
  if (!originHeader) return true;
  try {
    const incoming = new URL(originHeader);
    const pub = new URL(publicOrigin.includes('://') ? publicOrigin : `https://${publicOrigin}`);
    if (incoming.origin === pub.origin) return true;
    const local = new Set(['localhost', '127.0.0.1', '[::1]']);
    if (local.has(incoming.hostname) && local.has(pub.hostname)) return true;
    if (incoming.hostname === 'aiskimo.com' || incoming.hostname.endsWith('.aiskimo.com')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
