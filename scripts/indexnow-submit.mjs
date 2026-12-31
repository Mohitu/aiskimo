#!/usr/bin/env node
/**
 * POST changed URLs to IndexNow.
 *
 *   node scripts/indexnow-submit.mjs https://aiskimo.com/l/botpress
 *   node scripts/indexnow-submit.mjs --file urls.txt
 *
 * Key: INDEXNOW_KEY env, else the committed constant in src/domain/listings/indexNow.ts
 */
import { readFileSync } from 'node:fs';

const INDEXNOW_KEY = 'd383958e13dbd51fab752a91598785c7';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

function key() {
  const fromEnv = process.env.INDEXNOW_KEY?.trim();
  if (fromEnv && /^[0-9a-f]{32}$/i.test(fromEnv)) return fromEnv.toLowerCase();
  return INDEXNOW_KEY;
}

function urlsFromArgs(argv) {
  const urls = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--file') {
      const file = argv[++i];
      if (!file) throw new Error('--file needs a path');
      for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) urls.push(trimmed);
      }
      continue;
    }
    if (arg.startsWith('http://') || arg.startsWith('https://')) urls.push(arg);
  }
  return [...new Set(urls)];
}

const urls = urlsFromArgs(process.argv.slice(2));
if (!urls.length) {
  console.error('Usage: node scripts/indexnow-submit.mjs <url> [url...] [--file urls.txt]');
  process.exit(1);
}

const k = key();
const host = process.env.INDEXNOW_HOST?.trim() || 'aiskimo.com';
const body = {
  host,
  key: k,
  keyLocation: `https://${host}/${k}.txt`,
  urlList: urls,
};

const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body),
});
const text = await res.text();
console.log(JSON.stringify({ status: res.status, keyLocation: body.keyLocation, urls: urls.length, body: text.slice(0, 200) }));
if (!res.ok && res.status !== 202) process.exit(1);
