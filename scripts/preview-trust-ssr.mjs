/**
 * Local Trust Index preview: Postgres-backed SSR + /public assets.
 *   DATABASE_URL=… node scripts/preview-trust-ssr.mjs
 *
 * Important: render bodies fully before writeHead so a render crash never
 * leaves the client with 200 headers and a truncated body.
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

async function loadTs(rel) {
  const abs = path.join(root, rel);
  try {
    return await import(pathToFileURL(abs).href);
  } catch {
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
  if (file.endsWith('.woff2')) return 'font/woff2';
  if (file.endsWith('.woff')) return 'font/woff';
  return 'application/octet-stream';
}

function send(res, status, headers, body) {
  res.writeHead(status, headers);
  res.end(body);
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
      let status = 200;
      let body = '';
      let type = 'text/html; charset=utf-8';

      if (p === '/api/trust/listings.json') {
        const q = url.searchParams.get('q') || '';
        const listings = q
          ? await repo.searchPublished(sql, q, 500)
          : await repo.listPublished(sql, 5000);
        body = JSON.stringify({
          product: 'AIskimo',
          count: listings.length,
          listings,
        });
        type = 'application/json; charset=utf-8';
        send(res, 200, { 'Content-Type': type }, body);
        return;
      }

      if (p === '/sitemap.xml') {
        const { renderSitemapIndex } = await loadTs('src/domain/listings/sitemap.ts');
        const listings = await repo.listPublished(sql, 5000);
        send(
          res,
          200,
          { 'Content-Type': 'application/xml; charset=utf-8' },
          renderSitemapIndex(origin, listings),
        );
        return;
      }

      const { indexNowKey, isIndexNowKeyPath } = await loadTs('src/domain/listings/indexNow.ts');
      if (isIndexNowKeyPath(p, indexNowKey(process.env.INDEXNOW_KEY))) {
        const key = indexNowKey(process.env.INDEXNOW_KEY);
        send(
          res,
          200,
          { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
          `${key}\n`,
        );
        return;
      }

      if (p === '/llms.txt' || p === '/llms-full.txt') {
        const { renderLlmsTxt, renderLlmsFullTxt } = await loadTs('src/domain/listings/llmsTxt.ts');
        const listings = await repo.listPublished(sql, 2000);
        const text =
          p === '/llms-full.txt' ? renderLlmsFullTxt(origin, listings) : renderLlmsTxt(origin, listings);
        send(res, 200, { 'Content-Type': 'text/plain; charset=utf-8' }, text);
        return;
      }

      const badgeMatch = p.match(/^\/badge\/([^/]+)\.svg$/);
      if (badgeMatch) {
        const listing = await repo.getBySlug(sql, decodeURIComponent(badgeMatch[1]));
        const svg = pages.renderListingBadgeSvg(listing, origin);
        send(
          res,
          200,
          {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
          },
          svg,
        );
        return;
      }

      if (p === '/' || p === '/index.html') {
        const q = url.searchParams.get('q')?.trim() || '';
        const listings = q
          ? await repo.searchPublished(sql, q, 200)
          : await repo.listPublished(sql, 500);
        body = pages.renderHome(origin, listings, { query: q, noindex: Boolean(q) });
      } else if (p === '/methodology') {
        body = pages.renderMethodology(origin);
      } else if (p === '/privacy') {
        body = pages.renderPrivacy(origin);
      } else       if (p === '/submit') {
        body = pages.renderSubmit(origin);
      } else if (p === '/mcp') {
        body = pages.renderMcp(origin);
      } else if (p === '/terms') {
        body = pages.renderTerms(origin);
      } else if (p === '/about') {
        body = pages.renderAbout(origin);
      } else if (p === '/archive') {
        body = pages.renderArchive(origin);
      } else {
        const { parseIsSafePath, parseComparePath, parseCategoryPermissionsPath, parsePermissionTagPath } =
          await loadTs('src/domain/listings/scalePages.ts');
        const isSafeSlug = parseIsSafePath(p);
        const compareSlugs = parseComparePath(p);
        const catPerm = parseCategoryPermissionsPath(p);
        const permTag = parsePermissionTagPath(p);
        const listingMatch = p.match(/^\/l\/([^/]+)$/);
        if (isSafeSlug) {
          const listing = await repo.getBySlug(sql, isSafeSlug);
          if (!listing || listing.status !== 'published') {
            status = 404;
            body = pages.renderNotFound(origin, p);
          } else {
            const pool = await repo.listPublished(sql, 500);
            body = pages.renderIsSafePage(origin, listing, pool);
          }
        } else if (compareSlugs) {
          const left = await repo.getBySlug(sql, compareSlugs.a);
          const right = await repo.getBySlug(sql, compareSlugs.b);
          if (!left || !right || left.status !== 'published' || right.status !== 'published') {
            status = 404;
            body = pages.renderNotFound(origin, p);
          } else {
            const pool = await repo.listPublished(sql, 500);
            body = pages.renderComparePage(origin, left, right, pool);
          }
        } else if (permTag) {
          const pool = await repo.listPublished(sql, null);
          body = pages.renderPermissionTagPage(origin, permTag.tag, pool, {
            page: permTag.page,
          });
        } else if (catPerm) {
          const pool = await repo.listPublished(sql, null);
          body = pages.renderCategoryPermissionsPage(origin, catPerm.category, pool, {
            page: catPerm.page,
          });
        } else if (listingMatch) {
          const listing = await repo.getBySlug(sql, decodeURIComponent(listingMatch[1]));
          if (!listing || listing.status !== 'published') {
            status = 404;
            body = pages.renderNotFound(origin, p);
          } else {
            const pool = await repo.listPublished(sql, 500);
            body = pages.renderListing(origin, listing, pool);
          }
        } else {
          const altMatch = p.match(/^\/alternatives\/([^/]+)$/);
          if (altMatch) {
            const listing = await repo.getBySlug(sql, decodeURIComponent(altMatch[1]));
            if (!listing || listing.status !== 'published') {
              status = 404;
              body = pages.renderNotFound(origin, p);
            } else {
              const pool = await repo.listPublished(sql, 500);
              body = pages.renderAlternatives(origin, listing, pool);
            }
          } else {
            const catMatch = p.match(/^\/category\/([^/]+)$/);
            if (catMatch) {
              const category = decodeURIComponent(catMatch[1]);
              const listings = await repo.listByCategory(sql, category);
              if (listings.length === 0) status = 404;
              body = pages.renderCategory(origin, category, listings, {
                noindex: listings.length === 0,
              });
            } else {
              status = 404;
              body = pages.renderNotFound(origin, p);
            }
          }
        }
      }

      // Body is fully rendered before headers — never writeHead earlier.
      send(res, status, { 'Content-Type': type }, body);
    } finally {
      await sql.end();
    }
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      send(res, 500, { 'Content-Type': 'text/plain; charset=utf-8' }, String(err));
    } else {
      res.end();
    }
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Trust Index preview http://127.0.0.1:${port} (DATABASE_URL set)`);
});
