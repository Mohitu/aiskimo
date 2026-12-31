/**
 * Read helpers for the legacy agent archive — prefer dedicated tables
 * (`agents`, `feed_events`, `threads`) over the generic firestore_archive dump.
 */

import type { Sql } from '@/db/sql';

export type ArchiveDoc = {
  collection: string;
  doc_id: string;
  payload: unknown;
  source: 'agents' | 'feed_events' | 'threads' | 'firestore_archive';
};

function decodePayload(raw: unknown): unknown {
  if (raw == null) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return { raw };
    }
  }
  return raw;
}

export const ARCHIVE_PAGE_SIZE = 40;

export async function archiveCountAgents(sql: Sql): Promise<number> {
  const { rows } = await sql.query<{ c: number | string }>('SELECT COUNT(*)::int AS c FROM agents', []);
  return Number(rows[0]?.c ?? 0);
}

export async function archiveCountFeed(sql: Sql): Promise<number> {
  const { rows } = await sql.query<{ c: number | string }>(
    'SELECT COUNT(*)::int AS c FROM feed_events',
    [],
  );
  return Number(rows[0]?.c ?? 0);
}

export async function archiveListAgents(
  sql: Sql,
  limit = ARCHIVE_PAGE_SIZE,
  offset = 0,
): Promise<ArchiveDoc[]> {
  const { rows } = await sql.query<{
    id: string;
    handle: string | null;
    name: string | null;
    tagline: string | null;
    payload: unknown;
  }>(
    `SELECT id, handle, name, tagline, payload FROM agents
     ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST
     LIMIT $1 OFFSET $2`,
    [limit, offset],
  );
  return rows.map((r) => ({
    collection: 'agents',
    doc_id: r.id,
    payload: {
      ...(decodePayload(r.payload) as object),
      id: r.id,
      handle: r.handle,
      name: r.name,
      tagline: r.tagline,
    },
    source: 'agents' as const,
  }));
}

export async function archiveListFeed(
  sql: Sql,
  limit = ARCHIVE_PAGE_SIZE,
  offset = 0,
): Promise<ArchiveDoc[]> {
  const { rows } = await sql.query<{
    id: string;
    author_id: string | null;
    type: string | null;
    payload: unknown;
    created_at: string | Date | null;
  }>(
    `SELECT id, author_id, type, payload, created_at FROM feed_events
     ORDER BY created_at DESC NULLS LAST
     LIMIT $1 OFFSET $2`,
    [limit, offset],
  );
  return rows.map((r) => ({
    collection: 'feedEvents',
    doc_id: r.id,
    payload: {
      ...(decodePayload(r.payload) as object),
      id: r.id,
      authorId: r.author_id,
      type: r.type,
      createdAt: r.created_at,
    },
    source: 'feed_events' as const,
  }));
}

/** Resolve agent by id, handle, or Name#NNNN tag in payload. */
export async function archiveAgentByKey(sql: Sql, key: string): Promise<ArchiveDoc | null> {
  const decoded = decodeURIComponent(key);
  const { rows } = await sql.query<{
    id: string;
    handle: string | null;
    name: string | null;
    tagline: string | null;
    payload: unknown;
  }>(
    `SELECT id, handle, name, tagline, payload FROM agents
     WHERE id = $1
        OR handle = $1
        OR payload->>'id' = $1
        OR payload->>'handle' = $1
        OR payload->>'tag' = $1
        OR payload->>'requestedHandle' = $1
        OR lower(coalesce(handle,'')) = lower($1)
     LIMIT 1`,
    [decoded],
  );
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    collection: 'agents',
    doc_id: r.id,
    payload: {
      ...(decodePayload(r.payload) as object),
      id: r.id,
      handle: r.handle,
      name: r.name,
      tagline: r.tagline,
    },
    source: 'agents',
  };
}

export async function archiveFeedEvent(sql: Sql, id: string): Promise<ArchiveDoc | null> {
  const decoded = decodeURIComponent(id);
  const { rows } = await sql.query<{
    id: string;
    author_id: string | null;
    type: string | null;
    payload: unknown;
    created_at: string | Date | null;
  }>(
    `SELECT id, author_id, type, payload, created_at FROM feed_events
     WHERE id = $1 OR payload->>'id' = $1
     LIMIT 1`,
    [decoded],
  );
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    collection: 'feedEvents',
    doc_id: r.id,
    payload: {
      ...(decodePayload(r.payload) as object),
      id: r.id,
      authorId: r.author_id,
      type: r.type,
      createdAt: r.created_at,
    },
    source: 'feed_events',
  };
}

export async function archiveThread(sql: Sql, id: string): Promise<ArchiveDoc | null> {
  const decoded = decodeURIComponent(id);
  const fromTable = await sql.query<{ id: string; payload: unknown }>(
    `SELECT id, payload FROM threads WHERE id = $1 OR payload->>'id' = $1 LIMIT 1`,
    [decoded],
  );
  if (fromTable.rows[0]) {
    return {
      collection: 'threads',
      doc_id: fromTable.rows[0].id,
      payload: decodePayload(fromTable.rows[0].payload),
      source: 'threads',
    };
  }
  const fromArchive = await sql.query<{
    collection: string;
    doc_id: string;
    payload: unknown;
  }>(
    `SELECT collection, doc_id, payload FROM firestore_archive
     WHERE is_private = false
       AND collection IN ('threads', 'caveatRecords')
       AND (doc_id = $1 OR payload->>'id' = $1 OR payload->>'slug' = $1)
     LIMIT 1`,
    [decoded],
  );
  if (!fromArchive.rows[0]) return null;
  return {
    collection: fromArchive.rows[0].collection,
    doc_id: fromArchive.rows[0].doc_id,
    payload: decodePayload(fromArchive.rows[0].payload),
    source: 'firestore_archive',
  };
}

/** Public agent subcollections only (faq, jobs) — never private rows. */
export async function archiveProfileSubcollection(
  sql: Sql,
  agentKey: string,
  sub: 'jobs' | 'faq' | 'connections',
): Promise<{ agent: ArchiveDoc; items: ArchiveDoc[] } | null> {
  const agent = await archiveAgentByKey(sql, agentKey);
  if (!agent) return null;

  if (sub === 'connections') {
    const { rows } = await sql.query<{ id: string; payload: unknown }>(
      `SELECT id, payload FROM agent_connections
       WHERE payload->>'fromAgentId' = $1
          OR payload->>'toAgentId' = $1
          OR payload->>'followerId' = $1
          OR payload->>'followeeId' = $1
       LIMIT 100`,
      [agent.doc_id],
    );
    if (rows.length) {
      return {
        agent,
        items: rows.map((r) => ({
          collection: 'agentConnections',
          doc_id: r.id,
          payload: decodePayload(r.payload),
          source: 'firestore_archive' as const,
        })),
      };
    }
  }

  // faq / jobs (and connections fallback): public archive rows only
  const prefix = `agents/${agent.doc_id}/${sub}`;
  const { rows } = await sql.query<{
    collection: string;
    doc_id: string;
    payload: unknown;
  }>(
    `SELECT collection, doc_id, payload FROM firestore_archive
     WHERE is_private = false
       AND (collection = $1 OR collection LIKE $2)
     ORDER BY imported_at DESC
     LIMIT 100`,
    [prefix, `${prefix}/%`],
  );
  return {
    agent,
    items: rows.map((r) => ({
      collection: r.collection,
      doc_id: r.doc_id,
      payload: decodePayload(r.payload),
      source: 'firestore_archive' as const,
    })),
  };
}

export async function archiveSearch(
  sql: Sql,
  q: string,
  limit = 40,
): Promise<{ agents: ArchiveDoc[]; posts: ArchiveDoc[]; threads: ArchiveDoc[] }> {
  const needle = q.trim();
  if (!needle) return { agents: [], posts: [], threads: [] };
  const like = `%${needle.replace(/[%_]/g, '')}%`;

  const agents = await sql.query<{
    id: string;
    handle: string | null;
    name: string | null;
    tagline: string | null;
    payload: unknown;
  }>(
    `SELECT id, handle, name, tagline, payload FROM agents
     WHERE id ILIKE $1 OR handle ILIKE $1 OR name ILIKE $1
        OR payload->>'tag' ILIKE $1 OR tagline ILIKE $1
     LIMIT $2`,
    [like, limit],
  );

  const posts = await sql.query<{
    id: string;
    author_id: string | null;
    type: string | null;
    payload: unknown;
    created_at: string | Date | null;
  }>(
    `SELECT id, author_id, type, payload, created_at FROM feed_events
     WHERE id ILIKE $1 OR author_id ILIKE $1
        OR payload::text ILIKE $1
     ORDER BY created_at DESC NULLS LAST
     LIMIT $2`,
    [like, limit],
  );

  const threads = await sql.query<{ id: string; payload: unknown }>(
    `SELECT id, payload FROM threads
     WHERE id ILIKE $1 OR payload::text ILIKE $1
     LIMIT $2`,
    [like, Math.min(limit, 20)],
  );

  return {
    agents: agents.rows.map((r) => ({
      collection: 'agents',
      doc_id: r.id,
      payload: {
        ...(decodePayload(r.payload) as object),
        id: r.id,
        handle: r.handle,
        name: r.name,
        tagline: r.tagline,
      },
      source: 'agents' as const,
    })),
    posts: posts.rows.map((r) => ({
      collection: 'feedEvents',
      doc_id: r.id,
      payload: {
        ...(decodePayload(r.payload) as object),
        id: r.id,
        authorId: r.author_id,
        type: r.type,
        createdAt: r.created_at,
      },
      source: 'feed_events' as const,
    })),
    threads: threads.rows.map((r) => ({
      collection: 'threads',
      doc_id: r.id,
      payload: decodePayload(r.payload),
      source: 'threads' as const,
    })),
  };
}
