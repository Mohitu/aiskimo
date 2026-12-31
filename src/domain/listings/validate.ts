import { LISTING_CATEGORIES, type ListingSubmission, type ReviewLeadSubmission } from './types';

export interface ValidationIssue {
  field: string;
  message: string;
}

const URL_RE = /^https:\/\/[^\s/$.?#].[^\s]*$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSubmission(input: ListingSubmission): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (input.website && input.website.trim() !== '') {
    issues.push({ field: 'website', message: 'Rejected.' });
    return issues;
  }

  if (!input.name || input.name.trim().length < 2) {
    issues.push({ field: 'name', message: 'Name must be at least 2 characters.' });
  } else if (input.name.trim().length > 80) {
    issues.push({ field: 'name', message: 'Name must be at most 80 characters.' });
  }

  if (!input.description || input.description.trim().length < 40) {
    issues.push({
      field: 'description',
      message: 'Description must be at least 40 characters.',
    });
  } else if (input.description.trim().length > 2000) {
    issues.push({ field: 'description', message: 'Description must be at most 2000 characters.' });
  }

  if (!input.url || !URL_RE.test(input.url.trim())) {
    issues.push({ field: 'url', message: 'URL must be a valid https:// address.' });
  }

  if (!['tool', 'agent', 'mcp_server'].includes(input.kind)) {
    issues.push({ field: 'kind', message: 'Kind must be tool, agent, or mcp_server.' });
  }

  if (input.githubUrl && !URL_RE.test(input.githubUrl.trim())) {
    issues.push({ field: 'githubUrl', message: 'GitHub URL must be https://.' });
  }

  if (input.mcpEndpoint && !URL_RE.test(input.mcpEndpoint.trim())) {
    issues.push({ field: 'mcpEndpoint', message: 'MCP endpoint must be https://.' });
  }

  if (input.categories) {
    for (const c of input.categories) {
      if (!(LISTING_CATEGORIES as readonly string[]).includes(c)) {
        issues.push({ field: 'categories', message: `Unknown category: ${c}` });
      }
    }
  }

  return issues;
}

export function validateReviewLead(input: ReviewLeadSubmission): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (input.website && input.website.trim() !== '') {
    issues.push({ field: 'website', message: 'Rejected.' });
    return issues;
  }
  if (!input.name || input.name.trim().length < 2) {
    issues.push({ field: 'name', message: 'Name is required.' });
  }
  if (!input.email || !EMAIL_RE.test(input.email.trim())) {
    issues.push({ field: 'email', message: 'A valid email is required.' });
  }
  if (input.message && input.message.length > 4000) {
    issues.push({ field: 'message', message: 'Message is too long.' });
  }
  return issues;
}
