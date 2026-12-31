/** Fixed page size for crawlable directory, category, and built-with pages. */
export const DIRECTORY_PAGE_SIZE = 100;
export const BUILT_WITH_PAGE_SIZE = 100;

export function totalPages(totalItems: number, pageSize = DIRECTORY_PAGE_SIZE): number {
  if (totalItems <= 0) return 0;
  return Math.ceil(totalItems / pageSize);
}

/** 1-based page from query/path. Returns null when the value is not a positive integer. */
export function parsePageParam(raw: string | null | undefined): number | null {
  if (raw == null || raw === '') return 1;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}

export function directoryPath(page: number): string {
  return page <= 1 ? '/directory' : `/directory/page/${page}`;
}

export function categoryPath(category: string, page: number): string {
  const base = `/category/${encodeURIComponent(category)}`;
  return page <= 1 ? base : `${base}/page/${page}`;
}

export function builtWithPath(tool: string, page: number): string {
  const base = `/built-with/${encodeURIComponent(tool)}`;
  return page <= 1 ? base : `${base}/page/${page}`;
}

export function useTagPagePath(tag: string, page: number): string {
  const base = `/use/${encodeURIComponent(tag)}`;
  return page <= 1 ? base : `${base}/page/${page}`;
}

export function paginateSlice<T>(items: T[], page: number, pageSize = DIRECTORY_PAGE_SIZE): T[] {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function isPageInRange(page: number, totalItems: number, pageSize = DIRECTORY_PAGE_SIZE): boolean {
  if (page < 1) return false;
  const pages = totalPages(totalItems, pageSize);
  if (pages === 0) return page === 1; // empty directory page 1 is allowed (empty state)
  return page <= pages;
}
