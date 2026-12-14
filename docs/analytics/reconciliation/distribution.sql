-- Сверка AN-05 «Распределение»: GET /admin/activity/distribution (hour_of_day, day_of_week, heatmap)
-- для метрик active_users и lessons_completed. Среднее по дням периода: для часа суток — по всем
-- дням, для дня недели и ячейки тепловой карты — по числу таких дней недели в периоде.
-- Параметры и формат результата — как в overview.sql; $4 и $5 не используются.
WITH params AS (
  SELECT $1::date AS from_d, $2::date AS to_d, $3::text AS tz, $4::date AS today, $5::int AS threshold
),
learning AS (
  SELECT e.user_id, e.name, e.occurred_at AT TIME ZONE p.tz AS ts
  FROM events e, params p
  WHERE e.user_id IS NOT NULL AND e.source = 'server' AND e.name IN ('answer_submitted', 'lesson_completed')
    AND (e.occurred_at AT TIME ZONE p.tz)::date BETWEEN p.from_d AND p.to_d
),
days AS (
  SELECT d::date AS d, EXTRACT(ISODOW FROM d)::int AS dow
  FROM params p, generate_series(p.from_d, p.to_d, interval '1 day') AS d
),
dow_days AS (SELECT dow, COUNT(*) AS n FROM days GROUP BY dow),
-- Ячейка «локальный день × час» и «локальный день».
cells AS (
  SELECT ts::date AS d, EXTRACT(ISODOW FROM ts)::int AS dow, EXTRACT(HOUR FROM ts)::int AS hr,
         COUNT(DISTINCT user_id) AS active_users,
         COUNT(*) FILTER (WHERE name = 'lesson_completed') AS lessons_completed
  FROM learning GROUP BY 1, 2, 3
),
per_day AS (
  SELECT ts::date AS d, EXTRACT(ISODOW FROM ts)::int AS dow,
         COUNT(DISTINCT user_id) AS active_users,
         COUNT(*) FILTER (WHERE name = 'lesson_completed') AS lessons_completed
  FROM learning GROUP BY 1, 2
),
metrics(metric) AS (VALUES ('active_users'), ('lessons_completed')),
cell_values AS (
  SELECT m.metric, c.dow, c.hr,
         CASE m.metric WHEN 'active_users' THEN c.active_users ELSE c.lessons_completed END AS v
  FROM cells c CROSS JOIN metrics m
),
day_values AS (
  SELECT m.metric, x.dow,
         CASE m.metric WHEN 'active_users' THEN x.active_users ELSE x.lessons_completed END AS v
  FROM per_day x CROSS JOIN metrics m
)
SELECT 'distribution.' || metric || '.hour_of_day.' || hr AS check,
       ROUND(SUM(v)::numeric / (SELECT COUNT(*) FROM days), 2) AS value
FROM cell_values GROUP BY metric, hr
UNION ALL
SELECT 'distribution.' || v.metric || '.day_of_week.' || v.dow, ROUND(SUM(v.v)::numeric / MAX(dd.n), 2)
FROM day_values v JOIN dow_days dd USING (dow) GROUP BY v.metric, v.dow
UNION ALL
SELECT 'distribution.' || v.metric || '.heatmap.' || v.dow || '.' || v.hr, ROUND(SUM(v.v)::numeric / MAX(dd.n), 2)
FROM cell_values v JOIN dow_days dd USING (dow) GROUP BY v.metric, v.dow, v.hr;
