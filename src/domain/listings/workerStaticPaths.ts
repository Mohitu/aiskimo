/**
 * Paths served from ASSETS by the Worker. llms*.txt must never match:
 * they are DB-backed Worker routes (stale public/llms.txt removed).
 */
export function isWorkerStaticAssetPath(pathname: string): boolean {
  if (
    pathname === '/llms.txt' ||
    pathname === '/llms-full.txt' ||
    pathname.startsWith('/llms-')
  ) {
    return false;
  }
  return (
    /\.(js|css|map|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|txt|webmanifest)$/i.test(pathname) ||
    pathname.startsWith('/assets/')
  );
}
