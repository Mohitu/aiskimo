/**
 * Normalize Postgres values for both `node-pg` (typed) and `postgres.js` with
 * `fetch_types: false` (arrays/jsonb often arrive as strings).
 */

/** Parse a Postgres text[] literal or pass through a real array. */
export function decodeTextArray(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== 'string') return [];
  const s = value.trim();
  if (s === '{}' || s === '') return [];
  // JSON array accidentally stored as text
  if (s.startsWith('[') && s.endsWith(']')) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      /* fall through */
    }
  }
  // "{a,b,\"c d\"}"
  if (s.startsWith('{') && s.endsWith('}')) {
    const inner = s.slice(1, -1);
    if (!inner) return [];
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
        continue;
      }
      if (ch === ',' && !inQuotes) {
        out.push(cur.replace(/\\"/g, '"'));
        cur = '';
        continue;
      }
      cur += ch;
    }
    out.push(cur.replace(/\\"/g, '"'));
    return out.filter((x) => x.length > 0);
  }
  return [s];
}

/** Unwrap jsonb that may be an object, a JSON string, or double-encoded. */
export function decodeJsonb<T>(value: unknown): T | undefined {
  if (value == null) return undefined;
  if (typeof value === 'object') return value as T;
  if (typeof value !== 'string') return undefined;
  let cur: unknown = value;
  for (let i = 0; i < 3; i++) {
    if (typeof cur !== 'string') break;
    const trimmed = cur.trim();
    if (!trimmed) return undefined;
    try {
      cur = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (typeof cur === 'object' && cur != null) return cur as T;
  return undefined;
}

/** Encode for INSERT … $n::jsonb across node-pg and postgres.js. */
export function encodeJsonbParam(value: unknown): string {
  // Always send a JSON text parameter; drivers + ::jsonb cast once.
  // Passing a pre-stringified value avoids postgres.js re-encoding objects as
  // nested JSON strings when using sql.unsafe.
  return JSON.stringify(value);
}

/**
 * Encode a Postgres array literal for drivers with `fetch_types: false`
 * (postgres.js in Workers). Pass with an explicit `::$type[]` cast.
 * Example: `VALUES ($1::text[])` + encodePgArray(['a','b'], 'text')
 */
export function encodePgArray(
  values: Array<string | number | boolean | null>,
  _kind: 'text' | 'bigint' | 'int' = 'text',
): string {
  if (!values.length) return '{}';
  const parts = values.map((v) => {
    if (v == null) return 'NULL';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    const s = String(v);
    if (/^[A-Za-z0-9_@.-]+$/.test(s)) return s;
    return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  });
  return `{${parts.join(',')}}`;
}

/** Decode bigint[] / int[] that may arrive as "{1,2}" strings. */
export function decodeNumberArray(value: unknown): number[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value.map(Number).filter((n) => !Number.isNaN(n));
  if (typeof value !== 'string') return [];
  const s = value.trim();
  if (s === '{}' || s === '') return [];
  if (s.startsWith('{') && s.endsWith('}')) {
    return s
      .slice(1, -1)
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => !Number.isNaN(n));
  }
  return [];
}
