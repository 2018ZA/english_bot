-- Сверка AN-06 «Источники»: GET /admin/users/sources.
-- Новые пользователи периода — по событию user_registered; источник — из users.acquisition_source,
-- ссылка — по событию referral_signup (пишется только при регистрации по активной ссылке).
-- Параметры и формат результата — как в overview.sql; $4 и $5 не используются.
WITH params AS (
  SELECT $1::date AS from_d, $2::date AS to_d, $3::text AS tz, $4::date AS today, $5::int AS threshold
),
registered AS (
  SELECT DISTINCT ON (e.user_id) e.user_id, (e.occurred_at AT TIME ZONE p.tz)::date AS reg
  FROM events e, params p
  WHERE e.name = 'user_registered' AND e.user_id IS NOT NULL
  ORDER BY e.user_id, e.occurred_at
),
new_users AS (
  SELECT r.user_id, u.acquisition_source
  FROM registered r JOIN users u ON u.id = r.user_id, params p
  WHERE r.reg BETWEEN p.from_d AND p.to_d
),
signup AS (
  SELECT DISTINCT e.user_id, (e.props->>'link_id')::bigint AS link_id
  FROM events e WHERE e.name = 'referral_signup' AND e.user_id IS NOT NULL
),
links AS (
  SELECT s.link_id, COUNT(*) AS users
  FROM new_users n JOIN signup s USING (user_id)
  GROUP BY s.link_id ORDER BY users DESC, s.link_id LIMIT 10
)
SELECT 'sources.total_new' AS check, COUNT(*) AS value FROM new_users
UNION ALL
SELECT 'sources.by_source.' || acquisition_source, COUNT(*) FROM new_users GROUP BY acquisition_source
UNION ALL
SELECT 'sources.top_links.' || link_id, users FROM links;
