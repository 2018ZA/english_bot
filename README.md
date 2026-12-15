# English Bot

Telegram Mini App для изучения английского языка русскоязычными пользователями: слова по темам
с интервальным повторением, времена и модальные глаголы, ежедневная цель, streak, рейтинг.
Для команды — админ-панель с аналитикой активности, когортами, реферальными ссылками и импортом контента.

Документы проекта:

| Документ | О чём |
| --- | --- |
| [docs/launch.md](docs/launch.md) | **Инструкция по запуску** на сервере и на своём компьютере |
| [docs/spec/TZ.md](docs/spec/TZ.md) | Техническое задание |
| [docs/spec/DECOMPOSITION.md](docs/spec/DECOMPOSITION.md) | Декомпозиция на задачи (BE, FE, ADM, AN, CNT, INF, QA) |
| [docs/methodology.md](docs/methodology.md) | Методика обучения (согласована с методистом) |
| [docs/architecture.md](docs/architecture.md) | Архитектура, потоки данных, фоновые задачи |
| [docs/db.md](docs/db.md) | Схема БД и ERD |
| [docs/operations.md](docs/operations.md) | Развёртывание, бэкапы и восстановление, мониторинг, дежурство |
| [docs/adr/](docs/adr/) | Архитектурные решения и отступления от ТЗ |
| [docs/content-format/](docs/content-format/README.md) | Формат файлов контента (CNT-01) |
| [tools/content-pipeline/](tools/content-pipeline/README.md) | Сборка словаря из открытых источников |

## Содержание

- [Возможности](#возможности)
- [Стек](#стек)
- [Структура репозитория](#структура-репозитория)
- [Быстрый старт (разработка)](#быстрый-старт-разработка)
- [Команды](#команды)
- [Переменные окружения](#переменные-окружения)
- [Тесты и качество](#тесты-и-качество)
- [Контент](#контент)
- [Развёртывание](#развёртывание)
- [Бэкапы и восстановление](#бэкапы-и-восстановление)
- [Мониторинг](#мониторинг)
- [Безопасность и персональные данные](#безопасность-и-персональные-данные)
- [Частые проблемы](#частые-проблемы)

## Возможности

**Пользователь (Mini App)**

- Онбординг: цель, уровень (выбор или стартовый тест на 10 вопросов), ежедневная цель. Каждый шаг можно пропустить.
- 10 000 слов A1–C2 в 50 темах: знакомство с карточкой → узнавание → воспроизведение. Слова темы сгруппированы
  по уровням; урок берёт сначала новые слова уровня пользователя и ниже, затем — следующих уровней. Интервальное повторение по FSRS.
- 200 уроков грамматики в 15 разделах (от «to be» до инверсии и фразовых глаголов) с теорией, упражнениями
  четырёх типов и шпаргалками разделов.
- Что откроется на следующих этапах — в [дорожной карте](docs/roadmap.md).
- Ежедневный план, XP, streak, недельный и месячный рейтинг, профиль со статистикой и тепловой картой.
- Настройки: никнейм, видимость в рейтинге, ежедневная цель, удаление аккаунта. Страницы источников и политики конфиденциальности.
- Тема и цвета берутся из Telegram, поддерживаются светлая и тёмная схемы.

**Администратор (админ-панель)**

- Дашборд: DAU/WAU/MAU, новые, ушедшие и вернувшиеся, уроки, XP, сравнение с прошлым периодом.
- Активность по часам, дням и неделям; распределение по времени суток; потоки пользователей; источники; когорты удержания.
- Реферальные ссылки с QR-кодом, статистикой, приостановкой и архивом.
- Импорт контента: проверка (dry run) с ошибками по строкам, затем применение.
- Настройки (порог оттока, часовой пояс отчётов, правила XP, флаги функций), журнал действий администраторов, выгрузка CSV.

**Бот**

- `/start` с кнопкой открытия Mini App, кнопка меню, учёт блокировки бота пользователем (`my_chat_member`).

## Стек

| Часть | Технологии |
| --- | --- |
| Монорепозиторий | pnpm workspaces, TypeScript 5.9 (`strict`), ESLint 9, Prettier, Node.js 22 |
| API и worker | NestJS 11, PostgreSQL 16 (Drizzle + собственный SQL-мигратор), Redis 7, BullMQ, grammY, ts-fsrs, zod 4, pino, prom-client, Sentry |
| Mini App | React 19, Vite 7, Tailwind CSS 3.4 (токены темы Telegram), TanStack Query 5, Zustand, i18next, react-router 7 |
| Админ-панель | React 19, Vite 7, Tailwind CSS, TanStack Query, собственные SVG-графики |
| Контракт API | `@english-bot/api-contract`: zod-схемы, из них — типы для фронтендов и OpenAPI (`apps/api/openapi.json`) |
| Инфраструктура | Docker, Docker Compose, Caddy (HTTPS, Let's Encrypt), GitHub Actions, GHCR |
| Наблюдаемость | Prometheus, Alertmanager (алерты в Telegram), Grafana, blackbox и node exporter, Sentry |

## Структура репозитория

```
apps/
  api/                 NestJS: REST /api/v1, webhook бота, worker (BullMQ), миграции, скрипты
    migrations/        SQL-миграции (up и down)
    src/domain/        Чистая бизнес-логика: XP, streak, FSRS, initData, атрибуция, аналитика
    src/modules/       Модули Nest: users, learning, leaderboard, content, events, bot, admin, settings, health
    src/worker/        Фоновые задачи: агрегаты, отток, рейтинг, TTS, обслуживание
    openapi.json       Сгенерированная спецификация (проверяется в CI)
  miniapp/             Telegram Mini App
  admin/               Админ-панель (раздаётся по /admin/)
packages/
  api-contract/        Контракт API: zod-схемы, типы, константы; точка входа /client без zod для фронтендов
  content-schema/      Схема и валидатор файлов контента (CNT-01), парсер CSV
tools/
  content-pipeline/    Словарь из CEFR-J, Wiktionary (kaikki) и Tatoeba (CNT-02, CNT-03)
  setup-bot/           Настройка бота: webhook, кнопка меню, команды (INF-06)
  scripts/             Проверки CI (.env.example, размер бандла) и ссылка для разработки вне Telegram
content/               Учебный контент: слова, темы, грамматика, стартовый тест
infra/
  docker/              Dockerfile api/worker и статики, публикация статики
  caddy/               Конфигурация обратного прокси
  backup/              Образ бэкапов: pg_dump, rclone, проверка восстановления
  deploy/              Скрипт выкатки на сервер
  monitoring/          Prometheus, правила алертов, Alertmanager, Grafana
compose.yaml           Production/staging стек
.github/workflows/     CI и CD
docs/                  ТЗ, архитектура, БД, эксплуатация, ADR, методика, формат контента
```

## Быстрый старт (разработка)

Пошаговая инструкция по запуску с нуля — на сервере и на своём компьютере — в [docs/launch.md](docs/launch.md).

### 1. Требования

- Node.js 22.12+ (версия в `.nvmrc`) и pnpm 10 (`corepack enable`).
- PostgreSQL 16 и Redis 7. Проще всего поднять их из того же `compose.yaml`:

  ```bash
  cp .env.example .env
  docker compose up -d postgres redis
  ```

  Порты этих сервисов наружу не публикуются. Для разработки откройте их файлом `compose.override.yaml`
  (он не коммитится):

  ```yaml
  services:
    postgres: { ports: ['5432:5432'] }
    redis: { ports: ['6379:6379'] }
  ```

  Или используйте локально установленные PostgreSQL и Redis.

### 2. Окружение

Заполните `.env`. Для разработки:

```dotenv
NODE_ENV=development
DATABASE_URL=postgres://app:change-me@localhost:5432/english_bot
REDIS_URL=redis://localhost:6379/0
BOT_TOKEN=123456:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA   # для разработки подойдёт любой в верном формате
TELEGRAM_WEBHOOK_SECRET=<openssl rand -hex 32>
JWT_SECRET=<openssl rand -base64 48>
ADMIN_TELEGRAM_IDS=100001
AUTH_DEV_MODE=true
DEV_BOT_TOKEN=123:dev
OPENAPI_PUBLIC=true
```

`AUTH_DEV_MODE=true` разрешает initData, подписанный `DEV_BOT_TOKEN`. При `NODE_ENV=production` сервер с таким флагом не запустится.

### 3. Установка, база, контент

```bash
pnpm install
pnpm build:packages          # общие пакеты: их d.ts нужны приложениям
pnpm --filter @english-bot/api build
pnpm db:seed                 # миграции + импорт всего каталога content/
```

### 4. Запуск

В отдельных терминалах:

```bash
pnpm dev:api        # http://localhost:3000/api/v1 (Swagger-совместимая схема: /api/v1/openapi.json)
pnpm dev:worker     # фоновые задачи
pnpm dev:miniapp    # http://localhost:5173 (проксирует /api на :3000)
pnpm dev:admin      # http://localhost:5174/admin/
```

### 5. Открыть Mini App в браузере

Без Telegram у Mini App нет initData. Скрипт подписывает его ключом `DEV_BOT_TOKEN` и печатает ссылку:

```bash
pnpm dev:link                          # пользователь 100001 → Mini App
pnpm dev:link --admin                  # тот же пользователь → админка (он есть в ADMIN_TELEGRAM_IDS)
pnpm dev:link --id 42 --start ref_promo   # новый пользователь, пришедший по реферальной ссылке
```

Ссылка действует 24 часа. Чтобы проверить приложение внутри Telegram, нужен публичный HTTPS-адрес
(например, туннель) и тестовый бот; см. [Развёртывание](#развёртывание).

## Команды

Все команды запускаются из корня.

| Команда | Что делает |
| --- | --- |
| `pnpm build` | Сборка всех пакетов и приложений |
| `pnpm build:packages` | Сборка только `packages/*` |
| `pnpm typecheck` | Проверка типов во всех пакетах |
| `pnpm lint` | ESLint без предупреждений (`--max-warnings=0`) |
| `pnpm format` / `pnpm format:check` | Prettier |
| `pnpm test` / `pnpm test:coverage` | Тесты (vitest) / с покрытием и порогами |
| `pnpm check:env` | `.env.example` содержит все переменные, которые читает код и compose |
| `pnpm openapi:check` | `apps/api/openapi.json` совпадает с контрактом (после сборки api) |
| `pnpm --filter @english-bot/api openapi:dump` | Перегенерировать `openapi.json` |
| `pnpm db:migrate` / `pnpm db:seed` | Миграции / миграции и импорт контента |
| `pnpm --filter @english-bot/api db:rollback` | Откатить последнюю миграцию |
| `pnpm content:validate` | Проверить каталог `content/` по схеме CNT-01 |
| `pnpm content:import --apply` | Импорт `content/` в БД (без `--apply` — только проверка) |
| `pnpm content:pipeline <команда>` | Контент-пайплайн, см. [tools/content-pipeline](tools/content-pipeline/README.md) |
| `pnpm bot:setup [--dry-run]` | Webhook, кнопка меню и команды бота (INF-06) |
| `pnpm dev:link` | Ссылка на Mini App с подписанным initData для разработки |
| `pnpm --filter @english-bot/miniapp size` | Размер первого экрана Mini App (лимит 250 КБ gzip) |

## Переменные окружения

Полный список с комментариями — [`.env.example`](.env.example); его полноту проверяет `pnpm check:env` в CI.
Значения проверяются при старте (`apps/api/src/config/config.ts`): с ошибкой в конфигурации процесс не запустится
и напишет, какая переменная неверна.

| Группа | Переменные |
| --- | --- |
| Общее | `NODE_ENV`, `PORT` (3000), `METRICS_PORT` (9100), `LOG_LEVEL`, `APP_VERSION` |
| Хранилища | `DATABASE_URL`, `DATABASE_POOL_SIZE`, `REDIS_URL` |
| Telegram | `BOT_TOKEN`, `BOT_USERNAME`, `MINIAPP_SHORT_NAME`, `MINIAPP_URL`, `TELEGRAM_WEBHOOK_SECRET`, `ADMIN_TELEGRAM_IDS` |
| Безопасность | `JWT_SECRET` (≥ 32 символов), `CORS_ORIGINS`, `AUTH_DEV_MODE`, `DEV_BOT_TOKEN`, `OPENAPI_PUBLIC` |
| Аналитика | `ANALYTICS_RECONCILE` — еженедельная сверка отчётов с контрольными SQL (AN-09), включать на стейдже |
| Озвучка (CNT-04) | `TTS_PROVIDER` (`none`/`google`), `GOOGLE_TTS_API_KEY`, `TTS_VOICE_*`, `TTS_RATE_PER_MIN`, `S3_*`, `CDN_BASE_URL` |
| Фронтенды (сборка) | `VITE_BOT_USERNAME`, `VITE_SENTRY_DSN`, `VITE_APP_VERSION`, `VITE_DEV_API` |
| Docker Compose | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DOMAIN`, `CADDY_GLOBAL_OPTIONS`, `SITE_ADDRESS`, `BACKUP_DIR`, `BACKUP_KEEP_DAYS` |

Секреты бэкапа (`BACKUP_S3_*`) и мониторинга (`ALERT_TELEGRAM_*`, пароль Grafana) лежат в отдельных файлах
`.env.backup` и `.env.monitoring`: так они не попадают в окружение api и worker. Шаблоны —
`infra/backup/env.backup.example` и `infra/monitoring/env.monitoring.example`.

## Тесты и качество

- **Unit-тесты** бизнес-логики (`apps/api/test/unit`): XP, streak, FSRS, проверка initData и Login Widget, атрибуция,
  аналитические формулы, построение урока, остановка процесса, метрики.
- **Интеграционные тесты** API (`apps/api/test/integration`) поднимают приложение Nest на реальных PostgreSQL и Redis:
  авторизация, онбординг, уроки целиком, рейтинг, события, админка, импорт, отчёты, отток, фоновые задачи.
  **Сверка аналитики (AN-09)** — детерминированный набор данных и контрольные SQL из
  [`docs/analytics/reconciliation`](docs/analytics/reconciliation/README.md): каждая метрика отчётов AN-04…AN-07
  сравнивается с независимым расчётом по сырым событиям, допуск 0 для счётчиков.
  Нужна тестовая БД: по умолчанию `postgres://app:app@localhost:5432/english_bot_test` и Redis `db 15`
  (переопределяются `TEST_DATABASE_URL`, `TEST_REDIS_URL`).
- **Фронтенды**: тесты компонентов и экранов (Testing Library, jsdom) с моком API, тесты утилит.
- **Пакеты и инструменты**: схема контента, контракт API, контент-пайплайн (на фикстурах CEFR-J, kaikki и Tatoeba), настройка бота.
- **Пороги покрытия** заданы в `vitest.config.ts` каждого пакета; для `apps/api/src/domain` (XP, streak, FSRS, initData,
  атрибуция) — 90% строк. Ниже порога `pnpm test:coverage` падает.
- **CI** (`.github/workflows/ci.yml`): формат → линт → `check:env` → сборка пакетов → типы → тесты с покрытием →
  проверка контента → сборка → `openapi:check` → размер бандла; отдельно — проверка и тесты правил алертов
  (`promtool`) и сборка Docker-образов.

## Контент

Учебный контент лежит в `content/` в формате CNT-01 ([описание](docs/content-format/README.md)):

| Каталог | Содержимое |
| --- | --- |
| `content/words/words.json` | 10 000 слов A1–C2 без дублей: IPA, 1–3 перевода, 1–2 примера |
| `content/topics/topics.json` | 50 тем по 67–387 слов; каждое слово — ровно в одной теме |
| `content/grammar/*.json` | 200 уроков в 15 разделах, 2 500 упражнений |
| `content/placement/placement.json` | Пул стартового теста (A1–B1) |

Уровни слов — CEFR-J и Octanove, переводы и IPA — Викисловарь, примеры — Tatoeba и команда методистов;
грамматика, темы и стартовый тест — собственный контент ([методика](docs/methodology.md),
[источники и лицензии](content/SOURCES.md), [ADR-0011](docs/adr/0011-content-10k.md)).
Для расширения словаря есть [контент-пайплайн](tools/content-pipeline/README.md): он собирает черновик из CEFR-J,
Wiktionary и Tatoeba с атрибуцией по лицензиям; вычитанные методистом записи имеют приоритет при повторной сборке.

Загрузка в БД: через админку («Контент» → проверка → применение) или `pnpm content:import --apply`.
Повторный импорт обновляет записи по естественным ключам и не создаёт дублей.

## Развёртывание

Кратко. Пошаговая инструкция для первого запуска — [docs/launch.md](docs/launch.md); staging, выкатка и откат —
в [docs/operations.md](docs/operations.md).

Сервер с Docker и открытыми портами 80/443, домен с A-записью на сервер.

```bash
git clone <repo> english-bot && cd english-bot
cp .env.example .env              # заполнить: BOT_TOKEN, секреты, DOMAIN, MINIAPP_URL=https://<DOMAIN> ...
docker compose up -d --build      # postgres, redis, migrate, api, worker, web (статика), proxy (Caddy), backup
docker compose exec api node dist/scripts/import-content.js --apply
pnpm bot:setup                    # или: docker compose run --rm ... (см. operations.md)
```

- Caddy сам получает и продлевает сертификат Let's Encrypt и перенаправляет HTTP на HTTPS.
- Маршруты одного домена: `/api/*` → api, `/admin/` → админка, `/` → Mini App. Порт метрик наружу не проксируется.
- Миграции выполняет одноразовый сервис `migrate` до старта api; при ошибке api не стартует.
- **CD** (`.github/workflows/deploy.yml`): после зелёного CI в `main` образы публикуются в GHCR с тегом коммита,
  staging обновляется автоматически, production — после ручного подтверждения в GitHub Environment.
  `infra/deploy/deploy.sh` выкатывает без простоя: новый api поднимается рядом со старым, проходит health-check,
  старый останавливается; статика переключается атомарно; при неудачной проверке — откат на предыдущий тег.

## Бэкапы и восстановление

Сервис `backup` (образ `infra/backup`):

- **03:00 по Москве ежедневно** — `pg_dump -Fc`, проверка архива `pg_restore --list`, выгрузка в отдельный бакет
  с шифрованием на стороне сервера (rclone), локальная копия в `BACKUP_DIR`. Рядом с дампом — JSON с числом строк
  `users` и `xp_ledger`. Хранение — 14 дней (локально — скрипт, в бакете — правило жизненного цикла).
- **1-го числа в 04:30** — проверка восстановления: последний дамп разворачивается во временную БД, число строк
  сравнивается с записанным, БД удаляется. Отчёт — `BACKUP_DIR/reports/restore-check-<дата>.json`.
- Результаты пишутся в метрики `backup_last_success_timestamp`, `backup_last_run_success`,
  `backup_restore_check_success`; на их отсутствие или провал настроены алерты.

Ручной запуск: `docker compose exec backup backup.sh` и `docker compose exec backup restore-check.sh`.

### Восстановление из бэкапа

Порядок действий при потере или повреждении БД (выполнить один раз на staging до запуска — DoD INF-05):

1. Остановите сервисы, которые пишут в БД:
   ```bash
   docker compose stop api worker
   ```
2. Возьмите дамп. Локальная копия: `ls -1 backups/daily/`. Из бакета:
   ```bash
   docker compose exec backup sh -c 'rclone lsf remote:$BACKUP_S3_BUCKET'
   docker compose exec backup sh -c 'rclone copyto remote:$BACKUP_S3_BUCKET/backup-2026-12-01.dump /backups/restore.dump'
   ```
3. Пересоздайте базу и восстановите дамп (пример для дампа в `/backups/restore.dump`):
   ```bash
   docker compose exec backup sh -c 'dropdb --if-exists "$PGDATABASE" && createdb "$PGDATABASE"'
   docker compose exec backup sh -c 'pg_restore --no-owner --exit-on-error -d "$PGDATABASE" /backups/restore.dump'
   ```
4. Проверьте данные и примените миграции, если дамп старше текущей версии:
   ```bash
   docker compose exec backup sh -c 'psql -c "SELECT count(*) FROM users" -c "SELECT max(version) FROM schema_migrations"'
   docker compose run --rm migrate
   ```
5. Запустите сервисы и убедитесь, что `/api/v1/health` отвечает `ok`:
   ```bash
   docker compose up -d api worker
   curl -fsS https://$DOMAIN/api/v1/health
   ```
6. Пересоберите рейтинг из `xp_ledger` (он хранится в Redis): дождитесь ночной задачи `leaderboard_reconcile`
   или запустите её вручную (см. [docs/operations.md](docs/operations.md#ручной-запуск-фоновых-задач)).

Время восстановления зависит от объёма; проверка восстановления раз в месяц пишет фактическую длительность в отчёт.

## Мониторинг

`docker compose --profile monitoring up -d` поднимает Prometheus, Alertmanager, Grafana, blackbox и node exporter.
Наружу ничего не публикуется; Grafana слушает `127.0.0.1:3001` (доступ через SSH-туннель
`ssh -L 3001:localhost:3001 <сервер>`), дашборд «English Bot — обзор» создаётся автоматически.

Алерты (`infra/monitoring/alerts.yml`) уходят в Telegram-чат команды через отдельного бота мониторинга:

| Алерт | Условие |
| --- | --- |
| `High5xxRate` | 5xx > 2% запросов за 5 минут |
| `SlowUserEndpoints` | p95 пользовательских методов > 300 мс 10 минут подряд |
| `HealthDown` | `/api/v1/health` или Mini App не отвечают 2 минуты |
| `ApiTargetDown` | Prometheus не может опросить api или worker |
| `WorkerJobsFailing` | Более 10 упавших задач worker за час |
| `BackupMissing`, `BackupMetricAbsent`, `RestoreCheckFailed` | Бэкап не выполнен, нет метрики, провал проверки восстановления |

Логи api и worker — JSON в stdout (pino) с `request_id` и внутренним `user_id`. Журнал Caddy без IP-адресов
и заголовков. Ошибки — в Sentry (`SENTRY_DSN`, `VITE_SENTRY_DSN`) без IP и Telegram ID.

## Безопасность и персональные данные

- Авторизация Mini App — проверка подписи `initData` (HMAC, срок 24 часа) и короткоживущий JWT (1 час) в памяти клиента.
  Роль администратора проверяется по БД на каждом запросе.
- Админка в браузере — Telegram Login Widget с проверкой подписи; внутри Telegram — тот же `initData`.
- Webhook бота принимается только с верным `X-Telegram-Bot-Api-Secret-Token`.
- Лимиты запросов в Redis; ошибки — в едином формате `{ error: { code, message, details } }`.
- Минимизация данных (ТЗ 10.1): Telegram ID хранится только для входа и не попадает в ответы, логи, выгрузки и Sentry;
  имена и фото из Telegram не сохраняются — пользователь получает сгенерированный никнейм и аватар-идентикон;
  удаление аккаунта обезличивает данные.
- Секреты — только в переменных окружения; `.env*` в `.gitignore`; полнота `.env.example` проверяется в CI.

## Частые проблемы

| Симптом | Причина и решение |
| --- | --- |
| api не стартует: «Неверная конфигурация окружения» | Неверная или пустая переменная, имя — в сообщении. Сверьтесь с `.env.example` |
| `AUTH_DEV_MODE=true запрещён при NODE_ENV=production` | Режим разработки нельзя включить в production — так и задумано |
| Mini App в браузере показывает «Откройте приложение в Telegram» | Нет initData: откройте ссылку из `pnpm dev:link` |
| Типы `@english-bot/api-contract` не находятся | Не собраны общие пакеты: `pnpm build:packages` |
| `openapi:check` падает в CI | Контракт изменился: `pnpm --filter @english-bot/api build && pnpm --filter @english-bot/api openapi:dump`, закоммитить `openapi.json` |
| Caddy не получает сертификат | DNS домена не указывает на сервер или закрыты порты 80/443 |
| Интеграционные тесты падают с `ECONNREFUSED` | Нет тестовой БД или Redis, см. [Тесты и качество](#тесты-и-качество) |
| Бот не отвечает на `/start` | `pnpm bot:setup` не выполнен или `getWebhookInfo` показывает ошибку доставки |
