/**
 * Public directory listings for the AIskimo Trust Index.
 */

import type { DualTrustReport } from '@/domain/trust/types';

export type ListingKind = 'tool' | 'agent' | 'mcp_server';

export type ListingStatus = 'published' | 'pending' | 'rejected';

export type SubmitterKind = 'human' | 'agent' | 'seed';

export interface Listing {
  id: string;
  slug: string;
  name: string;
  description: string;
  url: string;
  kind: ListingKind;
  categories: string[];
  githubUrl?: string;
  mcpEndpoint?: string;
  logoUrl?: string;
  builtWith: string[];
  submittedBy: SubmitterKind;
  status: ListingStatus;
  createdAt: string;
  updatedAt: string;
  /** Latest dual-score report, denormalised for listing pages. */
  trust?: DualTrustReport;
  host: string;
  /** Importer provenance (mcp-registry, github-topic, …). */
  importSource?: string;
  importRef?: string;
  /** SPDX-ish or raw licence string when known. */
  license?: string;
}

export interface ListingSubmission {
  name: string;
  description: string;
  url: string;
  kind: ListingKind;
  categories?: string[];
  githubUrl?: string;
  mcpEndpoint?: string;
  builtWith?: string[];
  /** Honeypot — must be empty. */
  website?: string;
  submittedBy?: SubmitterKind;
  importSource?: string;
  importRef?: string;
  license?: string;
}

/** Lead capture for AI×CYBER deeper security reviews — no email is sent. */
export interface ReviewLead {
  id: string;
  listingId?: string;
  listingSlug?: string;
  listingName?: string;
  name: string;
  email: string;
  company?: string;
  message?: string;
  source: 'listing' | 'vendor' | 'methodology' | 'sponsorship' | 'other';
  createdAt: string;
  /** Always false in-app — follow-up is manual by AI×CYBER. */
  emailed: false;
}

export interface ReviewLeadSubmission {
  name: string;
  email: string;
  company?: string;
  message?: string;
  listingSlug?: string;
  source?: ReviewLead['source'];
  /** Honeypot */
  website?: string;
}

export const LISTING_CATEGORIES = [
  'mcp',
  'agent',
  'llm',
  'coding',
  'security',
  'productivity',
  'search',
  'data',
  'devops',
  'design',
  'voice',
  'image',
  'open-source',
  'saas',
  'other',
] as const;

export type ListingCategory = (typeof LISTING_CATEGORIES)[number];
