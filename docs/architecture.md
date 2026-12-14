# Архитектура

Документ описывает, как устроена система и почему. Решения, отступающие от ТЗ, разобраны в [ADR](adr/).

## Компоненты

```mermaid
flowchart LR
  subgraph Telegram
    U[Пользователь] --> TG[Клиент Telegram]
    TGS[Bot API]
  end
  TG -->|Mini App, initData| P
  TGS -->|webhook + secret| P
  A[Администратор] -->|браузер или Telegram| P

  subgraph Сервер["Сервер (Docker Compose)"]
    P[proxy: Caddy, HTTPS] -->|/api/*| API[api: NestJS]
    P -->|/ и /admin/| ST[(том static)]
    W[web: публикация статики] --> ST
    API --> PG[(PostgreSQL)]
    API --> R[(Redis)]
    WK[worker: BullMQ] --> PG
    WK --> R
    API -->|задачи| R
    B[backup: pg_dump, rclone] --> PG
  end
  WK -->|TTS| GTTS[Google Cloud TTS]
  WK -->|mp3| S3[(S3 + CDN)]
  B -->|дампы, SSE| S3B[(Бакет бэкапов)]
  API -->|sendMessage| TGS
```

| Компонент | Ответственность |
| --- | --- |
| **api** (`apps/api/src/main.ts`) | REST `/api/v1`, webhook бота, запись событий аналитики, отчёты админки. Без состояния: можно запускать несколько копий |
| **worker** (`apps/api/src/worker.ts`) | Периодические задачи (агрегаты, отток, рейтинг, обслуживание) и очередь озвучки. Тот же образ, другая точка входа |
| **proxy** | Caddy: TLS, редирект HTTP → HTTPS, маршрутизация, кеширование статики, журнал без IP |
| **web** | Одноразовая задача: публикует собранные Mini App и админку в том `static` |
| **PostgreSQL** | Источник истины: пользователи, прогресс, XP, события, агрегаты, журнал |
| **Redis** | Рейтинги (sorted sets), кеш отчётов и топ-100, лимиты запросов, очереди BullMQ |
| **backup** | Ежедневные дампы и ежемесячная проверка восстановления |

## Код api

```
src/
  domain/      Чистые функции без ввода-вывода: XP, streak, FSRS, проверка initData и Login Widget,
               атрибуция, построение урока, проверка ответов, план дня, формулы аналитики, время.
               Покрыты unit-тестами с порогом 90%.
  modules/     Модули Nest: контроллер → сервис → SQL (Drizzle и параметризованный SQL).
  infra/       БД, Redis, очереди, логгер, метрики, контекст запроса, корректная остановка.
  common/      Guard авторизации, лимиты, фильтр ошибок, валидация через схемы контракта.
  worker/      Обработчики фоновых задач.
  db/          Схема Drizzle и мигратор.
  scripts/     CLI: миграции, импорт контента, seed, выгрузка OpenAPI.
```

**Контракт.** Все запросы и ответы описаны zod-схемами в `packages/api-contract`. Сервер валидирует входные данные
этими схемами, фронтенды импортируют из них типы (через `@english-bot/api-contract/client`, без zod в бандле),
`openapi.json` генерируется из тех же схем, и CI проверяет, что он актуален. Расхождение клиента и сервера
обнаруживается на этапе типов.

**Ошибки** — единый формат `{ "error": { "code", "message", "details?" } }`; `details` — массив `{ field, issue }`.
Коды перечислены в `ERROR_CODES` контракта.

## Авторизация

```mermaid
sequenceDiagram
  participant C as Mini App
  participant A as api
  participant DB as PostgreSQL
  C->>A: POST /api/v1/auth<br/>Authorization: tma <initData>
  A->>A: HMAC-подпись initData, auth_date ≤ 24 ч
  A->>DB: найти или создать пользователя, атрибуция по start_param
  A-->>C: JWT (1 час), профиль, is_new, onboarding_required
  C->>A: запросы с Authorization: Bearer <JWT>
  A->>DB: AuthGuard читает роль и статус пользователя на каждом запросе
```

- JWT хранится только в памяти клиента; по истечении клиент повторяет `/auth` с тем же initData.
- Роль `admin` выдаётся при входе, если Telegram ID есть в `ADMIN_TELEGRAM_IDS`. Guard читает роль из БД, поэтому
  её отзыв действует сразу.
- Админка в браузере входит через Telegram Login Widget (`POST /admin/auth/telegram-login`, проверка подписи
  по `BOT_TOKEN`); внутри Telegram — тем же initData. Попытки входа без роли пишутся в журнал.
- Режим разработки: при `AUTH_DEV_MODE=true` (только не в production) принимается подпись `DEV_BOT_TOKEN`.

## Обучение

- **Урок слов** (`POST /sessions`): сервер собирает урок (`domain/lesson-builder.ts`) из новых слов темы
  и слов к повторению, сохраняет попытку и её элементы. Клиент отправляет ответы по одному
  (`POST /sessions/:id/answers`), сервер проверяет их сам (`domain/answer-check.ts`), обновляет FSRS-карточку
  и начисляет XP в транзакции. Активная попытка одна на пользователя; незавершённые истекают через 24 часа.
- **Грамматика**: урок — 10 случайных упражнений из пула урока; итог считается при завершении.
- **XP и streak** — `domain/xp.ts`, `domain/streak.ts`; все начисления пишутся в `xp_ledger` (источник истины
  для рейтинга и аналитики). День считается в часовом поясе пользователя.
- **План дня** (`GET /home`) — `domain/daily-plan.ts`: повторение, новые слова, грамматика по ежедневной цели.

## Рейтинг

Sorted sets в Redis: `lb:week:<понедельник>`, `lb:month:<YYYY-MM>`, `lb:all`. Score =
`xp × 10^9 + (10^9 − 1 − секунд от начала периода до последнего начисления)`: при равном XP выше тот,
кто набрал его раньше. После начисления XP api обновляет три ключа Lua-скриптом. Worker раз в минуту кеширует
топ-100, в начале периода сохраняет снимок закрытого периода в `leaderboard_periods`, ночью пересобирает
наборы из `xp_ledger` и логирует расхождения. Скрытые, заблокированные и удалённые пользователи в рейтинг не входят.

## Аналитика

```mermaid
flowchart LR
  C[Mini App] -->|POST /events, пакеты до 50| E[(events, партиции по месяцам)]
  API[api] -->|серверные события| E
  E -->|каждые 5 мин| H[(user_activity_hourly, app_sessions)]
  E -->|ночью| D[(user_daily_stats)]
  D -->|ночью| L[(user_lifecycle_events: churned, returned)]
  H & D & L --> R[Отчёты /admin/*]
```

- Клиентские события проходят белый список имён и экранов из контракта; сервер добавляет свои
  (`user_registered`, `lesson_completed`, `streak_updated`, `referral_signup` и др.). `session_heartbeat` — раз в 30 секунд на переднем плане.
- Сессия приложения закрывается после 30 минут без событий; длительность — сумма времени на переднем плане.
- Отчёты читают только агрегаты и считают границы периодов в часовом поясе отчётов (`settings.report_timezone`).
  Сырые события читает только сверка (AN-09).
- Отток: пользователь ушёл, если N дней (`churn_threshold_days`) без активности; вернулся — при первой активности
  после ухода. Считается по полностью прошедшим дням.
- Обзор кешируется в Redis на 5 минут.

## Фоновые задачи

Расписание — `apps/api/src/worker/jobs.ts`. Все задачи идемпотентны; одинаковый `jobId` не ставится повторно,
пока предыдущий запуск не завершён.

| Задача | Когда | Что делает |
| --- | --- | --- |
| `aggregate_hourly` | каждые 5 минут | Почасовая активность, закрытие простаивающих сессий |
| `expire_attempts` | каждые 15 минут | Перевод просроченных попыток в `expired` |
| `leaderboard_top` | каждую минуту | Кеш топ-100 |
| `aggregate_nightly` | 03:00 (пояс отчётов) | Дневная статистика за прошедшие сутки |
| `churn_nightly` | 03:30 (пояс отчётов) | Уходы и возвраты |
| `leaderboard_reconcile` | 04:15 МСК | Пересборка рейтингов из `xp_ledger` |
| `leaderboard_snapshot` | пн 00:01 и 1-е число 00:01 МСК | Снимок закрытого периода |
| `events_partitions` | 20-е число 02:00 | Партиции `events` на следующие месяцы |
| `churn_recompute` | при смене порога оттока | Пересчёт оттока |
| `tts` (очередь) | после импорта | Озвучка слов и примеров, загрузка mp3 в S3 |

## Наблюдаемость

- **Логи** — pino, JSON в stdout: `request_id` (из `X-Request-Id` или новый UUID, возвращается в ответе),
  внутренний `user_id`, маршрут, статус, длительность. Маскируются `authorization`, initData, токены.
- **Метрики** (порт `METRICS_PORT`, наружу не публикуется): `http_request_duration_seconds`, `http_errors_total`,
  `rate_limited_total`, `job_runs_total`, `job_duration_seconds`, `tts_characters_total`, `bullmq_queue_jobs`,
  метрики Node.js; от бэкапа — `backup_*` через textfile node exporter.
- **Sentry** — api, worker, Mini App и админка; `sendDefaultPii: false`, только внутренний `user_id`.

## Остановка процессов

`infra/shutdown.ts`: по SIGTERM api перестаёт принимать запросы и дожидается текущих, затем закрывает БД и Redis;
worker сначала даёт BullMQ доработать текущие задачи. В контейнерах PID 1 — tini (`init: true`), лимит остановки 30 секунд.
Это условие выкатки без простоя: старый api гасится только после того, как новый прошёл health-check.

## Фронтенды

- **Mini App** — React SPA. Данные — TanStack Query, локальное состояние плеера — Zustand, тексты — i18next (ru).
  Тема из `themeParams` Telegram через CSS-переменные; `BackButton`, `MainButton`, `HapticFeedback`, `CloudStorage`
  (восстановление незавершённого урока) с проверкой версии клиента. Первый экран — не больше 250 КБ gzip (проверка в CI).
- **Админ-панель** — отдельное SPA с `base: '/admin/'`; фильтры периода в URL, графики — собственные SVG-компоненты
  с подсказками и выгрузкой CSV.
