-- Сверка AN-06 «Когортное удержание»: GET /admin/retention (cohort week/month, mode classic/rolling).
-- Когорта — пользователи с регистрацией в периоде; удалённые остаются в размере когорты и после даты
-- удаления неактивны. День N «наступил», если reg + N < сегодня для каждого участника когорты;
-- иначе ячейка пустая (NULL), а не 0 %.
-- Параметры и формат результата — как в overview.sql; $5 не используется.
WITH params AS (
  SELECT $1::date AS from_d, $2::date AS to_d, $3::text AS tz, $4::date AS today, $5::int AS threshold
),
registered AS (
  SELECT DISTINCT ON (e.user_id) e.user_id, (e.occurred_at AT TIME ZONE p.tz)::date AS reg
  FROM events e, params p
  WHERE e.name = 'user_registered' AND e.user_id IS NOT NULL
  ORDER BY e.user_id, e.occurred_at
),
members AS (
  SELECT r.user_id, r.reg, (u.deleted_at AT TIME ZONE p.tz)::date AS deleted
  FROM registered r JOIN users u ON u.id = r.user_id, params p
  WHERE r.reg BETWEEN p.from_d AND p.to_d
),
active AS (
  SELECT DISTINCT e.user_id, (e.occurred_at AT TIME ZONE p.tz)::date AS d
  FROM events e, params p
  WHERE e.user_id IS NOT NULL AND e.source = 'server' AND e.name IN ('answer_submitted', 'lesson_completed')
),
cohorts(cohort) AS (VALUES ('week'), ('month')),
modes(mode) AS (VALUES ('classic'), ('rolling')),
days(n) AS (VALUES (1), (7), (14), (30), (60), (90)),
grid AS (
  SELECT c.cohort, mo.mode, dn.n, m.user_id, m.reg, m.deleted,
         to_char(date_trunc(c.cohort, m.reg::timestamp), 'YYYY-MM-DD') AS cohort_start,
         EXISTS (
           SELECT 1 FROM active a
           WHERE a.user_id = m.user_id
             AND CASE mo.mode WHEN 'classic' THEN a.d = m.reg + dn.n ELSE a.d >= m.reg + dn.n END
             AND (m.deleted IS NULL OR a.d < m.deleted)
         ) AS retained
  FROM members m CROSS JOIN cohorts c CROSS JOIN modes mo CROSS JOIN days dn
),
cells AS (
  SELECT g.cohort, g.mode, g.cohort_start, g.n, COUNT(*) AS size,
         BOOL_AND(g.reg + g.n < p.today) AS reached,
         COUNT(*) FILTER (WHERE g.retained) AS users
  FROM grid g, params p GROUP BY 1, 2, 3, 4
)
SELECT 'retention.' || cohort || '.' || mode || '.' || cohort_start || '.size' AS check, MAX(size) AS value
FROM cells GROUP BY cohort, mode, cohort_start
UNION ALL
SELECT 'retention.' || cohort || '.' || mode || '.' || cohort_start || '.d' || n || '.users',
       CASE WHEN reached THEN users END
FROM cells
UNION ALL
SELECT 'retention.' || cohort || '.' || mode || '.' || cohort_start || '.d' || n || '.pct',
       CASE WHEN reached THEN ROUND(100.0 * users / size, 1) END
FROM cells;
