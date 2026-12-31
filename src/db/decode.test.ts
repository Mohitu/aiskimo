import { describe, expect, it } from 'vitest';
import { decodeJsonb, decodeTextArray, encodeJsonbParam } from './decode';

describe('decodeTextArray', () => {
  it('passes through real arrays', () => {
    expect(decodeTextArray(['mcp', 'saas'])).toEqual(['mcp', 'saas']);
  });

  it('parses postgres text[] literals from fetch_types:false', () => {
    expect(decodeTextArray('{mcp,open-source,saas}')).toEqual(['mcp', 'open-source', 'saas']);
    expect(decodeTextArray('{"built with",mcp}')).toEqual(['built with', 'mcp']);
    expect(decodeTextArray('{}')).toEqual([]);
  });
});

describe('decodeJsonb', () => {
  it('returns objects as-is', () => {
    expect(decodeJsonb({ a: 1 })).toEqual({ a: 1 });
  });

  it('parses JSON text', () => {
    expect(decodeJsonb('{"security":{"score":90}}')).toEqual({ security: { score: 90 } });
  });

  it('unwraps double-encoded JSON strings', () => {
    const once = JSON.stringify({ label: 'strong' });
    const twice = JSON.stringify(once);
    expect(decodeJsonb(twice)).toEqual({ label: 'strong' });
  });
});

describe('encodeJsonbParam', () => {
  it('produces parseable JSON text once', () => {
    const encoded = encodeJsonbParam({ hello: 'world' });
    expect(typeof encoded).toBe('string');
    expect(JSON.parse(encoded)).toEqual({ hello: 'world' });
  });
});
