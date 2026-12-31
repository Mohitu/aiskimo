import { describe, expect, it } from 'vitest';
import { stripHtmlToText } from './layout';

describe('stripHtmlToText', () => {
  it('strips tags and keeps short text intact', () => {
    expect(stripHtmlToText('<p>Hello <strong>world</strong></p>')).toBe('Hello world');
  });

  it('cuts long descriptions at a word boundary with an ellipsis', () => {
    const words = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
    const out = stripHtmlToText(words, 60);
    expect(out.endsWith('…')).toBe(true);
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out).not.toMatch(/word\d+$/);
    expect(out.includes(' ')).toBe(true);
  });
});
