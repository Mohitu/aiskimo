import { describe, expect, it } from 'vitest';
import {
  MCP_REGISTRY_AUTH_BODY,
  MCP_REGISTRY_NAME,
  buildMcpServerJson,
  isAllowedMcpOrigin,
  negotiateMcpProtocolVersion,
} from './registryMeta';

describe('MCP registry metadata', () => {
  it('uses com.aiskimo/trust-index and Streamable HTTP only', () => {
    expect(MCP_REGISTRY_NAME).toBe('com.aiskimo/trust-index');
    const doc = buildMcpServerJson('https://aiskimo.com');
    expect(doc.name).toBe(MCP_REGISTRY_NAME);
    expect(doc.remotes.map((r) => r.type)).toEqual(['streamable-http']);
  });

  it('publishes the Ed25519 domain-verification line', () => {
    expect(MCP_REGISTRY_AUTH_BODY).toBe(
      'v=MCPv1; k=ed25519; p=8H9PWcj/O9tqHHop3VtJKsfxXGZCFw0ZqFQ8/tH+lLo=',
    );
  });

  it('negotiates protocol versions', () => {
    expect(negotiateMcpProtocolVersion('2024-11-05')).toBe('2024-11-05');
    expect(negotiateMcpProtocolVersion('2025-03-26')).toBe('2025-03-26');
    expect(negotiateMcpProtocolVersion('nope')).toBe('2025-03-26');
    expect(negotiateMcpProtocolVersion(undefined)).toBe('2025-03-26');
  });

  it('allows missing Origin and same-site / local Origins', () => {
    expect(isAllowedMcpOrigin(null, 'https://aiskimo.com')).toBe(true);
    expect(isAllowedMcpOrigin('https://aiskimo.com', 'https://aiskimo.com')).toBe(true);
    expect(isAllowedMcpOrigin('http://127.0.0.1:8787', 'http://127.0.0.1')).toBe(true);
    expect(isAllowedMcpOrigin('https://evil.example', 'https://aiskimo.com')).toBe(false);
  });
});
