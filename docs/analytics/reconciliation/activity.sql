-- Сверка AN-05 «Активность»: GET /admin/activity для всех метрик и гранулярностей.
-- Интервал — локальный час, день, ISO-неделя, месяц или год в поясе отчёта; метка — его начало
-- (крайние интервалы обрезаются периодом, но метка остаётся началом полного интервала).
-- Параметры и формат результата — как в overview.sql; $4 и $5 не используются.
WITH params AS (
  SELECT $1::date AS from_d, $2::date AS to_d, $3::text AS tz, $4::date AS today, $5::int AS threshold
),
grans(gran, fmt) AS (
  VALUES ('hour', 'YYYY-MM-DD"T"HH24:00'), ('day', 'YYYY-MM-DD'), ('week', 'YYYY-MM-DD'),
         ('month', 'YYYY-MM-DD'), ('year', 'YYYY-MM-DD')
),
learning AS (
  SELECT e.user_id, e.name, e.occurred_at AT TIME ZONE p.tz AS ts
  FROM events e, params p
  WHERE e.user_id IS NOT NULL AND e.source = 'server' AND e.name IN ('answer_submitted', 'lesson_completed')
    AND (e.occurred_at AT TIME ZONE p.tz)::date BETWEEN p.from_d AND p.to_d
),
session_events AS (
  SELECT e.app_session_id, MIN(e.occurred_at) AS started, MAX(e.occurred_at) AS last_at,
         COUNT(*) FILTER (WHERE e.name = 'session_heartbeat') AS beats
  FROM events e
  WHERE e.app_session_id IS NOT NULL AND (e.source = 'client' OR e.name = 'app_open')
  GROUP BY e.app_session_id
),
sessions AS (
  SELECT s.started AT TIME ZONE p.tz AS ts,
         CASE WHEN s.beats > 0 THEN s.beats * 30
              ELSE GREATEST(0, EXTRACT(EPOCH FROM s.last_at - s.started))::int END AS duration_s
  FROM session_events s, params p
  WHERE (s.started AT TIME ZONE p.tz)::date BETWEEN p.from_d AND p.to_d
),
active AS (
  SELECT g.gran, to_char(date_trunc(g.gran, l.ts), g.fmt) AS bucket,
         COUNT(DISTINCT l.user_id) AS users,
         COUNT(*) FILTER (WHERE l.name = 'lesson_completed') AS lessons
  FROM learning l CROSS JOIN grans g GROUP BY 1, 2
),
sess AS (
  SELECT g.gran, to_char(date_trunc(g.gran, s.ts), g.fmt) AS bucket,
         COUNT(*) AS n, SUM(s.duration_s) AS seconds
  FROM sessions s CROSS JOIN grans g GROUP BY 1, 2
),
days AS (
  SELECT d::date AS d FROM params p, generate_series(p.from_d, p.to_d, interval '1 day') AS d
)
SELECT 'activity.active_users.' || gran || '.' || bucket AS check, users AS value FROM active
UNION ALL
SELECT 'activity.lessons_completed.' || gran || '.' || bucket, lessons FROM active
UNION ALL
SELECT 'activity.sessions.' || gran || '.' || bucket, n FROM sess
UNION ALL
SELECT 'activity.avg_time_per_user_s.' || COALESCE(a.gran, s.gran) || '.' || COALESCE(a.bucket, s.bucket),
       COALESCE(ROUND(COALESCE(s.seconds, 0)::numeric / NULLIF(a.users, 0)), 0)
FROM active a FULL JOIN sess s ON s.gran = a.gran AND s.bucket = a.bucket
UNION ALL
-- Скользящие WAU и MAU: уникальные активные за 7 и 30 локальных дней, заканчивающихся днём d.
SELECT 'activity.' || w.metric || '.day.' || dd.d::text,
       (SELECT COUNT(DISTINCT e.user_id) FROM events e, params p
        WHERE e.user_id IS NOT NULL AND e.source = 'server' AND e.name IN ('answer_submitted', 'lesson_completed')
          AND (e.occurred_at AT TIME ZONE p.tz)::date BETWEEN dd.d - (w.days - 1) AND dd.d)
FROM days dd CROSS JOIN (VALUES ('wau_rolling', 7), ('mau_rolling', 30)) AS w(metric, days);
