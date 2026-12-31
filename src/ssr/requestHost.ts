/** Preview Worker hostnames must not be indexed. */
export function robotsNoindexForHost(hostname: string): boolean {
  return hostname.toLowerCase().endsWith('.workers.dev');
}
