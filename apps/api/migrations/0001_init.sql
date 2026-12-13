-- 0001_init: схема MVP (ТЗ раздел 8, декомпозиция BE-02, AN-01…AN-03).
-- Все даты-время — timestamptz в UTC. Telegram ID хранится только в users (ТЗ 10.1).

CREATE TABLE referral_links (
  id          bigserial PRIMARY KEY,
  code        text NOT NULL UNIQUE CHECK (code ~ '^[A-Za-z0-9_-]{8,12}$'),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  channel     text NOT NULL CHECK (channel IN ('telegram_channel', 'blogger', 'ads', 'other')),
  comment     text CHECK (char_length(comment) <= 500),
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  expires_at  timestamptz,
  created_by  bigint,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id                       bigserial PRIMARY KEY,
  telegram_id              bigint UNIQUE,
  nickname                 text,
  avatar_seed              text,
  role                     text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'content_manager')),
  level                    text NOT NULL DEFAULT 'A1' CHECK (level IN ('A1', 'A2', 'B1', 'B2')),
  goal                     text CHECK (goal IN ('travel', 'work', 'study', 'self')),
  daily_goal_min           smallint NOT NULL DEFAULT 10 CHECK (daily_goal_min IN (5, 10, 15)),
  timezone                 text NOT NULL DEFAULT 'Europe/Moscow',
  reminder_time            text,
  reminders_enabled        boolean NOT NULL DEFAULT false,
  leaderboard_visible      boolean NOT NULL DEFAULT true,
  acquisition_source       text NOT NULL DEFAULT 'organic'
                           CHECK (acquisition_source IN ('organic', 'referral', 'organic_inactive_link')),
  referral_link_id         bigint REFERENCES referral_links (id),
  onboarding_completed_at  timestamptz,
  xp_total                 integer NOT NULL DEFAULT 0,
  current_streak           integer NOT NULL DEFAULT 0,
  best_streak              integer NOT NULL DEFAULT 0,
  last_streak_date         date,
  lifecycle_state          text NOT NULL DEFAULT 'active' CHECK (lifecycle_state IN ('active', 'churned', 'deleted')),
  is_blocked               boolean NOT NULL DEFAULT false,
  bot_blocked              boolean NOT NULL DEFAULT false,
  first_seen_at            timestamptz NOT NULL DEFAULT now(),
  last_active_at           timestamptz,
  deleted_at               timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_nickname_lower_uq ON users (lower(nickname)) WHERE nickname IS NOT NULL;
CREATE INDEX users_referral_link_idx ON users (referral_link_id) WHERE referral_link_id IS NOT NULL;
CREATE INDEX users_first_seen_idx ON users (first_seen_at);
ALTER TABLE referral_links ADD CONSTRAINT referral_links_created_by_fk FOREIGN KEY (created_by) REFERENCES users (id);

-- --- Контент ------------------------------------------------------------------------------------

CREATE TABLE topics (
  id              bigserial PRIMARY KEY,
  slug            text NOT NULL UNIQUE,
  title_ru        text NOT NULL,
  description_ru  text NOT NULL DEFAULT '',
  icon            text NOT NULL DEFAULT '',
  level           text NOT NULL CHECK (level IN ('A1', 'A2', 'B1', 'B2')),
  sort_order      integer NOT NULL DEFAULT 0,
  is_published    boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE words (
  id               bigserial PRIMARY KEY,
  key              text NOT NULL UNIQUE,
  text_en          text NOT NULL,
  ipa              text NOT NULL,
  translations_ru  text[] NOT NULL,
  part_of_speech   text NOT NULL,
  level            text NOT NULL CHECK (level IN ('A1', 'A2', 'B1', 'B2')),
  frequency_rank   integer NOT NULL,
  audio_url        text,
  image_url        text,
  source_name      text NOT NULL,
  license          text NOT NULL,
  author           text,
  source_url       text NOT NULL,
  is_published     boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX words_pos_level_idx ON words (part_of_speech, level);

CREATE TABLE word_examples (
  id           bigserial PRIMARY KEY,
  word_id      bigint NOT NULL REFERENCES words (id) ON DELETE CASCADE,
  text_en      text NOT NULL,
  text_ru      text NOT NULL,
  audio_url    text,
  source_name  text NOT NULL,
  license      text NOT NULL,
  author       text,
  source_url   text NOT NULL,
  sort_order   integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (word_id, sort_order)
);

CREATE TABLE topic_words (
  topic_id    bigint NOT NULL REFERENCES topics (id) ON DELETE CASCADE,
  word_id     bigint NOT NULL REFERENCES words (id),
  sort_order  integer NOT NULL,
  PRIMARY KEY (topic_id, word_id)
);
CREATE INDEX topic_words_word_idx ON topic_words (word_id);

CREATE TABLE grammar_sections (
  id             bigserial PRIMARY KEY,
  type           text NOT NULL UNIQUE CHECK (type IN ('tenses', 'modals')),
  title_ru       text NOT NULL,
  sort_order     integer NOT NULL,
  cheatsheet_md  text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE grammar_lessons (
  id             bigserial PRIMARY KEY,
  section_id     bigint NOT NULL REFERENCES grammar_sections (id),
  slug           text NOT NULL UNIQUE,
  title          text NOT NULL,
  theory_md      text NOT NULL,
  level          text NOT NULL CHECK (level IN ('A1', 'A2', 'B1', 'B2')),
  sort_order     integer NOT NULL,
  is_comparison  boolean NOT NULL DEFAULT false,
  is_published   boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE exercises (
  id            bigserial PRIMARY KEY,
  key           text NOT NULL UNIQUE,
  lesson_id     bigint REFERENCES grammar_lessons (id),
  purpose       text NOT NULL CHECK (purpose IN ('lesson', 'placement')),
  level         text CHECK (level IN ('A1', 'A2', 'B1', 'B2')),
  type          text NOT NULL,
  prompt        text NOT NULL,
  options       jsonb NOT NULL,
  answers       jsonb NOT NULL,
  explanation   text NOT NULL,
  rule_anchor   text,
  is_published  boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exercises_lesson_idx ON exercises (lesson_id) WHERE lesson_id IS NOT NULL;
CREATE INDEX exercises_placement_idx ON exercises (level) WHERE purpose = 'placement';

-- --- Прогресс ------------------------------------------------------------------------------------

CREATE TABLE user_words (
  user_id            bigint NOT NULL REFERENCES users (id),
  word_id            bigint NOT NULL REFERENCES words (id),
  status             text NOT NULL CHECK (status IN ('learning', 'learned')),
  fsrs_state         smallint NOT NULL,
  stability          double precision NOT NULL,
  difficulty         double precision NOT NULL,
  reps               integer NOT NULL DEFAULT 0,
  lapses             integer NOT NULL DEFAULT 0,
  learning_steps     integer NOT NULL DEFAULT 0,
  scheduled_days     integer NOT NULL DEFAULT 0,
  due_at             timestamptz NOT NULL,
  correct_streak     integer NOT NULL DEFAULT 0,
  last_correct_date  date,
  last_reviewed_at   timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, word_id)
);
CREATE INDEX user_words_due_idx ON user_words (user_id, due_at);

CREATE TABLE user_grammar_progress (
  user_id        bigint NOT NULL REFERENCES users (id),
  lesson_id      bigint NOT NULL REFERENCES grammar_lessons (id),
  status         text NOT NULL CHECK (status IN ('failed', 'passed')),
  best_accuracy  numeric(5, 4) NOT NULL,
  attempts       integer NOT NULL DEFAULT 0,
  passed_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE lesson_attempts (
  id           bigserial PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users (id),
  kind         text NOT NULL CHECK (kind IN ('words', 'review', 'grammar', 'grammar_review')),
  topic_id     bigint REFERENCES topics (id),
  lesson_id    bigint REFERENCES grammar_lessons (id),
  section_id   bigint REFERENCES grammar_sections (id),
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished', 'expired')),
  started_at   timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL,
  finished_at  timestamptz,
  correct      integer,
  total        integer,
  xp_earned    integer,
  passed       boolean,
  result       jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_attempts_user_status_idx ON lesson_attempts (user_id, status);
-- Не более одной активной попытки на пользователя (BE-10).
CREATE UNIQUE INDEX lesson_attempts_one_active_uq ON lesson_attempts (user_id) WHERE status = 'active';

CREATE TABLE attempt_items (
  id               bigserial PRIMARY KEY,
  attempt_id       bigint NOT NULL REFERENCES lesson_attempts (id) ON DELETE CASCADE,
  position         integer NOT NULL,
  type             text NOT NULL,
  word_id          bigint REFERENCES words (id),
  exercise_id      bigint REFERENCES exercises (id),
  payload          jsonb NOT NULL,
  correct_answers  jsonb NOT NULL,
  explanation      text,
  rule_anchor      text,
  is_retry         boolean NOT NULL DEFAULT false,
  block            smallint,
  retry_of         bigint REFERENCES attempt_items (id) ON DELETE CASCADE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, position)
);

CREATE TABLE answers (
  id               bigserial PRIMARY KEY,
  attempt_id       bigint NOT NULL REFERENCES lesson_attempts (id) ON DELETE CASCADE,
  attempt_item_id  bigint NOT NULL UNIQUE REFERENCES attempt_items (id) ON DELETE CASCADE,
  answer           text NOT NULL,
  is_correct       boolean NOT NULL,
  with_typo        boolean NOT NULL DEFAULT false,
  time_ms          integer NOT NULL,
  xp_eligible      boolean NOT NULL,
  answered_at      timestamptz NOT NULL
);
CREATE INDEX answers_attempt_idx ON answers (attempt_id);

CREATE TABLE xp_ledger (
  id          bigserial PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id),
  amount      integer NOT NULL,
  reason      text NOT NULL CHECK (reason IN ('answers', 'lesson_bonus')),
  attempt_id  bigint REFERENCES lesson_attempts (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX xp_ledger_user_created_idx ON xp_ledger (user_id, created_at);
CREATE INDEX xp_ledger_created_idx ON xp_ledger (created_at);

CREATE TABLE review_logs (
  id              bigserial PRIMARY KEY,
  user_id         bigint NOT NULL REFERENCES users (id),
  word_id         bigint NOT NULL REFERENCES words (id),
  attempt_id      bigint REFERENCES lesson_attempts (id),
  rating          text NOT NULL CHECK (rating IN ('again', 'hard', 'good', 'easy')),
  state_before    smallint NOT NULL,
  elapsed_days    integer NOT NULL,
  scheduled_days  integer NOT NULL,
  reviewed_at     timestamptz NOT NULL
);
CREATE INDEX review_logs_reviewed_idx ON review_logs (reviewed_at);

CREATE TABLE user_daily_stats (
  user_id        bigint NOT NULL REFERENCES users (id),
  date           date NOT NULL,
  xp             integer NOT NULL DEFAULT 0,
  lessons        integer NOT NULL DEFAULT 0,
  words_learned  integer NOT NULL DEFAULT 0,
  study_seconds  integer NOT NULL DEFAULT 0,
  correct        integer NOT NULL DEFAULT 0,
  total          integer NOT NULL DEFAULT 0,
  goal_met       boolean NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, date)
);

CREATE TABLE leaderboard_periods (
  period_type   text NOT NULL CHECK (period_type IN ('week', 'month')),
  period_start  date NOT NULL,
  user_id       bigint NOT NULL REFERENCES users (id),
  xp            integer NOT NULL,
  rank          integer NOT NULL,
  reached_at    timestamptz NOT NULL,
  PRIMARY KEY (period_type, period_start, user_id)
);

-- --- Рефералы и аналитика ------------------------------------------------------------------------

CREATE TABLE referral_events (
  id           bigserial PRIMARY KEY,
  link_id      bigint NOT NULL REFERENCES referral_links (id),
  user_id      bigint REFERENCES users (id),
  type         text NOT NULL CHECK (type IN ('click', 'open', 'signup')),
  is_new_user  boolean,
  ua_class     text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX referral_events_link_created_idx ON referral_events (link_id, created_at);

CREATE TABLE events (
  id              bigserial,
  user_id         bigint,
  name            text NOT NULL,
  app_session_id  uuid,
  occurred_at     timestamptz NOT NULL,
  received_at     timestamptz NOT NULL DEFAULT now(),
  props           jsonb NOT NULL DEFAULT '{}'::jsonb,
  source          text NOT NULL CHECK (source IN ('server', 'client')),
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);
CREATE INDEX events_occurred_idx ON events (occurred_at);
CREATE INDEX events_user_occurred_idx ON events (user_id, occurred_at);
CREATE INDEX events_name_occurred_idx ON events (name, occurred_at);
CREATE INDEX events_session_idx ON events (app_session_id, occurred_at) WHERE app_session_id IS NOT NULL;
-- Страховочная партиция: событие вне заранее созданных месяцев не теряется.
CREATE TABLE events_default PARTITION OF events DEFAULT;

-- Создаёт месячную партицию events, если её нет (вызывается миграцией и ежемесячной задачей).
CREATE OR REPLACE FUNCTION ensure_events_partition(month_start date) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  start_ts date := date_trunc('month', month_start)::date;
  end_ts   date := (date_trunc('month', month_start) + interval '1 month')::date;
  part     text := format('events_%s', to_char(start_ts, 'YYYY_MM'));
BEGIN
  IF to_regclass(part) IS NULL THEN
    EXECUTE format('CREATE TABLE %I PARTITION OF events FOR VALUES FROM (%L) TO (%L)', part, start_ts, end_ts);
  END IF;
END $$;
SELECT ensure_events_partition(now()::date);
SELECT ensure_events_partition((now() + interval '1 month')::date);

CREATE TABLE app_sessions (
  app_session_id      uuid PRIMARY KEY,
  user_id             bigint NOT NULL REFERENCES users (id),
  platform            text NOT NULL DEFAULT 'unknown',
  started_at          timestamptz NOT NULL,
  last_event_at       timestamptz NOT NULL,
  ended_at            timestamptz,
  foreground_seconds  integer NOT NULL DEFAULT 0,
  duration_s          integer
);
CREATE INDEX app_sessions_started_idx ON app_sessions (started_at);
CREATE INDEX app_sessions_open_idx ON app_sessions (last_event_at) WHERE ended_at IS NULL;

CREATE TABLE user_activity_hourly (
  user_id             bigint NOT NULL,
  hour_utc            timestamptz NOT NULL,
  events_count        integer NOT NULL DEFAULT 0,
  learning_events     integer NOT NULL DEFAULT 0,
  lessons_completed   integer NOT NULL DEFAULT 0,
  foreground_seconds  integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, hour_utc)
);
CREATE INDEX user_activity_hourly_hour_idx ON user_activity_hourly (hour_utc);

CREATE TABLE user_lifecycle_events (
  id          bigserial PRIMARY KEY,
  user_id     bigint NOT NULL,
  type        text NOT NULL CHECK (type IN ('registered', 'churned', 'returned', 'bot_blocked', 'bot_unblocked', 'deleted')),
  date        date NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_lifecycle_events_date_idx ON user_lifecycle_events (type, date);
CREATE UNIQUE INDEX user_lifecycle_events_uq ON user_lifecycle_events (user_id, type, date);

-- --- Служебные -----------------------------------------------------------------------------------

CREATE TABLE admin_audit_log (
  id             bigserial PRIMARY KEY,
  admin_user_id  bigint REFERENCES users (id),
  action         text NOT NULL,
  target_type    text,
  target_id      text,
  payload        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_log_created_idx ON admin_audit_log (created_at DESC);
CREATE INDEX admin_audit_log_action_idx ON admin_audit_log (action, created_at DESC);

CREATE TABLE settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO settings (key, value) VALUES
  ('churn_threshold_days', '14'),
  ('report_timezone', '"Europe/Moscow"'),
  ('xp_rules', '{"new_word_correct": 10, "review_correct": 5, "grammar_correct": 10, "lesson_bonus": 20, "daily_cap": 2000, "min_answer_ms": 300}'),
  ('fsrs', '{"request_retention": 0.9, "fast_ms": 2500, "slow_ms": 10000}'),
  ('features', '{"reminders": false}');

CREATE TABLE suspicious_activity (
  id          bigserial PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id),
  type        text NOT NULL CHECK (type IN ('xp_daily_cap', 'fast_answers', 'rate_limited')),
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX suspicious_activity_user_idx ON suspicious_activity (user_id, created_at);

CREATE TABLE content_imports (
  id             bigserial PRIMARY KEY,
  admin_user_id  bigint REFERENCES users (id),
  type           text NOT NULL,
  file_name      text NOT NULL,
  dry_run        boolean NOT NULL,
  status         text NOT NULL CHECK (status IN ('validated', 'applied', 'failed')),
  counts         jsonb NOT NULL,
  errors         jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Озвучка после импорта (CNT-04): сколько задач осталось и какие записи не удалось озвучить.
  audio_status   text NOT NULL DEFAULT 'none' CHECK (audio_status IN ('none', 'audio_pending', 'audio_done')),
  audio_pending  integer NOT NULL DEFAULT 0,
  audio_failed   jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE job_state (
  name             text PRIMARY KEY,
  last_success_at  timestamptz NOT NULL,
  details          jsonb NOT NULL DEFAULT '{}'::jsonb
);
