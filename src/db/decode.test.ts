import { describe, expect, it } from 'vitest';
import {
  decodeJsonb,
  decodeNumberArray,
  decodeTextArray,
  encodeJsonbParam,
  encodePgArray,
} from './decode';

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
  it('passes objects through for ::jsonb binding (no pre-stringify)', () => {
    const value = { hello: 'world', nested: { n: 1 } };
    expect(encodeJsonbParam(value)).toEqual(value);
    expect(encodeJsonbParam(null)).toBeNull();
  });
});

describe('encodePgArray / decodeNumberArray', () => {
  it('encodes text and bigint arrays as Postgres literals', () => {
    expect(encodePgArray(['saas', 'mcp'], 'text')).toBe('{saas,mcp}');
    expect(encodePgArray(['built with'], 'text')).toBe('{"built with"}');
    expect(encodePgArray([1, 2, 3], 'bigint')).toBe('{1,2,3}');
    expect(encodePgArray([], 'bigint')).toBe('{}');
  });

  it('decodes bigint[] string literals', () => {
    expect(decodeNumberArray('{100,200}')).toEqual([100, 200]);
    expect(decodeNumberArray([1, 2])).toEqual([1, 2]);
  });
});
