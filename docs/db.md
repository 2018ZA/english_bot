# База данных

PostgreSQL 16. Схема создаётся миграциями `apps/api/migrations` (собственный мигратор, `apps/api/src/db/migrator.ts`);
Drizzle-описание таблиц для запросов — `apps/api/src/db/schema.ts`.

## Соглашения

- Идентификаторы — `bigint` (`bigserial`); внешний мир видит только внутренние `id`, Telegram ID наружу не отдаётся.
- Время — `timestamptz` в UTC. Календарные величины (день активности, streak, периоды отчётов) считаются в часовом поясе
  пользователя или отчёта и хранятся как `date`.
- Перечисления — `text` с `CHECK`: проще миграции, чем у типов `enum`.
- Удаление аккаунта — обезличивание (`users.deleted_at`, `telegram_id` и никнейм очищаются); события
  и агрегаты сохраняются по внутреннему ID (ТЗ 10.1, BE-17, [ADR-0010](adr/0010-account-deletion-events.md)).
- `xp_ledger` — источник истины для XP: рейтинги в Redis и агрегаты пересобираются из него.
- `events` секционирована по месяцам (`PARTITION BY RANGE (occurred_at)`); партиции создаёт функция
  `ensure_events_partition` (миграцией и задачей `events_partitions` на два месяца вперёд), страховочная —
  `events_default`.

## Миграции

| Команда | Действие |
| --- | --- |
| `pnpm db:migrate` | Применить новые миграции (в Docker — сервис `migrate` перед стартом api) |
| `pnpm --filter @english-bot/api db:rollback [N]` | Откатить последние N миграций (`<версия>_<имя>.down.sql`) |
| `node dist/scripts/migrate.js status` | Показать миграции, ожидающие применения |

Каждая миграция выполняется в транзакции и записывается в `schema_migrations` с контрольной суммой: изменённый
после применения файл — ошибка, а не тихое расхождение. Правило для выкатки без простоя: миграция должна быть
совместима с предыдущей версией кода (сначала добавить колонку, потом начать её использовать, удалять — в следующем релизе).

## Таблицы

| Таблица | Назначение |
| --- | --- |
| `users` | Профиль: уровень, цель, ежедневная цель, часовой пояс, XP, streak, источник прихода, состояние жизненного цикла, флаги блокировки |
| `referral_links` | Реферальные ссылки админки: код, канал, статус (активна, приостановлена, архив) |
| `referral_events` | Открытия и регистрации по ссылкам (статистика ссылки) |
| `suspicious_activity` | Подозрительная активность (лимиты, аномалии начислений) |
| `topics`, `words`, `word_examples`, `topic_words` | Темы, слова с атрибуцией и аудио, примеры, состав тем |
| `grammar_sections`, `grammar_lessons`, `exercises` | Разделы и уроки грамматики, упражнения уроков и вопросы стартового теста (`purpose`) |
| `content_imports` | История импортов контента и статус озвучки |
| `user_words` | Карточки FSRS пользователя: состояние, стабильность, сложность, срок повторения |
| `review_logs` | Журнал повторений FSRS |
| `user_grammar_progress` | Лучший результат и прохождение уроков грамматики |
| `lesson_attempts`, `attempt_items`, `answers` | Попытки уроков (одна активная на пользователя), их элементы и ответы |
| `xp_ledger` | Все начисления XP с причиной и попыткой |
| `leaderboard_periods` | Снимки рейтинга закрытых недель и месяцев |
| `events` | Сырые события аналитики (клиентские и серверные) |
| `app_sessions` | Сессии приложения: начало, конец, время на переднем плане, платформа |
| `user_activity_hourly` | Активность пользователя по часам UTC (основа отчётов активности) |
| `user_daily_stats` | Дневная статистика пользователя: время, уроки, слова, XP |
| `user_lifecycle_events` | Уходы и возвраты (`churned`, `returned`) по датам |
| `settings` | Настройки админки: порог оттока, часовой пояс отчётов, правила XP, флаги функций |
| `admin_audit_log` | Журнал действий администраторов |
| `job_state` | Последний успешный запуск фоновых задач и их результат |
| `schema_migrations` | Применённые миграции |

## ERD

Диаграммы сгенерированы из схемы после миграций (`information_schema`), по группам таблиц.
Партиции `events_*` и `schema_migrations` не показаны.

### Пользователи и атрибуция

```mermaid
erDiagram
  users {
    bigint id PK
    bigint telegram_id
    text nickname
    text avatar_seed
    text role
    text level
    text goal
    smallint daily_goal_min
    text timezone
    text reminder_time
    boolean reminders_enabled
    boolean leaderboard_visible
    text acquisition_source
    bigint referral_link_id FK
    timestamptz onboarding_completed_at
    integer xp_total
    integer current_streak
    integer best_streak
    date last_streak_date
    text lifecycle_state
    boolean is_blocked
    boolean bot_blocked
    timestamptz first_seen_at
    timestamptz last_active_at
    timestamptz deleted_at
    timestamptz created_at
    timestamptz updated_at
  }
  referral_links {
    bigint id PK
    text code
    text name
    text channel
    text comment
    text status
    timestamptz expires_at
    bigint created_by FK
    timestamptz created_at
    timestamptz updated_at
  }
  referral_events {
    bigint id PK
    bigint link_id FK
    bigint user_id FK
    text type
    boolean is_new_user
    text ua_class
    timestamptz created_at
  }
  suspicious_activity {
    bigint id PK
    bigint user_id FK
    text type
    jsonb details
    timestamptz created_at
  }
  referral_links ||--o{ users : "referral_link_id"
  users ||--o{ referral_links : "created_by"
  referral_links ||--o{ referral_events : "link_id"
  users ||--o{ referral_events : "user_id"
  users ||--o{ suspicious_activity : "user_id"
```

### Контент

```mermaid
erDiagram
  topics {
    bigint id PK
    text slug
    text title_ru
    text description_ru
    text icon
    text level
    integer sort_order
    boolean is_published
    timestamptz created_at
    timestamptz updated_at
  }
  words {
    bigint id PK
    text key
    text text_en
    text ipa
    array translations_ru
    text part_of_speech
    text level
    integer frequency_rank
    text audio_url
    text image_url
    text source_name
    text license
    text author
    text source_url
    boolean is_published
    timestamptz created_at
    timestamptz updated_at
  }
  word_examples {
    bigint id PK
    bigint word_id FK
    text text_en
    text text_ru
    text audio_url
    text source_name
    text license
    text author
    text source_url
    integer sort_order
    timestamptz created_at
    timestamptz updated_at
  }
  topic_words {
    bigint topic_id PK,FK
    bigint word_id PK,FK
    integer sort_order
  }
  grammar_sections {
    bigint id PK
    text type
    text title_ru
    integer sort_order
    text cheatsheet_md
    timestamptz created_at
    timestamptz updated_at
  }
  grammar_lessons {
    bigint id PK
    bigint section_id FK
    text slug
    text title
    text theory_md
    text level
    integer sort_order
    boolean is_comparison
    boolean is_published
    timestamptz created_at
    timestamptz updated_at
  }
  exercises {
    bigint id PK
    text key
    bigint lesson_id FK
    text purpose
    text level
    text type
    text prompt
    jsonb options
    jsonb answers
    text explanation
    text rule_anchor
    boolean is_published
    timestamptz created_at
    timestamptz updated_at
  }
  content_imports {
    bigint id PK
    bigint admin_user_id FK
    text type
    text file_name
    boolean dry_run
    text status
    jsonb counts
    jsonb errors
    text audio_status
    integer audio_pending
    jsonb audio_failed
    timestamptz created_at
  }
  words ||--o{ word_examples : "word_id"
  topics ||--o{ topic_words : "topic_id"
  words ||--o{ topic_words : "word_id"
  grammar_sections ||--o{ grammar_lessons : "section_id"
  grammar_lessons ||--o{ exercises : "lesson_id"
```

Связи с другими группами: `content_imports.admin_user_id` → `users`.

### Прогресс и уроки

```mermaid
erDiagram
  user_words {
    bigint user_id PK,FK
    bigint word_id PK,FK
    text status
    smallint fsrs_state
    float8 stability
    float8 difficulty
    integer reps
    integer lapses
    integer learning_steps
    integer scheduled_days
    timestamptz due_at
    integer correct_streak
    date last_correct_date
    timestamptz last_reviewed_at
    timestamptz created_at
    timestamptz updated_at
  }
  review_logs {
    bigint id PK
    bigint user_id FK
    bigint word_id FK
    bigint attempt_id FK
    text rating
    smallint state_before
    integer elapsed_days
    integer scheduled_days
    timestamptz reviewed_at
  }
  user_grammar_progress {
    bigint user_id PK,FK
    bigint lesson_id PK,FK
    text status
    numeric best_accuracy
    integer attempts
    timestamptz passed_at
    timestamptz created_at
    timestamptz updated_at
  }
  lesson_attempts {
    bigint id PK
    bigint user_id FK
    text kind
    bigint topic_id FK
    bigint lesson_id FK
    bigint section_id FK
    text status
    timestamptz started_at
    timestamptz expires_at
    timestamptz finished_at
    integer correct
    integer total
    integer xp_earned
    boolean passed
    jsonb result
    timestamptz created_at
    timestamptz updated_at
  }
  attempt_items {
    bigint id PK
    bigint attempt_id FK
    integer position
    text type
    bigint word_id FK
    bigint exercise_id FK
    jsonb payload
    jsonb correct_answers
    text explanation
    text rule_anchor
    boolean is_retry
    smallint block
    bigint retry_of FK
    timestamptz created_at
  }
  answers {
    bigint id PK
    bigint attempt_id FK
    bigint attempt_item_id FK
    text answer
    boolean is_correct
    boolean with_typo
    integer time_ms
    boolean xp_eligible
    timestamptz answered_at
  }
  xp_ledger {
    bigint id PK
    bigint user_id FK
    integer amount
    text reason
    bigint attempt_id FK
    timestamptz created_at
  }
  leaderboard_periods {
    text period_type PK
    date period_start PK
    bigint user_id PK,FK
    integer xp
    integer rank
    timestamptz reached_at
  }
  lesson_attempts ||--o{ review_logs : "attempt_id"
  lesson_attempts ||--o{ attempt_items : "attempt_id"
  attempt_items ||--o{ attempt_items : "retry_of"
  lesson_attempts ||--o{ answers : "attempt_id"
  attempt_items ||--o{ answers : "attempt_item_id"
  lesson_attempts ||--o{ xp_ledger : "attempt_id"
```

Связи с другими группами: `user_words.user_id` → `users`; `user_words.word_id` → `words`; `review_logs.user_id` → `users`; `review_logs.word_id` → `words`; `user_grammar_progress.user_id` → `users`; `user_grammar_progress.lesson_id` → `grammar_lessons`; `lesson_attempts.user_id` → `users`; `lesson_attempts.topic_id` → `topics`; `lesson_attempts.lesson_id` → `grammar_lessons`; `lesson_attempts.section_id` → `grammar_sections`; `attempt_items.word_id` → `words`; `attempt_items.exercise_id` → `exercises`; `xp_ledger.user_id` → `users`; `leaderboard_periods.user_id` → `users`.

### Аналитика

```mermaid
erDiagram
  events {
    bigint id PK
    bigint user_id
    text name
    uuid app_session_id
    timestamptz occurred_at PK
    timestamptz received_at
    jsonb props
    text source
  }
  app_sessions {
    uuid app_session_id PK
    bigint user_id FK
    text platform
    timestamptz started_at
    timestamptz last_event_at
    timestamptz ended_at
    integer foreground_seconds
    integer duration_s
  }
  user_activity_hourly {
    bigint user_id PK
    timestamptz hour_utc PK
    integer events_count
    integer learning_events
    integer lessons_completed
    integer foreground_seconds
  }
  user_daily_stats {
    bigint user_id PK,FK
    date date PK
    integer xp
    integer lessons
    integer words_learned
    integer study_seconds
    integer correct
    integer total
    boolean goal_met
  }
  user_lifecycle_events {
    bigint id PK
    bigint user_id
    text type
    date date
    timestamptz created_at
  }
```

Связи с другими группами: `app_sessions.user_id` → `users`; `user_daily_stats.user_id` → `users`.

### Администрирование и служебное

```mermaid
erDiagram
  settings {
    text key PK
    jsonb value
    timestamptz updated_at
  }
  admin_audit_log {
    bigint id PK
    bigint admin_user_id FK
    text action
    text target_type
    text target_id
    jsonb payload
    timestamptz created_at
  }
  job_state {
    text name PK
    timestamptz last_success_at
    jsonb details
  }
```

Связи с другими группами: `admin_audit_log.admin_user_id` → `users`.
