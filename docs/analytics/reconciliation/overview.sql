-- Сверка AN-04 «Дашборд»: GET /admin/overview.
-- Независимый расчёт по сырым данным: events и users, без user_activity_hourly и user_lifecycle_events.
-- Параметры: $1 from, $2 to (локальные даты отчёта), $3 пояс отчёта, $4 сегодня в поясе отчёта,
-- $5 порог оттока в днях. Результат: строки (check, value).
WITH params AS (
  SELECT $1::date AS from_d, $2::date AS to_d, $3::text AS tz, $4::date AS today, $5::int AS threshold
),
-- Учебное действие: ответ на задание или завершение урока (ТЗ, глоссарий «активный пользователь»).
learning AS (
  SELECT e.user_id, e.name, (e.occurred_at AT TIME ZONE p.tz)::date AS d
  FROM events e, params p
  WHERE e.user_id IS NOT NULL AND e.source = 'server' AND e.name IN ('answer_submitted', 'lesson_completed')
),
registered AS (
  SELECT DISTINCT ON (e.user_id) e.user_id, (e.occurred_at AT TIME ZONE p.tz)::date AS reg
  FROM events e, params p
  WHERE e.name = 'user_registered' AND e.user_id IS NOT NULL
  ORDER BY e.user_id, e.occurred_at
),
-- Отток (AN-03): день регистрации — первая активность; пауза дольше порога даёт churned через
-- порог после последней активности и returned в день возврата. Переходы датируются только
-- прошедшими днями и обрываются за день до удаления аккаунта.
history AS (
  SELECT r.user_id, r.reg, (u.deleted_at AT TIME ZONE p.tz)::date AS deleted,
         LEAST(p.today - 1, (u.deleted_at AT TIME ZONE p.tz)::date - 1) AS horizon
  FROM registered r JOIN users u ON u.id = r.user_id CROSS JOIN params p
),
active_days AS (
  SELECT h.user_id, h.reg AS d FROM history h WHERE h.reg <= h.horizon
  UNION
  SELECT l.user_id, l.d FROM learning l JOIN history h USING (user_id) WHERE l.d > h.reg AND l.d <= h.horizon
),
gaps AS (
  SELECT a.user_id, a.d, LEAD(a.d) OVER (PARTITION BY a.user_id ORDER BY a.d) AS next_d, h.horizon
  FROM active_days a JOIN history h USING (user_id)
),
transitions AS (
  SELECT g.user_id, 'churned' AS type, g.d + p.threshold AS date
  FROM gaps g, params p
  WHERE (g.next_d IS NULL AND g.d + p.threshold <= g.horizon) OR g.next_d - g.d > p.threshold
  UNION ALL
  SELECT g.user_id, 'returned', g.next_d FROM gaps g, params p WHERE g.next_d - g.d > p.threshold
),
lifecycle AS (
  SELECT user_id, 'registered' AS type, reg AS date FROM registered
  UNION ALL
  SELECT user_id, type, date FROM transitions
),
period_days AS (
  SELECT d::date AS d FROM params p, generate_series(p.from_d, p.to_d, interval '1 day') AS d
),
dau AS (
  SELECT pd.d, COUNT(DISTINCT l.user_id) AS n
  FROM period_days pd LEFT JOIN learning l ON l.d = pd.d
  GROUP BY pd.d
),
-- Сессия приложения: события с одним app_session_id; начало и конец — по app_open и клиентским
-- событиям, длительность — 30 с на каждый heartbeat, без них — от первого до последнего события.
session_events AS (
  SELECT e.app_session_id, MIN(e.occurred_at) AS started, MAX(e.occurred_at) AS last_at,
         COUNT(*) FILTER (WHERE e.name = 'session_heartbeat') AS beats
  FROM events e
  WHERE e.app_session_id IS NOT NULL AND (e.source = 'client' OR e.name = 'app_open')
  GROUP BY e.app_session_id
),
sessions AS (
  SELECT (s.started AT TIME ZONE p.tz)::date AS d,
         CASE WHEN s.beats > 0 THEN s.beats * 30
              ELSE GREATEST(0, EXTRACT(EPOCH FROM s.last_at - s.started))::int END AS duration_s
  FROM session_events s, params p
),
-- Активная база на начало from: зарегистрированы раньше, не удалены и не в оттоке.
base AS (
  SELECT COUNT(*) AS n
  FROM history h, params p
  WHERE h.reg < p.from_d
    AND (h.deleted IS NULL OR h.deleted >= p.from_d)
    AND COALESCE((SELECT t.type FROM transitions t WHERE t.user_id = h.user_id AND t.date < p.from_d
                  ORDER BY t.date DESC LIMIT 1), 'returned') = 'returned'
),
totals AS (
  SELECT
    (SELECT SUM(n) FROM dau) AS dau_sum,
    (SELECT COUNT(*) FROM period_days) AS days,
    (SELECT COUNT(DISTINCT user_id) FROM learning, params p WHERE d BETWEEN p.from_d AND p.to_d) AS active,
    (SELECT COUNT(*) FROM lifecycle, params p WHERE type = 'churned' AND date BETWEEN p.from_d AND p.to_d) AS churned,
    (SELECT COALESCE(SUM(duration_s), 0) FROM sessions, params p WHERE d BETWEEN p.from_d AND p.to_d) AS seconds
)
SELECT 'overview.dau_avg' AS check, ROUND(t.dau_sum::numeric / t.days, 1) AS value FROM totals t
UNION ALL
SELECT 'overview.wau', COUNT(DISTINCT user_id) FROM learning, params p WHERE d BETWEEN p.to_d - 6 AND p.to_d
UNION ALL
SELECT 'overview.mau', COUNT(DISTINCT user_id) FROM learning, params p WHERE d BETWEEN p.to_d - 29 AND p.to_d
UNION ALL
SELECT 'overview.' || CASE type WHEN 'registered' THEN 'new_users' ELSE type || '_users' END, COUNT(*)
FROM lifecycle, params p WHERE date BETWEEN p.from_d AND p.to_d GROUP BY type
UNION ALL
SELECT 'overview.churn_rate', CASE WHEN b.n > 0 THEN ROUND(t.churned::numeric / b.n, 4) END FROM totals t, base b
UNION ALL
SELECT 'overview.lessons_completed', COUNT(*) FROM learning, params p
WHERE name = 'lesson_completed' AND d BETWEEN p.from_d AND p.to_d
UNION ALL
SELECT 'overview.avg_time_per_user_s', CASE WHEN t.active > 0 THEN ROUND(t.seconds::numeric / t.active) END FROM totals t
UNION ALL
-- Блокировка бота: не больше одной на пользователя в день.
SELECT 'overview.bot_blocked_users', COUNT(*) FROM (
  SELECT DISTINCT e.user_id, (e.occurred_at AT TIME ZONE p.tz)::date AS d
  FROM events e, params p WHERE e.name = 'bot_blocked' AND e.user_id IS NOT NULL
) b, params p WHERE b.d BETWEEN p.from_d AND p.to_d
UNION ALL
SELECT 'overview.total_users', COUNT(*) FROM history h, params p
WHERE h.reg <= p.to_d AND (h.deleted IS NULL OR h.deleted > p.to_d)
UNION ALL
SELECT 'overview.dau_series.' || d::text, n FROM dau
UNION ALL
SELECT 'overview.flow_series.' || CASE type WHEN 'registered' THEN 'new' ELSE type END || '.' || date::text, COUNT(*)
FROM lifecycle, params p WHERE date BETWEEN p.from_d AND p.to_d GROUP BY type, date;
