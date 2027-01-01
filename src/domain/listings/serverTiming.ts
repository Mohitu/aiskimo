/**
 * Server-Timing helpers for SSR routes (kv / db / render / cache).
 */

export type TimingMarks = {
  kv?: number;
  db?: number;
  render?: number;
  cache?: 'hit' | 'miss';
};

export type TimingTracker = {
  mark: (name: 'kv' | 'db' | 'render') => void;
  end: (name: 'kv' | 'db' | 'render') => void;
  setCache: (status: 'hit' | 'miss') => void;
  values: () => TimingMarks;
  header: () => string;
};

/** Start a request-scoped timing tracker. */
export function createTimingTracker(): TimingTracker {
  const starts: Partial<Record<'kv' | 'db' | 'render', number>> = {};
  const marks: TimingMarks = {};
  return {
    mark(name) {
      starts[name] = performance.now();
    },
    end(name) {
      const at = starts[name];
      if (at == null) return;
      marks[name] = Math.max(0, performance.now() - at);
      delete starts[name];
    },
    setCache(status) {
      marks.cache = status;
    },
    values() {
      return { ...marks };
    },
    header() {
      return formatServerTiming(marks);
    },
  };
}

/** Format a Server-Timing header value. */
export function formatServerTiming(marks: TimingMarks): string {
  const parts: string[] = [];
  if (marks.cache) parts.push(`cache;desc="${marks.cache}"`);
  if (marks.kv != null) parts.push(`kv;dur=${marks.kv.toFixed(1)}`);
  if (marks.db != null) parts.push(`db;dur=${marks.db.toFixed(1)}`);
  if (marks.render != null) parts.push(`render;dur=${marks.render.toFixed(1)}`);
  return parts.join(', ');
}
