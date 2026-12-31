/**
 * Local Trust Index preview: Postgres-backed SSR + /public assets.
 *   DATABASE_URL=… node scripts/preview-trust-ssr.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const port = Number(process.env.PORT || 8787);
const publicDir = path.join(root, 'public');

process.env.DATABASE_URL ||=
  'postgresql://aiskimo:aiskimo@127.0.0.1:5432/aiskimo?sslmode=disable';

// Compile-free: load via tsx register if available
async function loadTs(rel) {
  const abs = path.join(root, rel);
  try {
    return await import(pathToFileURL(abs).href);
  } catch {
    // fallback through tsx
    require('tsx/cjs/api').register();
    return require(abs);
  }
}

const { createPgSql } = await loadTs('src/db/pgClient.ts');
const repo = await loadTs('src/db/listingsRepo.ts');
const pages = await loadTs('src/ssr/pages.ts');

function contentType(file) {
  if (file.endsWith('.png')) return 'image/png';
  if (file.endsWith('.svg')) return 'image/svg+xml';
  if (file.endsWith('.txt')) return 'text/plain; charset=utf-8';
  if (file.endsWith('.xml')) return 'application/xml; charset=utf-8';
  if (file.endsWith('.css')) return 'text/css; charset=utf-8';
  if (file.endsWith('.js')) return 'text/javascript; charset=utf-8';
  return 'application/octet-stream';
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    const origin = `http://127.0.0.1:${port}`;
    const p = url.pathname;

    const staticPath = path.join(publicDir, p === '/' ? '' : p);
    if (p !== '/' && fs.existsSync(staticPath) && fs.statSync(staticPath).isFile()) {
      res.writeHead(200, { 'Content-Type': contentType(staticPath) });
      fs.createReadStream(staticPath).pipe(res);
      return;
    }

    const sql = createPgSql();
    try {
      if (p === '/' || p === '/index.html') {
        const listings = await repo.listPublished(sql, 500);
        const q = url.searchParams.get('q')?.trim().toLowerCase();
        const filtered = q
          ? listings.filter(
              (l) =>
                l.name.toLowerCase().includes(q) ||
                l.description.toLowerCase().includes(q) ||
                l.categories.some((c) => c.includes(q)),
            )
          : listings;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pages.renderHome(origin, filtered));
        return;
      }
      if (p === '/methodology') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pages.renderMethodology(origin));
        return;
      }
      if (p === '/privacy') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pages.renderPrivacy(origin));
        return;
      }
      if (p === '/submit') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pages.renderSubmit(origin));
        return;
      }
      const listingMatch = p.match(/^\/l\/([^/]+)$/);
      if (listingMatch) {
        const listing = await repo.getBySlug(sql, decodeURIComponent(listingMatch[1]));
        if (!listing) {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(pages.renderNotFound(origin, p));
          return;
        }
        const pool = await repo.listPublished(sql, 500);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pages.renderListing(origin, listing, pool));
        return;
      }
      const altMatch = p.match(/^\/alternatives\/([^/]+)$/);
      if (altMatch) {
        const listing = await repo.getBySlug(sql, decodeURIComponent(altMatch[1]));
        if (!listing) {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(pages.renderNotFound(origin, p));
          return;
        }
        const pool = await repo.listPublished(sql, 500);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pages.renderAlternatives(origin, listing, pool));
        return;
      }
      const catMatch = p.match(/^\/category\/([^/]+)$/);
      if (catMatch) {
        const category = decodeURIComponent(catMatch[1]);
        const listings = await repo.listByCategory(sql, category);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pages.renderCategory(origin, category, listings));
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pages.renderNotFound(origin, p));
    } finally {
      await sql.end();
    }
  } catch (err) {
    console.error(err);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(String(err));
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Trust Index preview http://127.0.0.1:${port} (DATABASE_URL set)`);
});
