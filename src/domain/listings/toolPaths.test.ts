import { describe, expect, it } from 'vitest';
import {
  listingHtmlRedirectLocation,
  toolSafetyPath,
  toolSafetyUrl,
} from './toolPaths';

describe('toolPaths', () => {
  it('builds the merged tool safety path', () => {
    expect(toolSafetyPath('e2b')).toBe('/tools/e2b/safety');
    expect(toolSafetyUrl('https://aiskimo.com/', 'botpress')).toBe(
      'https://aiskimo.com/tools/botpress/safety',
    );
  });

  it('301s /l HTML to safety and keeps query strings', () => {
    expect(listingHtmlRedirectLocation('/l/e2b')).toBe('/tools/e2b/safety');
    expect(listingHtmlRedirectLocation('/l/e2b', '?utm=1')).toBe(
      '/tools/e2b/safety?utm=1',
    );
    expect(listingHtmlRedirectLocation('/l/e2b.md')).toBeNull();
    expect(listingHtmlRedirectLocation('/l/e2b.json')).toBeNull();
  });
});
