-- Сверка AN-06 «Движение аудитории»: GET /admin/users/flow (day, week, month, year).
-- Отток и возвраты восстанавливаются по сырым событиям так же, как в overview.sql.
-- Параметры и формат результата — как в overview.sql.
WITH params AS (
  SELECT $1::date AS from_d, $2::date AS to_d, $3::text AS tz, $4::date AS today, $5::int AS threshold
),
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
grans(gran) AS (VALUES ('day'), ('week'), ('month'), ('year')),
counted AS (
  SELECT g.gran, to_char(date_trunc(g.gran, l.date::timestamp), 'YYYY-MM-DD') AS bucket,
         COUNT(*) FILTER (WHERE l.type = 'registered') AS new,
         COUNT(*) FILTER (WHERE l.type = 'churned') AS churned,
         COUNT(*) FILTER (WHERE l.type = 'returned') AS returned
  FROM lifecycle l CROSS JOIN grans g CROSS JOIN params p
  WHERE l.date BETWEEN p.from_d AND p.to_d
  GROUP BY 1, 2
)
SELECT 'flow.' || gran || '.new.' || bucket AS check, new AS value FROM counted
UNION ALL SELECT 'flow.' || gran || '.churned.' || bucket, churned FROM counted
UNION ALL SELECT 'flow.' || gran || '.returned.' || bucket, returned FROM counted
UNION ALL SELECT 'flow.' || gran || '.net.' || bucket, new + returned - churned FROM counted;
