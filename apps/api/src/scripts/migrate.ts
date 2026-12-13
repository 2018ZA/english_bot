import 'reflect-metadata';
import { MIGRATIONS_DIR, migrateDown, migrateUp, pendingMigrations } from '../db/migrator';
import { createPool } from '../infra/database';

/** CLI миграций: `migrate up`, `migrate down [шагов]`, `migrate status`. */
async function main(): Promise<void> {
  const [command = 'up', arg] = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL не задан');
  const pool = createPool(url, 2);
  const log = (msg: string) => process.stdout.write(`${msg}\n`);
  try {
    if (command === 'up') {
      const applied = await migrateUp(pool, MIGRATIONS_DIR, log);
      log(applied.length ? `Применено: ${applied.join(', ')}` : 'Новых миграций нет');
    } else if (command === 'down') {
      const steps = Number(arg ?? 1);
      if (!Number.isInteger(steps) || steps < 1) throw new Error('Число шагов — целое ≥ 1');
      const reverted = await migrateDown(pool, MIGRATIONS_DIR, steps, log);
      log(`Откачено: ${reverted.join(', ') || 'ничего'}`);
    } else if (command === 'status') {
      const pending = await pendingMigrations(pool, MIGRATIONS_DIR);
      log(pending.length ? `Ожидают: ${pending.join(', ')}` : 'Схема актуальна');
    } else {
      throw new Error(`Неизвестная команда ${command}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
