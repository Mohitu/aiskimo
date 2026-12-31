import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

type MigrationModule = {
  sslConfig: (url: string, env?: Record<string, string | undefined>) =>
    | false
    | { rejectUnauthorized: boolean; servername?: string; ca?: string };
  stripTlsParams: (url: string) => string;
};

const load = async (): Promise<MigrationModule> =>
  import(pathToFileURL(path.resolve('db/migrate.mjs')).href);

const require = createRequire(path.resolve('package.json'));

function effective(mod: MigrationModule, url: string, env: Record<string, string>) {
  const CP = require('pg/lib/connection-parameters');
  const saved = process.env.PGHOST;
  if (env.PGHOST) process.env.PGHOST = env.PGHOST;
  else delete process.env.PGHOST;
  try {
    const c = new CP({
      connectionString: mod.stripTlsParams(url),
      ssl: mod.sslConfig(url, env),
    });
    return { host: c.host as string, database: c.database as string, ssl: c.ssl };
  } finally {
    if (saved === undefined) delete process.env.PGHOST;
    else process.env.PGHOST = saved;
  }
}

describe('migration database connections', () => {
  it.each([
    ['postgresql:///db?host=/var/run/postgresql', '/var/run/postgresql', {}],
    ['postgresql://user@/db?host=/tmp', '/tmp', {}],
    ['postgresql://user:pass@/db?host=%2Fvar%2Frun%2Fpostgresql&sslmode=require', '/var/run/postgresql', {}],
    ['postgresql:///db', '/var/run/postgresql', { PGHOST: '/var/run/postgresql' }],
    ['postgresql://user@/db', '/var/run/postgresql', { PGHOST: '/var/run/postgresql' }],
  ] as [string, string, Record<string, string>][])(
    'connects without TLS to Unix socket %s',
    async (url, host, env) => {
      const mod = await load();
      expect(effective(mod, url, env)).toEqual({ host, database: 'db', ssl: false });
    },
  );

  it('uses no TLS for a socket URL with an empty host and no PGHOST', async () => {
    const mod = await load();
    expect(mod.sslConfig('postgresql:///db', {})).toBe(false);
  });

  it('always verifies TLS for db.hexdiv.com', async () => {
    const mod = await load();
    const url = 'postgresql://user:pass@db.hexdiv.com:6432/db?sslmode=require';
    expect(effective(mod, url, { PGHOST: '/var/run/postgresql' })).toEqual({
      host: 'db.hexdiv.com',
      database: 'db',
      ssl: { rejectUnauthorized: true, servername: 'db.hexdiv.com' },
    });
    for (const mode of ['prefer', 'require', 'verify-ca', 'verify-full', 'no-verify']) {
      expect(mod.sslConfig(`postgresql://db.hexdiv.com:6432/db?sslmode=${mode}`, {})).toEqual({
        rejectUnauthorized: true,
        servername: 'db.hexdiv.com',
      });
    }
    expect(mod.sslConfig('postgresql:///db', { PGHOST: 'db.hexdiv.com' })).toEqual({
      rejectUnauthorized: true,
      servername: 'db.hexdiv.com',
    });
    expect(() =>
      mod.sslConfig('postgresql://db.hexdiv.com:6432/db?sslmode=disable', {}),
    ).toThrow(/only allowed for a local database/);
  });

  it('allows localhost to disable TLS explicitly and otherwise verifies it', async () => {
    const mod = await load();
    expect(
      effective(mod, 'postgresql://aiskimo:aiskimo@127.0.0.1:5432/aiskimo?sslmode=disable', {}),
    ).toEqual({ host: '127.0.0.1', database: 'aiskimo', ssl: false });
    expect(mod.sslConfig('postgresql://localhost/db?sslmode=disable', {})).toBe(false);
    expect(mod.sslConfig('postgresql://localhost/db', {})).toEqual({ rejectUnauthorized: true });
    expect(mod.sslConfig('postgresql://[::1]:5432/db?sslmode=disable', {})).toBe(false);
  });

  it('removes TLS parameters without changing socket connection strings', async () => {
    const mod = await load();
    expect(
      mod.stripTlsParams(
        'postgresql://user@/db?host=/var/run/postgresql&sslmode=require&application_name=migrate',
      ),
    ).toBe('postgresql://user@/db?host=/var/run/postgresql&application_name=migrate');
    expect(mod.stripTlsParams('postgresql://db.hexdiv.com/db?sslmode=require')).toBe(
      'postgresql://db.hexdiv.com/db',
    );
    expect(
      mod.sslConfig('postgresql://db.hexdiv.com/db?sslmode=x&ssl=no-verify', {}),
    ).toEqual({ rejectUnauthorized: true, servername: 'db.hexdiv.com' });
  });

  it('rejects unparseable connection strings without exposing them', async () => {
    const mod = await load();
    expect(() => mod.sslConfig('postgresql://user:secret@[bad/db', {})).toThrow(
      'DATABASE_URL could not be parsed as a Postgres connection string.',
    );
  });
});
