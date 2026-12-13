import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Pool, PoolClient } from 'pg';

/** Ключ advisory lock: два процесса не применяют миграции одновременно (INF-03). */
const LOCK_KEY = 728_431_001;

export interface MigrationFile {
  version: string;
  name: string;
  up: string;
  down: string | null;
  checksum: string;
}

export interface MigrationLog {
  (message: string): void;
}

const FILE_RE = /^(\d{4})_([a-z0-9_]+)\.sql$/;

export async function loadMigrations(dir: string): Promise<MigrationFile[]> {
  const files = await readdir(dir);
  const result: MigrationFile[] = [];
  for (const file of files.sort()) {
    const match = FILE_RE.exec(file);
    if (!match) continue;
    const [, version, name] = match as unknown as [string, string, string];
    const up = await readFile(path.join(dir, file), 'utf8');
    const downFile = path.join(dir, `${version}_${name}.down.sql`);
    const down = files.includes(path.basename(downFile)) ? await readFile(downFile, 'utf8') : null;
    result.push({
      version,
      name,
      up,
      down,
      checksum: createHash('sha256').update(up).digest('hex'),
    });
  }
  const versions = new Set<string>();
  for (const m of result) {
    if (versions.has(m.version)) throw new Error(`Дублируется версия миграции ${m.version}`);
    versions.add(m.version);
  }
  return result;
}

async function ensureTable(client: PoolClient): Promise<void> {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    name text NOT NULL,
    checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
}

async function withLock<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    try {
      await ensureTable(client);
      return await fn(client);
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}

async function applied(client: PoolClient): Promise<Map<string, string>> {
  const { rows } = await client.query<{ version: string; checksum: string }>(
    'SELECT version, checksum FROM schema_migrations ORDER BY version',
  );
  return new Map(rows.map((r) => [r.version, r.checksum]));
}

/** Применяет все неприменённые миграции; каждая — в своей транзакции. Возвращает применённые версии. */
export async function migrateUp(
  pool: Pool,
  dir: string,
  log: MigrationLog = () => {},
): Promise<string[]> {
  const migrations = await loadMigrations(dir);
  return withLock(pool, async (client) => {
    const done = await applied(client);
    const result: string[] = [];
    for (const m of migrations) {
      const existing = done.get(m.version);
      if (existing) {
        if (existing !== m.checksum) {
          throw new Error(
            `Миграция ${m.version}_${m.name} изменена после применения (checksum mismatch)`,
          );
        }
        continue;
      }
      log(`→ up ${m.version}_${m.name}`);
      await client.query('BEGIN');
      try {
        await client.query(m.up);
        await client.query(
          'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)',
          [m.version, m.name, m.checksum],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      result.push(`${m.version}_${m.name}`);
    }
    return result;
  });
}

/** Откатывает последние `steps` миграций. */
export async function migrateDown(
  pool: Pool,
  dir: string,
  steps = 1,
  log: MigrationLog = () => {},
): Promise<string[]> {
  const migrations = await loadMigrations(dir);
  const byVersion = new Map(migrations.map((m) => [m.version, m]));
  return withLock(pool, async (client) => {
    const done = [...(await applied(client)).keys()].reverse().slice(0, steps);
    const result: string[] = [];
    for (const version of done) {
      const m = byVersion.get(version);
      if (!m?.down) throw new Error(`Нет down-миграции для версии ${version}`);
      log(`← down ${m.version}_${m.name}`);
      await client.query('BEGIN');
      try {
        await client.query(m.down);
        await client.query('DELETE FROM schema_migrations WHERE version = $1', [version]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      result.push(`${m.version}_${m.name}`);
    }
    return result;
  });
}

export async function pendingMigrations(pool: Pool, dir: string): Promise<string[]> {
  const migrations = await loadMigrations(dir);
  return withLock(pool, async (client) => {
    const done = await applied(client);
    return migrations.filter((m) => !done.has(m.version)).map((m) => `${m.version}_${m.name}`);
  });
}

export const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');
