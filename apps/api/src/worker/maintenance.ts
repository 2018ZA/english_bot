import { DateTime } from 'luxon';
import type { Pool } from 'pg';

/** Сколько месяцев вперёд держим готовые партиции events (AN-01). */
export const PARTITIONS_AHEAD = 2;

/**
 * Создаёт помесячные партиции events на текущий и следующие месяцы. Если в default-партиции
 * уже есть строки за месяц, PostgreSQL не даст создать партицию — такой месяц пропускается,
 * события остаются в default и учитываются отчётами.
 */
export async function ensureEventPartitions(
  pool: Pool,
  now: Date,
): Promise<{ created: string[]; skipped: string[] }> {
  const created: string[] = [];
  const skipped: string[] = [];
  const base = DateTime.fromJSDate(now, { zone: 'UTC' }).startOf('month');
  for (let i = 0; i <= PARTITIONS_AHEAD; i++) {
    const month = base.plus({ months: i }).toISODate() as string;
    try {
      await pool.query('SELECT ensure_events_partition($1::date)', [month]);
      created.push(month);
    } catch {
      skipped.push(month);
    }
  }
  return { created, skipped };
}

/** Просроченные попытки (старше 24 часов) переводятся в expired (BE-10). */
export async function expireAttempts(pool: Pool, now: Date): Promise<number> {
  const { rowCount } = await pool.query(
    `UPDATE lesson_attempts SET status = 'expired', updated_at = $1
     WHERE status = 'active' AND expires_at <= $1`,
    [now],
  );
  return rowCount ?? 0;
}
