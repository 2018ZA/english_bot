import type { Pool, PoolClient } from 'pg';
import { type LifecycleEventType, lifecycleTransitions } from '../domain/analytics';
import { addDays } from '../domain/time';

const BATCH = 1000;

interface UserHistory {
  id: number;
  registered: string;
  deleted: string | null;
  active: string[] | null;
}

export interface LifecycleSyncResult {
  users: number;
  inserted: number;
  deleted: number;
}

/**
 * Приводит события churned/returned и users.lifecycle_state к истории активности (AN-03).
 * Ожидаемые события восстанавливаются по датам учебной активности в поясе отчёта; отсутствующие
 * добавляются, лишние удаляются. Повторный запуск в тот же день ничего не меняет.
 *
 * `singleTransaction` — режим churn_recompute: весь пересчёт атомарен (ТЗ AN-03).
 */
export async function syncLifecycle(
  pool: Pool,
  opts: { thresholdDays: number; timezone: string; today: string; singleTransaction: boolean },
): Promise<LifecycleSyncResult> {
  const total: LifecycleSyncResult = { users: 0, inserted: 0, deleted: 0 };
  const outer = opts.singleTransaction ? await pool.connect() : null;
  try {
    if (outer) await outer.query('BEGIN');
    let afterId = 0;
    for (;;) {
      const client = outer ?? (await pool.connect());
      try {
        if (!outer) await client.query('BEGIN');
        const histories = await loadHistories(client, opts.timezone, afterId);
        if (histories.length === 0) {
          if (!outer) await client.query('COMMIT');
          break;
        }
        const r = await syncBatch(client, histories, opts);
        total.users += histories.length;
        total.inserted += r.inserted;
        total.deleted += r.deleted;
        afterId = (histories[histories.length - 1] as UserHistory).id;
        if (!outer) await client.query('COMMIT');
      } catch (error) {
        if (!outer) await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        if (!outer) client.release();
      }
    }
    if (outer) await outer.query('COMMIT');
    return total;
  } catch (error) {
    if (outer) await outer.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    outer?.release();
  }
}

async function loadHistories(
  client: PoolClient,
  tz: string,
  afterId: number,
): Promise<UserHistory[]> {
  const { rows } = await client.query<UserHistory>(
    `SELECT u.id,
            COALESCE(r.date, (u.first_seen_at AT TIME ZONE $1)::date)::text AS registered,
            CASE WHEN u.deleted_at IS NULL THEN NULL ELSE (u.deleted_at AT TIME ZONE $1)::date::text END AS deleted,
            (SELECT array_agg(DISTINCT (h.hour_utc AT TIME ZONE $1)::date::text)
               FROM user_activity_hourly h WHERE h.user_id = u.id AND h.learning_events > 0) AS active
     FROM users u
     LEFT JOIN LATERAL (
       SELECT MIN(date) AS date FROM user_lifecycle_events WHERE user_id = u.id AND type = 'registered'
     ) r ON TRUE
     WHERE u.id > $2
     ORDER BY u.id
     LIMIT ${BATCH}
     FOR UPDATE OF u`,
    [tz, afterId],
  );
  return rows;
}

async function syncBatch(
  client: PoolClient,
  histories: UserHistory[],
  opts: { thresholdDays: number; today: string },
): Promise<{ inserted: number; deleted: number }> {
  const ids = histories.map((h) => h.id);
  const existing = await client.query<{
    id: number;
    user_id: number;
    type: LifecycleEventType;
    date: string;
  }>(
    `SELECT id, user_id, type, date::text AS date FROM user_lifecycle_events
     WHERE user_id = ANY($1) AND type IN ('churned', 'returned')`,
    [ids],
  );
  const existingByUser = new Map<number, Map<string, number>>();
  for (const e of existing.rows) {
    const m = existingByUser.get(e.user_id) ?? new Map<string, number>();
    m.set(`${e.type}:${e.date}`, e.id);
    existingByUser.set(e.user_id, m);
  }

  const toInsert: { userId: number; type: LifecycleEventType; date: string }[] = [];
  const toDelete: number[] = [];
  const states: { id: number; state: 'active' | 'churned' }[] = [];
  for (const h of histories) {
    // После удаления аккаунта переходы не порождаются: история обрывается днём до удаления.
    const horizon =
      h.deleted && addDays(h.deleted, -1) < opts.today ? addDays(h.deleted, -1) : opts.today;
    const active = (h.active ?? []).filter((d) => d <= horizon);
    const expected =
      horizon < h.registered
        ? []
        : lifecycleTransitions(h.registered, active, opts.thresholdDays, horizon);
    const have = new Map(existingByUser.get(h.id) ?? []);
    for (const e of expected) {
      const key = `${e.type}:${e.date}`;
      if (have.has(key)) have.delete(key);
      else toInsert.push({ userId: h.id, ...e });
    }
    toDelete.push(...have.values());
    if (!h.deleted) {
      const last = expected[expected.length - 1];
      states.push({ id: h.id, state: last?.type === 'churned' ? 'churned' : 'active' });
    }
  }

  if (toDelete.length > 0)
    await client.query('DELETE FROM user_lifecycle_events WHERE id = ANY($1)', [toDelete]);
  if (toInsert.length > 0) {
    await client.query(
      `INSERT INTO user_lifecycle_events (user_id, type, date)
       SELECT * FROM unnest($1::bigint[], $2::text[], $3::date[])
       ON CONFLICT (user_id, type, date) DO NOTHING`,
      [toInsert.map((e) => e.userId), toInsert.map((e) => e.type), toInsert.map((e) => e.date)],
    );
  }
  if (states.length > 0) {
    await client.query(
      `UPDATE users u SET lifecycle_state = s.state, updated_at = now()
       FROM unnest($1::bigint[], $2::text[]) AS s(id, state)
       WHERE u.id = s.id AND u.lifecycle_state <> s.state AND u.deleted_at IS NULL`,
      [states.map((s) => s.id), states.map((s) => s.state)],
    );
  }
  return { inserted: toInsert.length, deleted: toDelete.length };
}
