import 'reflect-metadata';
import { MIGRATIONS_DIR, migrateUp } from '../db/migrator';
import { createPool } from '../infra/database';
import { DEFAULT_CONTENT_DIR, importDirectory } from './import-content';

/** Локальное окружение: миграции и весь контент из каталога content/ (идемпотентно). */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL не задан');
  const log = (m: string) => process.stdout.write(`${m}\n`);
  const pool = createPool(url, 2);
  try {
    await migrateUp(pool, MIGRATIONS_DIR, log);
  } finally {
    await pool.end();
  }
  const ok = await importDirectory(url, { dir: DEFAULT_CONTENT_DIR, apply: true }, log);
  if (!ok) process.exit(1);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
