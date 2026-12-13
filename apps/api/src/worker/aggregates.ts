import type { Pool, PoolClient } from 'pg';

/** Сессия приложения закрывается, если 30 минут нет событий (AN-02). */
export const SESSION_IDLE_MS = 30 * 60 * 1000;
/** Каждый session_heartbeat — 30 секунд на переднем плане (FE-12, AN-02). */
export const HEARTBEAT_SECONDS = 30;

type Executor = Pool | PoolClient;

/**
 * Пересчитывает почасовые агрегаты в окне [from, to) по сырым событиям (AN-02).
 * Окно выравнивается по часам UTC; строки окна перезаписываются целиком, поэтому повторный
 * запуск идемпотентен, а поздно пришедшие события попадают в агрегат при следующем прогоне.
 */
export async function aggregateHourly(db: Executor, from: Date, to: Date): Promise<number> {
  const start = floorHour(from);
  const end = ceilHour(to);
  const { rowCount } = await db.query(
    `WITH agg AS (
       SELECT user_id,
              date_trunc('hour', occurred_at, 'UTC') AS hour_utc,
              COUNT(*)::int AS events_count,
              COUNT(*) FILTER (WHERE name IN ('answer_submitted', 'lesson_completed'))::int AS learning_events,
              COUNT(*) FILTER (WHERE name = 'lesson_completed')::int AS lessons_completed,
              LEAST(3600, $3::int * COUNT(*) FILTER (WHERE name = 'session_heartbeat'))::int AS foreground_seconds
       FROM events
       WHERE user_id IS NOT NULL AND occurred_at >= $1 AND occurred_at < $2
         AND (source = 'server' OR name = 'session_heartbeat')
       GROUP BY 1, 2
     ), cleared AS (
       -- Строки окна, для которых событий больше нет (например, удалённый аккаунт), обнуляются.
       UPDATE user_activity_hourly h
       SET events_count = 0, learning_events = 0, lessons_completed = 0, foreground_seconds = 0
       WHERE h.hour_utc >= $1 AND h.hour_utc < $2
         AND NOT EXISTS (SELECT 1 FROM agg WHERE agg.user_id = h.user_id AND agg.hour_utc = h.hour_utc)
         AND EXISTS (SELECT 1 FROM users u WHERE u.id = h.user_id AND u.deleted_at IS NULL)
     )
     INSERT INTO user_activity_hourly (user_id, hour_utc, events_count, learning_events, lessons_completed, foreground_seconds)
     SELECT user_id, hour_utc, events_count, learning_events, lessons_completed, foreground_seconds FROM agg
     ON CONFLICT (user_id, hour_utc) DO UPDATE SET
       events_count = EXCLUDED.events_count,
       learning_events = EXCLUDED.learning_events,
       lessons_completed = EXCLUDED.lessons_completed,
       foreground_seconds = EXCLUDED.foreground_seconds`,
    [start, end, HEARTBEAT_SECONDS],
  );
  return rowCount ?? 0;
}

/**
 * Закрывает сессии без событий 30 минут (AN-02). Длительность — по сумме foreground_seconds,
 * а при их отсутствии — по разнице первого и последнего события.
 */
export async function closeIdleSessions(db: Executor, now: Date): Promise<number> {
  const { rowCount } = await db.query(
    `WITH idle AS (
       SELECT s.app_session_id, s.started_at, s.last_event_at,
              (SELECT COUNT(*) FROM events e
                WHERE e.app_session_id = s.app_session_id AND e.name = 'session_heartbeat'
                  AND e.occurred_at >= s.started_at - interval '1 hour'
                  AND e.occurred_at <= s.last_event_at + interval '1 hour')::int AS beats
       FROM app_sessions s
       WHERE s.ended_at IS NULL AND s.last_event_at < $1
     )
     UPDATE app_sessions s SET
       ended_at = idle.last_event_at,
       foreground_seconds = idle.beats * $2::int,
       duration_s = CASE WHEN idle.beats > 0 THEN idle.beats * $2::int
                         ELSE GREATEST(0, EXTRACT(EPOCH FROM idle.last_event_at - idle.started_at))::int END
     FROM idle WHERE s.app_session_id = idle.app_session_id`,
    [new Date(now.getTime() - SESSION_IDLE_MS), HEARTBEAT_SECONDS],
  );
  return rowCount ?? 0;
}

/** Время последнего успешного прогона — data_updated_at в отчётах (AN-02). */
export async function markJobSuccess(
  db: Executor,
  name: string,
  at: Date,
  details: Record<string, unknown> = {},
) {
  await db.query(
    `INSERT INTO job_state (name, last_success_at, details) VALUES ($1, $2, $3)
     ON CONFLICT (name) DO UPDATE SET last_success_at = EXCLUDED.last_success_at, details = EXCLUDED.details`,
    [name, at, JSON.stringify(details)],
  );
}

export function floorHour(d: Date): Date {
  const out = new Date(d);
  out.setUTCMinutes(0, 0, 0);
  return out;
}

export function ceilHour(d: Date): Date {
  const floor = floorHour(d);
  return floor.getTime() === d.getTime() ? floor : new Date(floor.getTime() + 3600_000);
}
