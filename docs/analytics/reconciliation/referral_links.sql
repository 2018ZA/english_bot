-- Сверка AN-07 «Статистика реферальной ссылки»: GET /admin/referral-links/{id}/stats для каждой ссылки.
-- Открытия — по событиям referral_open (отчёт читает referral_events); новые пользователи ссылки —
-- по referral_signup; переходы по неактивной ссылке — новые пользователи с referral_open без
-- referral_signup; онбординг и активация — по событиям onboarding_completed и lesson_completed.
-- Параметры и формат результата — как в overview.sql; $5 не используется.
WITH params AS (
  SELECT $1::date AS from_d, $2::date AS to_d, $3::text AS tz, $4::date AS today, $5::int AS threshold
),
opens AS (
  SELECT (e.props->>'link_id')::bigint AS link_id, e.user_id, (e.props->>'is_new')::boolean AS is_new,
         (e.occurred_at AT TIME ZONE p.tz)::date AS d
  FROM events e, params p
  WHERE e.name = 'referral_open' AND (e.occurred_at AT TIME ZONE p.tz)::date BETWEEN p.from_d AND p.to_d
),
registered AS (
  SELECT DISTINCT ON (e.user_id) e.user_id, (e.occurred_at AT TIME ZONE p.tz)::date AS reg
  FROM events e, params p
  WHERE e.name = 'user_registered' AND e.user_id IS NOT NULL
  ORDER BY e.user_id, e.occurred_at
),
signup AS (
  SELECT DISTINCT e.user_id, (e.props->>'link_id')::bigint AS link_id
  FROM events e WHERE e.name = 'referral_signup' AND e.user_id IS NOT NULL
),
members AS (
  SELECT s.link_id, r.user_id, r.reg, (u.deleted_at AT TIME ZONE p.tz)::date AS deleted
  FROM signup s JOIN registered r USING (user_id) JOIN users u ON u.id = r.user_id, params p
  WHERE r.reg BETWEEN p.from_d AND p.to_d
),
flags AS (
  SELECT m.*,
         EXISTS (SELECT 1 FROM events e WHERE e.user_id = m.user_id AND e.name = 'onboarding_completed') AS onboarded,
         EXISTS (SELECT 1 FROM events e WHERE e.user_id = m.user_id AND e.name = 'lesson_completed') AS activated,
         m.reg + 7 < p.today AS eligible,
         EXISTS (
           SELECT 1 FROM events e
           WHERE e.user_id = m.user_id AND e.source = 'server' AND e.name IN ('answer_submitted', 'lesson_completed')
             AND (e.occurred_at AT TIME ZONE p.tz)::date = m.reg + 7
             AND (m.deleted IS NULL OR m.reg + 7 < m.deleted)
         ) AS retained_d7
  FROM members m, params p
),
links AS (SELECT id AS link_id FROM referral_links),
per_link AS (
  SELECT l.link_id,
         (SELECT COUNT(*) FROM opens o WHERE o.link_id = l.link_id) AS opens,
         (SELECT COUNT(DISTINCT o.user_id) FROM opens o WHERE o.link_id = l.link_id) AS unique_users,
         (SELECT COUNT(*) FROM flags f WHERE f.link_id = l.link_id) AS new_users,
         (SELECT COUNT(DISTINCT o.user_id) FROM opens o
           WHERE o.link_id = l.link_id AND o.is_new AND NOT EXISTS (SELECT 1 FROM signup s WHERE s.user_id = o.user_id)
         ) AS new_users_inactive_link,
         (SELECT COUNT(*) FROM flags f WHERE f.link_id = l.link_id AND f.onboarded) AS onboarded,
         (SELECT COUNT(*) FROM flags f WHERE f.link_id = l.link_id AND f.activated) AS activated,
         (SELECT COUNT(*) FROM flags f WHERE f.link_id = l.link_id AND f.eligible) AS eligible,
         (SELECT COUNT(*) FROM flags f WHERE f.link_id = l.link_id AND f.eligible AND f.retained_d7) AS retained
  FROM links l
)
SELECT 'link.' || link_id || '.' || m.metric AS check, m.value
FROM per_link,
LATERAL (VALUES ('opens', opens::numeric), ('unique_users', unique_users), ('new_users', new_users),
                ('new_users_inactive_link', new_users_inactive_link), ('onboarded', onboarded),
                ('activated', activated),
                ('retention_d7', CASE WHEN eligible > 0 THEN ROUND(retained::numeric / eligible, 3) END),
                ('retained_d7', retained)) AS m(metric, value)
UNION ALL
SELECT 'link.' || link_id || '.daily.opens.' || d::text, COUNT(*) FROM opens GROUP BY link_id, d
UNION ALL
SELECT 'link.' || link_id || '.daily.new_users.' || reg::text, COUNT(*) FROM members GROUP BY link_id, reg;
