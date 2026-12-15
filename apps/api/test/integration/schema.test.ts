import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../../src/db/schema';
import { MIGRATIONS_DIR, migrateDown, migrateUp, pendingMigrations } from '../../src/db/migrator';
import { TEST_ENV, resetDatabase } from './helpers';

describe('схема БД', () => {
  let pool: Pool;
  beforeAll(async () => {
    await resetDatabase();
    pool = new Pool({ connectionString: TEST_ENV.DATABASE_URL, max: 2 });
  });
  afterAll(async () => {
    await pool.end();
  });

  it('Drizzle-схема совпадает с миграциями (таблицы, колонки, nullability)', async () => {
    const { rows } = await pool.query<{
      table_name: string;
      column_name: string;
      is_nullable: 'YES' | 'NO';
    }>(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    const db = new Map<string, Map<string, boolean>>();
    for (const r of rows) {
      const t = db.get(r.table_name) ?? new Map<string, boolean>();
      t.set(r.column_name, r.is_nullable === 'NO');
      db.set(r.table_name, t);
    }
    const problems: string[] = [];
    for (const value of Object.values(schema)) {
      if (!(value instanceof PgTable)) continue;
      const cfg = getTableConfig(value);
      const actual = db.get(cfg.name);
      if (!actual) {
        problems.push(`нет таблицы ${cfg.name}`);
        continue;
      }
      for (const col of cfg.columns) {
        if (!actual.has(col.name)) problems.push(`${cfg.name}.${col.name}: нет в БД`);
        else if (actual.get(col.name) !== col.notNull)
          problems.push(`${cfg.name}.${col.name}: notNull ${col.notNull} ≠ БД`);
      }
      for (const name of actual.keys()) {
        if (!cfg.columns.some((c) => c.name === name))
          problems.push(`${cfg.name}.${name}: нет в Drizzle`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('миграции откатываются и применяются повторно', async () => {
    expect(await pendingMigrations(pool, MIGRATIONS_DIR)).toEqual([]);
    // Разделы новых типов не теряются молча: откат останавливается.
    await pool.query('TRUNCATE grammar_sections CASCADE');
    await pool.query(
      "INSERT INTO grammar_sections (type, title_ru, sort_order) VALUES ('passive', 'x', 9)",
    );
    await expect(migrateDown(pool, MIGRATIONS_DIR, 1)).rejects.toThrow(/Откат 0002 невозможен/);
    await pool.query("DELETE FROM grammar_sections WHERE type = 'passive'");
    expect(await migrateDown(pool, MIGRATIONS_DIR, 1)).toEqual(['0002_levels_sections']);
    await expect(
      pool.query(
        "INSERT INTO grammar_sections (type, title_ru, sort_order) VALUES ('passive', 'x', 9)",
      ),
    ).rejects.toThrow(/grammar_sections_type_check/);
    const reverted = await migrateDown(pool, MIGRATIONS_DIR, 1);
    expect(reverted).toEqual(['0001_init']);
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'schema_migrations'",
    );
    expect(rows[0].n).toBe(0);
    expect(await migrateUp(pool, MIGRATIONS_DIR)).toEqual(['0001_init', '0002_levels_sections']);
    await pool.query(
      "INSERT INTO grammar_sections (type, title_ru, sort_order) VALUES ('verb-patterns', 'x', 9)",
    );
    await expect(
      pool.query(
        "INSERT INTO grammar_sections (type, title_ru, sort_order) VALUES ('Bad Type', 'x', 9)",
      ),
    ).rejects.toThrow(/grammar_sections_type_check/);
    await pool.query("DELETE FROM grammar_sections WHERE type = 'verb-patterns'");
  });
});
