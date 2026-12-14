# Эксплуатация

Развёртывание, окружения, выкатка и откат, бэкапы, мониторинг и действия при инцидентах.
Архитектура — в [architecture.md](architecture.md).

## Окружения

| Окружение | Как обновляется | Бот | Домен (пример) |
| --- | --- | --- | --- |
| dev | локально, `pnpm dev:*` | любой токен в верном формате, `AUTH_DEV_MODE=true` | localhost |
| staging | автоматически после зелёного CI в `main` | отдельный staging-бот | `staging.english.example.com` |
| production | тот же образ после ручного подтверждения | production-бот | `english.example.com` |

Staging и production могут жить на одном сервере: каждое окружение — свой каталог с `.env` и свой project name
compose (`COMPOSE_PROJECT_NAME`), поэтому у них раздельные БД, Redis, тома и сети. Обратный прокси один на сервер:
порты 80/443 может занять только один proxy. На общем сервере держите production-стек с прокси,
а для staging задайте `HTTP_PORT`/`HTTPS_PORT` другими или разнесите окружения по разным серверам.

## Первый запуск на сервере

1. **Сервер**: Linux с Docker Engine и плагином compose, открытые порты 80 и 443, A-запись домена на сервер.
2. **Бот** в @BotFather (INF-06): `/newbot` → токен; `/newapp` → короткое имя Mini App и URL `https://<домен>/`;
   Main Mini App включить. Для входа в админку из браузера: `/setdomain` → `<домен>` (Telegram Login Widget).
3. **Каталог окружения**:
   ```bash
   git clone <repo> /srv/english-bot && cd /srv/english-bot
   cp .env.example .env
   ```
   Заполните `.env`: `NODE_ENV=production`, `BOT_TOKEN`, `BOT_USERNAME`, `MINIAPP_SHORT_NAME`,
   `MINIAPP_URL=https://<домен>`, `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 32`), `JWT_SECRET`
   (`openssl rand -base64 48`), `ADMIN_TELEGRAM_IDS`, `POSTGRES_PASSWORD` (только буквы и цифры), `DOMAIN`,
   `VITE_BOT_USERNAME`, по желанию `SENTRY_DSN`, `VITE_SENTRY_DSN`, `CADDY_GLOBAL_OPTIONS="email ops@<домен>"`.
   Права на файл: `chmod 600 .env`.
4. **Бэкапы**: `cp infra/backup/env.backup.example .env.backup`, указать отдельный бакет и ключи; в бакете
   включить правило жизненного цикла «удалять объекты старше 14 дней».
5. **Запуск**:
   ```bash
   docker compose up -d --build
   docker compose ps                 # api — healthy, migrate — Exited (0), web — Exited (0)
   curl -fsS https://<домен>/api/v1/health
   ```
6. **Контент**:
   ```bash
   docker compose exec api node dist/scripts/import-content.js            # проверка
   docker compose exec api node dist/scripts/import-content.js --apply    # загрузка
   ```
7. **Webhook и меню бота**. На машине с Node.js 22 и копией репозитория (секреты берутся из `.env` или окружения):
   ```bash
   pnpm install --frozen-lockfile
   pnpm bot:setup --dry-run     # показать запросы (секрет скрыт)
   pnpm bot:setup               # setWebhook, setChatMenuButton, setMyCommands, проверка getWebhookInfo
   ```
   Без Node.js на сервере — в контейнере:
   ```bash
   docker run --rm --env-file .env -v "$PWD":/repo -w /repo node:22-alpine \
     sh -c 'corepack enable && pnpm install --frozen-lockfile --filter @english-bot/setup-bot... && pnpm bot:setup'
   ```
   Скрипт завершается с кодом 1, если `getWebhookInfo` показывает другой URL или ошибку доставки.
8. **Мониторинг**: `cp infra/monitoring/env.monitoring.example .env.monitoring`, заполнить токен бота мониторинга,
   ID чата команды и пароль Grafana; `docker compose --profile monitoring up -d`.
9. **Проверка восстановления** (DoD INF-05): дождаться первого бэкапа или запустить `docker compose exec backup backup.sh`,
   затем `docker compose exec backup restore-check.sh` и выполнить [процедуру восстановления](../README.md#восстановление-из-бэкапа)
   на staging.

## CI/CD

**CI** (`.github/workflows/ci.yml`) на каждый pull request и push в `main`: формат, линт, `check:env`, сборка пакетов,
типы, тесты с покрытием на PostgreSQL и Redis, проверка контента, сборка, `openapi:check`, размер бандла,
сборка Docker-образов. Ветку `main` защитите правилом: merge только при зелёном CI и одобрении ревьюера.

**CD** (`.github/workflows/deploy.yml`) запускается после успешного CI в `main`:

1. `images` — образы `api`, `web` (отдельно для staging и production: в статику встраиваются публичные `VITE_*`)
   и `backup` публикуются в GHCR с тегом коммита.
2. `staging` — выкатка на staging.
3. `production` — после успешного staging и ручного подтверждения (required reviewers в GitHub Environment `production`).
   Вручную любой ранее собранный тег: Actions → Deploy → Run workflow → `tag`.

Настройка в GitHub:

| Где | Что |
| --- | --- |
| Environments `staging` и `production` → secrets | `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` (`ssh-keyscan <host>`) |
| Environments → variables | `DEPLOY_DIR` — каталог окружения на сервере |
| Repository variables | `STAGING_BOT_USERNAME`, `PRODUCTION_BOT_USERNAME`, `STAGING_SENTRY_DSN_WEB`, `PRODUCTION_SENTRY_DSN_WEB` |
| Environment `production` | Required reviewers |

Секреты приложения в GitHub не хранятся: они лежат в `.env` на сервере, образы от окружения не зависят
(кроме публичных `VITE_*` в статике). Сервер должен иметь доступ к GHCR: `docker login ghcr.io` токеном с правом `read:packages`.

## Выкатка и откат

`infra/deploy/deploy.sh <тег> <staging|production>` выполняется в каталоге окружения (CD копирует туда `compose.yaml`,
`deploy.sh`, `infra/caddy` и `infra/monitoring`):

1. `pull` образов тега.
2. Миграции (`compose run migrate`). Ошибка — выкатка остановлена, работает прежняя версия.
3. **api без простоя**: второй контейнер новой версии поднимается рядом со старым; Caddy ходит в оба и пропускает
   неживые (`health_uri`); после `healthy` старый получает SIGTERM, дорабатывает запросы и останавливается.
4. **Статика**: `web` публикует версию в том `static` и атомарно переключает симлинк; ассеты прошлых версий
   остаются 14 дней, чтобы открытые клиенты могли догрузить чанки.
5. **Прокси** перечитывает конфигурацию (`caddy reload`) без разрыва соединений.
6. worker и backup перезапускаются; worker перед выходом дорабатывает текущие задачи.
7. `GET /api/v1/health` через публичный адрес в течение 60 секунд. Не прошёл — автоматический откат на тег из
   `.deployed-tag` (без миграций) и код 1; CI-задача становится красной.

Проверка на тестовом стенде: 1000 запросов к API и статике во время двух выкаток подряд — все 200.

Ручной откат: `REGISTRY=ghcr.io/<org>/<repo> ./deploy.sh <предыдущий тег> production`.
Миграции при откате не откатываются: поэтому они обязаны быть совместимы с предыдущей версией кода
(см. [db.md](db.md#миграции)). Если нужен откат схемы —
`docker compose run --rm migrate node dist/scripts/migrate.js down 1` **до** отката кода и только для обратимых изменений.

## Бэкапы

Описание и процедура восстановления — в [README](../README.md#бэкапы-и-восстановление).

| Что | Где |
| --- | --- |
| Расписание | `infra/backup/entrypoint.sh` (TZ=Europe/Moscow): 03:00 дамп, 1-го в 04:30 проверка |
| Дампы | бакет `BACKUP_S3_BUCKET` (`backup-YYYY-MM-DD.dump` и `.json` с числом строк) и `BACKUP_DIR/daily` |
| Отчёты проверки | `BACKUP_DIR/reports/restore-check-YYYY-MM-DD.json` |
| Метрики | `BACKUP_DIR/metrics/backup.prom` → node exporter → Prometheus |
| Ручной запуск | `docker compose exec backup backup.sh`, `docker compose exec backup restore-check.sh` |

## Мониторинг и алерты

Профиль `monitoring` в `compose.yaml`; конфигурация — `infra/monitoring`.

- Grafana: `ssh -L 3001:localhost:3001 <сервер>` → http://localhost:3001, пользователь `admin`, пароль из `.env.monitoring`.
- Prometheus (без публикации порта): `docker compose exec prometheus wget -qO- localhost:9090/api/v1/alerts`.
- Правила алертов: `infra/monitoring/alerts.yml`; после изменения — `docker compose restart prometheus`.
- Проверка правил локально (то же делает CI; тесты правил — `alerts.test.yml`):
  `docker run --rm --entrypoint promtool -v "$PWD/infra/monitoring:/m:ro" -w /m prom/prometheus:v3.5.0 check rules alerts.yml`
  и `... test rules alerts.test.yml`.
- Сверка аналитики (AN-09) на стейдже: `ANALYTICS_RECONCILE=true` в `.env`, задача `analytics_reconcile`
  по понедельникам в 05:00 (пояс отчёта) сверяет 28 дней, закончившихся позавчера. Итог — метрика
  `analytics_reconciliation_failed_checks` и запись `job_state`; подробности — `docs/analytics/reconciliation/README.md`.

## Ручной запуск фоновых задач

Задача ставится в очередь и выполняется работающим worker (те же блокировки и метрики, что и по расписанию):

```bash
docker compose exec api node dist/scripts/run-job.js leaderboard_reconcile
docker compose exec api node dist/scripts/run-job.js leaderboard_snapshot '{"period":"week"}'
docker compose exec api node dist/scripts/run-job.js aggregate_nightly
docker compose exec api node dist/scripts/run-job.js analytics_reconcile '{"from":"2026-11-01","to":"2026-11-30"}'
```

Локально: `pnpm --filter @english-bot/api job:run <задача> [json]`.

## Дежурство: что делать при алерте

| Алерт | Первые действия |
| --- | --- |
| `HealthDown`, `ApiTargetDown` | `docker compose ps`; `docker compose logs --tail 200 api`; ответ `/api/v1/health` покажет, что недоступно — БД или Redis. Если сломала выкатка — откат на предыдущий тег |
| `High5xxRate` | Sentry: новая ошибка? Логи api по `request_id` из ответа. Совпало с выкаткой — откат |
| `SlowUserEndpoints` | Grafana → «p95 по маршрутам»: какой маршрут. Нагрузка на БД: `docker compose exec postgres psql -U app -c "select * from pg_stat_activity where state <> 'idle'"` |
| `WorkerJobsFailing` | `docker compose logs --tail 200 worker`; упавшие задачи видны в очереди `failed`. Задачи идемпотентны — после исправления запустить вручную |
| `AggregatesStale` | Отчёты админки отстают: `docker compose logs --tail 200 worker`, очередь `jobs` (`bullmq_queue_jobs`). После исправления — `run-job.js aggregate_nightly` |
| `AnalyticsReconciliationFailed` | Расхождения отчётов с контрольными SQL: `docker compose exec postgres psql -U app -c "select details from job_state where name='analytics_reconcile'"` — какие метрики и периоды. Поздние события → пересчитать `aggregate_nightly`/`churn_recompute` и повторить сверку; иначе ошибка в отчёте — задача в бэклог с примером из `sample` |
| `AnalyticsReconciliationStale` | Сверка включена, но не проходит: логи worker, ошибки задачи `analytics_reconcile` |
| `BackupMissing`, `RestoreCheckFailed` | `docker compose logs backup`; доступ к бакету (ключи в `.env.backup`), место на диске; запустить `backup.sh` вручную |

## Логи

```bash
docker compose logs -f --tail 100 api worker
docker compose logs proxy | jq 'select(.status >= 500)'
```

Логи api и worker — JSON; поиск по `request_id` (возвращается клиенту в заголовке `X-Request-Id`).
В логах нет initData, JWT, Telegram ID, токенов и IP-адресов: заголовки маскируются в pino, Caddy удаляет IP и заголовки.
Размер логов ограничен драйвером `json-file` (5 файлов по 20 МБ на сервис).
