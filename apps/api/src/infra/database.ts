import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient, types } from 'pg';
import * as schema from '../db/schema';

// bigint (int8) → number: все идентификаторы и счётчики заведомо < 2^53.
types.setTypeParser(types.builtins.INT8, (v) => Number(v));
// numeric → number (точность accuracy 4 знака, переполнение невозможно).
types.setTypeParser(types.builtins.NUMERIC, (v) => Number(v));
// date → строка YYYY-MM-DD без сдвига часового пояса.
types.setTypeParser(types.builtins.DATE, (v) => v);

export type Db = NodePgDatabase<typeof schema>;
export type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Любой исполнитель запросов: база или открытая транзакция. */
export type DbExecutor = Db | DbTx;

export const DB_POOL = Symbol('DB_POOL');
export const DB = Symbol('DB');

export function createPool(url: string, max: number): Pool {
  return new Pool({
    connectionString: url,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

export function createDb(pool: Pool): Db {
  return drizzle(pool, { schema });
}

export async function withClient<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}
