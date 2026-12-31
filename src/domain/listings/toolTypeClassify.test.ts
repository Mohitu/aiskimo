/**
 * Hand-labelled classification contracts for Round 23 type colours.
 */
import { describe, expect, it } from 'vitest';
import { toolTypeForListing, type ToolType } from './toolTypes';
import type { Listing, ListingKind } from './types';

function L(opts: {
  name: string;
  description: string;
  kind?: ListingKind;
  categories?: string[];
  expect: ToolType;
}): { listing: Listing; expect: ToolType } {
  return {
    expect: opts.expect,
    listing: {
      id: opts.name.toLowerCase().replace(/\s+/g, '-'),
      slug: opts.name.toLowerCase().replace(/\s+/g, '-'),
      name: opts.name,
      description: opts.description,
      url: 'https://example.com',
      kind: opts.kind ?? 'tool',
      categories: opts.categories ?? [],
      builtWith: [],
      submittedBy: 'seed',
      status: 'published',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      host: 'example.com',
    },
  };
}

/** ~20 hand-labelled fixtures the classifier must get right. */
export const HAND_LABELLED: Array<{ listing: Listing; expect: ToolType }> = [
  L({
    name: 'Botpress',
    description: 'Open-source conversational AI agent platform and chatbot builder for autonomous agents.',
    kind: 'agent',
    categories: ['agent', 'saas'],
    expect: 'agent',
  }),
  L({
    name: 'Atomic Agent',
    description: 'Lightweight AI agent framework for building autonomous agentic workflows.',
    kind: 'agent',
    categories: ['agent', 'open-source'],
    expect: 'agent',
  }),
  L({
    name: 'SwarmClaw',
    description: 'Multi-agent swarm orchestration for coordinating autonomous AI agents.',
    kind: 'agent',
    categories: ['agent'],
    expect: 'agent',
  }),
  L({
    name: 'Agent Teams AI',
    description: 'Agent team builder for multi-agent collaboration and agentic task routing.',
    kind: 'agent',
    categories: ['agent', 'saas'],
    expect: 'agent',
  }),
  L({
    name: 'e2b',
    description: 'Secure cloud sandboxes and runtime infrastructure for AI code execution.',
    kind: 'tool',
    categories: ['saas', 'devops'],
    expect: 'plat',
  }),
  L({
    name: 'KubeStellar',
    description: 'Kubernetes multi-cluster orchestration platform for AI and cloud infrastructure.',
    kind: 'tool',
    categories: ['devops', 'open-source'],
    expect: 'plat',
  }),
  L({
    name: 'NVIDIA NeMo Guardrails',
    description: 'Guardrails toolkit for safer LLM apps — security policy enforcement for generative AI.',
    kind: 'tool',
    categories: ['security', 'llm'],
    expect: 'sec',
  }),
  L({
    name: 'ChatGPT',
    description: 'OpenAI consumer and team chat product for general-purpose AI assistance.',
    kind: 'tool',
    categories: ['llm', 'saas', 'productivity'],
    expect: 'plat',
  }),
  L({
    name: 'Claude',
    description: 'Anthropic assistant product with projects, artifacts and API-backed workflows.',
    kind: 'tool',
    categories: ['llm', 'saas'],
    expect: 'plat',
  }),
  L({
    name: 'Cursor',
    description: 'AI-first code editor with agentic coding workflows and a coding assistant.',
    kind: 'tool',
    categories: ['coding', 'saas', 'agent'],
    expect: 'code',
  }),
  L({
    name: 'GitHub Copilot',
    description: 'AI pair programmer and coding assistant in the editor.',
    kind: 'tool',
    categories: ['coding', 'saas'],
    expect: 'code',
  }),
  L({
    name: 'Perplexity',
    description: 'AI answer engine with cited web search.',
    kind: 'tool',
    categories: ['search', 'saas', 'llm'],
    expect: 'data',
  }),
  L({
    name: 'Pinecone',
    description: 'Managed vector database for RAG retrieval and embedding search.',
    kind: 'tool',
    categories: ['data', 'saas'],
    expect: 'data',
  }),
  L({
    name: 'Midjourney',
    description: 'Text-to-image generation model and creative image tools.',
    kind: 'tool',
    categories: ['image', 'saas'],
    expect: 'media',
  }),
  L({
    name: 'ElevenLabs',
    description: 'Voice cloning and text-to-speech audio model platform.',
    kind: 'tool',
    categories: ['voice', 'saas'],
    expect: 'media',
  }),
  L({
    name: 'Notion AI',
    description: 'Writing assistant and productivity notes inside Notion docs.',
    kind: 'tool',
    categories: ['productivity', 'saas'],
    expect: 'prod',
  }),
  L({
    name: 'n8n',
    description: 'Workflow automation platform with AI nodes for productivity pipelines.',
    kind: 'tool',
    categories: ['productivity', 'open-source'],
    expect: 'prod',
  }),
  L({
    name: 'Filesystem MCP',
    description: 'Official Model Context Protocol MCP server for filesystem access.',
    kind: 'mcp_server',
    categories: ['mcp', 'open-source'],
    expect: 'mcp',
  }),
  L({
    name: 'GitHub MCP Server',
    description: 'MCP server that exposes GitHub pull request and repository tools over Model Context Protocol.',
    kind: 'mcp_server',
    categories: ['mcp', 'open-source', 'coding'],
    expect: 'code',
  }),
  L({
    name: 'Browser Agent MCP',
    description: 'MCP server wrapping an autonomous AI agent that browses the web.',
    kind: 'mcp_server',
    categories: ['mcp', 'agent'],
    expect: 'agent',
  }),
  L({
    name: 'Hugging Face',
    description: 'Model hub, datasets, Spaces and open ML tooling platform.',
    kind: 'tool',
    categories: ['llm', 'open-source', 'data'],
    expect: 'plat',
  }),
];

describe('toolTypeForListing hand labels', () => {
  it('classifies ~20 known listings correctly (100% hand-label accuracy)', () => {
    const misses: string[] = [];
    for (const row of HAND_LABELLED) {
      const got = toolTypeForListing(row.listing);
      if (got !== row.expect) {
        misses.push(`${row.listing.name}: got ${got}, want ${row.expect}`);
      }
    }
    expect(misses, misses.join('\n')).toEqual([]);
    expect(HAND_LABELLED.length).toBeGreaterThanOrEqual(20);
  });

  it('does not treat generic tool/integration wording as MCP', () => {
    const listing = L({
      name: 'Integrations Hub',
      description: 'Connect tools and integrations across your SaaS stack.',
      kind: 'tool',
      categories: ['saas'],
      expect: 'prod',
    }).listing;
    expect(toolTypeForListing(listing)).not.toBe('mcp');
  });

  it('keeps purpose ahead of a bare mcp_server kind when the product is clearly an agent', () => {
    const listing = L({
      name: 'Botpress Bridge',
      description: 'Botpress autonomous agent connector published as an MCP server.',
      kind: 'mcp_server',
      categories: ['mcp', 'agent'],
      expect: 'agent',
    }).listing;
    expect(toolTypeForListing(listing)).toBe('agent');
  });
});
