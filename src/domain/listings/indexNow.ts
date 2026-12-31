/**
 * IndexNow key for aiskimo.com. The key is public by design (served at /<key>.txt).
 * Override with INDEXNOW_KEY when rotating.
 */

export const INDEXNOW_KEY = 'd383958e13dbd51fab752a91598785c7';

export function indexNowKey(envKey?: string): string {
  const fromEnv = envKey?.trim();
  if (fromEnv && /^[0-9a-f]{32}$/i.test(fromEnv)) return fromEnv.toLowerCase();
  return INDEXNOW_KEY;
}

export function indexNowKeyPath(key: string = INDEXNOW_KEY): string {
  return `/${key}.txt`;
}

export function isIndexNowKeyPath(pathname: string, key: string = INDEXNOW_KEY): boolean {
  return pathname.toLowerCase() === indexNowKeyPath(key).toLowerCase();
}

export function indexNowPayload(opts: {
  host?: string;
  key?: string;
  urls: string[];
}): { host: string; key: string; keyLocation: string; urlList: string[] } {
  const host = (opts.host || 'aiskimo.com').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const key = opts.key || INDEXNOW_KEY;
  return {
    host,
    key,
    keyLocation: `https://${host}${indexNowKeyPath(key)}`,
    urlList: opts.urls,
  };
}
