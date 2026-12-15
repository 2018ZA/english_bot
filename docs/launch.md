# Инструкция по запуску

Пошаговый запуск English Bot с нуля. Все команды из этой инструкции проверены на чистой копии репозитория:
сборка образов, запуск стека, загрузка контента, вход через Telegram и открытие Mini App.

В итоге получится:

- **бот в Telegram** с кнопкой «Учиться», которая открывает Mini App;
- **Mini App** — само приложение: слова, грамматика, повторение, рейтинг, профиль;
- **админ-панель** по адресу `https://<ваш домен>/admin/` — статистика, рефссылки, импорт контента.

Есть два варианта запуска:

| Вариант | Для чего | Время |
| --- | --- | --- |
| [Часть 1. На сервере](#часть-1-запуск-на-сервере) | Настоящий запуск: бот работает для пользователей | около часа |
| [Часть 2. На своём компьютере](#часть-2-запуск-на-своём-компьютере) | Посмотреть приложение, разработка, тесты | 15 минут |

---

## Часть 1. Запуск на сервере

### Что понадобится

| Что | Требования |
| --- | --- |
| Сервер (VPS) | Ubuntu 22.04 или 24.04, 2 ядра, **от 2 ГБ памяти** (на 1 ГБ сборка может не пройти), 20 ГБ диска |
| Домен | Любой домен или поддомен, например `english.example.com`. Telegram открывает Mini App только по HTTPS, поэтому без домена не обойтись |
| Аккаунт Telegram | Чтобы создать бота и войти в админку |
| Доступ к серверу по SSH | Все команды ниже выполняются на сервере |

Сертификат HTTPS покупать не нужно: его автоматически получает и продлевает встроенный веб-сервер (Caddy, Let's Encrypt).

### Шаг 1. Создайте бота

Откройте в Telegram [@BotFather](https://t.me/BotFather):

1. `/newbot` → придумайте название и имя бота (оканчивается на `bot`, например `my_english_bot`).
   BotFather пришлёт **токен** вида `1234567890:AAH...` — сохраните его, это пароль от бота.
2. `/newapp` → выберите бота → название, описание, картинка 640×360 →
   **URL**: `https://<ваш домен>/` → **короткое имя** Mini App, например `app`.
3. `/mybots` → ваш бот → **Bot Settings → Configure Mini App** → включите Mini App и укажите тот же URL.
   Тогда в профиле бота появится кнопка «Открыть».
4. `/setdomain` → ваш бот → `<ваш домен>` (без `https://`). Это нужно для входа в админку из обычного браузера.

Узнайте свой **Telegram ID** (число, например `123456789`) — он нужен, чтобы стать администратором.
Его показывает, например, бот [@userinfobot](https://t.me/userinfobot).

### Шаг 2. Подготовьте домен и сервер

1. У регистратора домена создайте **A-запись**: `<ваш домен>` → IP-адрес сервера. Проверка (через 5–30 минут):

   ```bash
   getent hosts <ваш домен>     # должен показать IP вашего сервера
   ```

2. Установите Docker (официальный скрипт) и откройте порты:

   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw --force enable
   docker compose version       # нужна версия 2.24 или новее
   ```

   Порты 80 и 443 должны быть свободны: если на сервере уже работает nginx или Apache, остановите их.

### Шаг 3. Скачайте проект

```bash
sudo mkdir -p /srv/english-bot && sudo chown "$USER" /srv/english-bot
git clone <адрес репозитория> /srv/english-bot
cd /srv/english-bot
```

Все следующие команды выполняются из каталога `/srv/english-bot`.

### Шаг 4. Заполните настройки (`.env`)

```bash
cp .env.example .env
openssl rand -hex 32          # → TELEGRAM_WEBHOOK_SECRET
openssl rand -base64 48       # → JWT_SECRET
openssl rand -hex 16          # → POSTGRES_PASSWORD
nano .env
```

Заполните в `.env` эти строки (остальные можно оставить как есть):

| Переменная | Что указать | Пример |
| --- | --- | --- |
| `NODE_ENV` | `production` (уже стоит) | `production` |
| `BOT_TOKEN` | токен от BotFather | `1234567890:AAH...` |
| `BOT_USERNAME` | имя бота без `@` | `my_english_bot` |
| `VITE_BOT_USERNAME` | то же имя бота без `@` | `my_english_bot` |
| `MINIAPP_SHORT_NAME` | короткое имя Mini App из `/newapp` | `app` |
| `MINIAPP_URL` | адрес приложения | `https://english.example.com` |
| `DOMAIN` | домен без `https://` | `english.example.com` |
| `TELEGRAM_WEBHOOK_SECRET` | результат `openssl rand -hex 32` | `9f2c…` |
| `JWT_SECRET` | результат `openssl rand -base64 48` | `Qm3…` |
| `POSTGRES_PASSWORD` | результат `openssl rand -hex 16` (**только буквы и цифры**) | `4b1e…` |
| `ADMIN_TELEGRAM_IDS` | ваш Telegram ID; несколько — через запятую | `123456789` |
| `CADDY_GLOBAL_OPTIONS` | почта для уведомлений Let's Encrypt (по желанию) | `"email you@example.com"` |

Что важно:

- `AUTH_DEV_MODE` должен остаться `false`: с `true` сервер в режиме production не запустится.
- `DATABASE_URL` и `REDIS_URL` на сервере не используются: адреса базы и Redis собираются автоматически.
- `VITE_BOT_USERNAME` встраивается в Mini App при сборке. Если поменяете его позже — пересоберите (шаг 5).

Закройте файл от посторонних:

```bash
chmod 600 .env
```

### Шаг 5. Запустите

```bash
docker compose up -d --build
```

Первая сборка занимает 3–10 минут. Затем проверьте состояние:

```bash
docker compose ps -a
```

Должно получиться так:

| Сервис | Состояние | Что делает |
| --- | --- | --- |
| `postgres`, `redis` | `Up (healthy)` | база данных и кеш |
| `migrate` | `Exited (0)` | один раз создаёт таблицы и завершается — так и должно быть |
| `api` | `Up (healthy)` | сервер приложения |
| `worker` | `Up` | фоновые задачи: рейтинг, статистика, озвучка |
| `web` | `Exited (0)` | один раз выкладывает Mini App и админку и завершается — так и должно быть |
| `proxy` | `Up` | HTTPS и раздача страниц |
| `backup` | `Up` | ежедневные бэкапы базы в 03:00 МСК |

Проверка из интернета (через минуту после запуска, когда получен сертификат):

```bash
curl https://<ваш домен>/api/v1/health
# {"status":"ok","db":"ok","redis":"ok","version":"dev"}
```

### Шаг 6. Загрузите учебный контент

Сначала проверка (ничего не меняет в базе), затем загрузка:

```bash
docker compose exec api node dist/scripts/import-content.js
docker compose exec api node dist/scripts/import-content.js --apply
```

Загрузка занимает около 20 секунд. Последняя строка должна быть такой:

```
В базе: {"words":10000,"topics":50,"lessons":200,"exercises":2536}
```

Повторный запуск безопасен: записи обновляются по ключам, дублей не появится.

### Шаг 7. Подключите бота к серверу

Команда сообщает Telegram адрес сервера (webhook), ставит кнопку меню «Учиться» и команду `/start`.
Node.js на сервере не нужен — команда выполняется во временном контейнере:

```bash
docker run --rm --env-file .env -v "$PWD":/repo -w /repo node:22-alpine \
  sh -c 'corepack enable && pnpm install --frozen-lockfile --filter @english-bot/setup-bot... && pnpm bot:setup'
```

Чтобы сначала посмотреть, что будет отправлено в Telegram, замените в конце `pnpm bot:setup` на
`pnpm bot:setup --dry-run`. Команда завершится ошибкой, если Telegram не смог достучаться до сервера —
тогда проверьте шаги 2 и 5.

### Шаг 8. Проверьте, что всё работает

1. Откройте бота в Telegram и отправьте `/start` — придёт сообщение с кнопкой.
2. Нажмите кнопку — откроется приложение с вопросом «Зачем вам английский?». Пройдите онбординг.
3. Откройте **Профиль** — у администраторов там есть ссылка на админку.
4. Откройте `https://<ваш домен>/admin/` в обычном браузере и войдите через Telegram — откроется дашборд.

Если всё так — бот запущен.

### Шаг 9. Бэкапы и мониторинг (рекомендуется)

- **Бэкапы** уже делаются каждый день в каталог `./backups` на том же сервере и хранятся 14 дней.
  Чтобы копия хранилась и вне сервера, настройте бакет S3: `cp infra/backup/env.backup.example .env.backup`,
  заполните ключи и выполните `docker compose up -d backup`. Восстановление из бэкапа описано в
  [README](../README.md#восстановление-из-бэкапа).
- **Мониторинг** с оповещениями в Telegram: `cp infra/monitoring/env.monitoring.example .env.monitoring`,
  заполните файл и выполните `docker compose --profile monitoring up -d`.

Подробно — в [docs/operations.md](operations.md).

### Озвучка слов (по желанию)

Без озвучки приложение работает, а задания на аудирование заменяются другими. Чтобы включить озвучку:

1. Получите ключ Google Cloud Text-to-Speech и создайте S3-совместимый бакет с публичным доступом через CDN.
2. Заполните в `.env`: `TTS_PROVIDER=google`, `GOOGLE_TTS_API_KEY`, `S3_ENDPOINT`, `S3_BUCKET_MEDIA`,
   `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL`.
3. `docker compose up -d` — сервисы перезапустятся с новыми настройками.
4. В админке: **Контент → Импорт** → загрузите `content/words/words.json` → «Проверить» → «Применить».
   Импорт поставит в очередь озвучку всех слов и примеров без аудио. Около 20 000 записей при лимите
   300 запросов в минуту (`TTS_RATE_PER_MIN`) займут чуть больше часа.

---

## Повседневные команды

Выполняются из `/srv/english-bot`.

| Задача | Команда |
| --- | --- |
| Состояние сервисов | `docker compose ps -a` |
| Логи сервера (выход — Ctrl+C) | `docker compose logs -f --tail=100 api` |
| Логи фоновых задач | `docker compose logs -f --tail=100 worker` |
| Перезапустить приложение | `docker compose restart api worker` |
| Остановить всё | `docker compose down` |
| Запустить снова | `docker compose up -d` |
| Сделать бэкап прямо сейчас | `docker compose exec backup backup.sh` |
| Добавить администратора | дописать ID в `ADMIN_TELEGRAM_IDS`, затем `docker compose up -d` |

> **Никогда не запускайте `docker compose down -v`** на рабочем сервере: флаг `-v` удаляет базу данных
> со всеми пользователями и их прогрессом.

## Обновление до новой версии

```bash
cd /srv/english-bot
docker compose exec backup backup.sh                  # бэкап перед обновлением
git pull
docker compose up -d --build                          # миграции базы выполнятся сами
docker compose exec api node dist/scripts/import-content.js --apply   # если менялся контент
```

Во время пересборки приложение недоступно около минуты. Выкатка без простоя и автоматический откат через CI/CD
описаны в [docs/operations.md](operations.md#выкатка-и-откат).

Откат к предыдущей версии: `git log --oneline` → `git checkout <коммит>` → `docker compose up -d --build`.

---

## Часть 2. Запуск на своём компьютере

Для просмотра приложения и разработки. Telegram здесь не нужен: Mini App открывается в браузере
по специальной ссылке.

### Что понадобится

- **Node.js 22.12+** ([nodejs.org](https://nodejs.org/)) и pnpm: после установки Node.js выполните `corepack enable`.
- **Docker Desktop** — для базы данных и Redis. Если PostgreSQL 16 и Redis 7 уже установлены, Docker не обязателен.

### Шаги

1. **Настройки.** Скопируйте шаблон и создайте файл `compose.override.yaml`, чтобы база и Redis были доступны
   с вашего компьютера (файл в git не попадает):

   ```bash
   cp .env.example .env
   cat > compose.override.yaml <<'EOF'
   services:
     postgres: { ports: ['5432:5432'] }
     redis: { ports: ['6379:6379'] }
   EOF
   ```

   В `.env` замените значения этих строк:

   ```dotenv
   NODE_ENV=development
   BOT_TOKEN=123456:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
   TELEGRAM_WEBHOOK_SECRET=<результат openssl rand -hex 32>
   JWT_SECRET=<результат openssl rand -base64 48>
   ADMIN_TELEGRAM_IDS=100001
   AUTH_DEV_MODE=true
   DEV_BOT_TOKEN=123:dev
   OPENAPI_PUBLIC=true
   ```

   Настоящий токен бота не нужен: подойдёт любой в правильном формате. `DATABASE_URL` и `REDIS_URL`
   в шаблоне уже указывают на `localhost`.

2. **База, зависимости, контент:**

   ```bash
   docker compose up -d postgres redis
   pnpm install
   pnpm build:packages
   pnpm --filter @english-bot/api build
   pnpm db:seed                 # создаёт таблицы и загружает 10 000 слов, 50 тем и 200 уроков
   ```

3. **Запуск** — каждая команда в своём окне терминала:

   ```bash
   pnpm dev:api        # сервер:      http://localhost:3000/api/v1/health
   pnpm dev:worker     # фоновые задачи (можно не запускать, если не нужны рейтинг и статистика)
   pnpm dev:miniapp    # Mini App:    http://localhost:5173
   pnpm dev:admin      # админка:     http://localhost:5174/admin/
   ```

4. **Открыть приложение.** Без Telegram у Mini App нет данных о пользователе, поэтому ссылку для входа
   печатает скрипт:

   ```bash
   pnpm dev:link              # ссылка на Mini App для пользователя 100001
   pnpm dev:link --admin      # ссылка на админку (100001 указан в ADMIN_TELEGRAM_IDS)
   pnpm dev:link --id 42      # другой, новый пользователь
   ```

   Откройте напечатанную ссылку в браузере. Она действует 24 часа.

Остановка: Ctrl+C в окнах терминала и `docker compose down`. Данные базы сохранятся до следующего запуска.

### Проверки перед коммитом

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm content:validate
pnpm test          # нужна тестовая база, см. README, раздел «Тесты и качество»
```

---

## Если что-то не работает

| Что видно | Причина и что сделать |
| --- | --- |
| `docker compose up` пишет `required variable ... is missing` | Не заполнена переменная из шага 4 (имя — в сообщении) |
| `api` не становится `healthy`, в `docker compose logs api` — «Неверная конфигурация окружения» | Ошибка в `.env`: имя переменной в сообщении. Частые причины: короткий `JWT_SECRET` (нужно ≥ 32 символов), `AUTH_DEV_MODE=true` при `NODE_ENV=production` |
| `migrate` в состоянии `Exited (1)` | `docker compose logs migrate`. Если меняли `POSTGRES_PASSWORD` после первого запуска — база помнит старый пароль: верните его |
| Сборка обрывается с `Killed` или `exit code 137` | Не хватает памяти: нужен сервер от 2 ГБ или файл подкачки (`sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`) |
| `https://<домен>` не открывается, в `docker compose logs proxy` ошибки сертификата | A-запись домена не указывает на сервер или закрыты порты 80/443 (шаг 2) |
| Порты 80/443 заняты | На сервере работает другой веб-сервер: `sudo systemctl stop nginx apache2` |
| Бот не отвечает на `/start` | Не выполнен шаг 7, или Telegram не может достучаться до сервера. Повторите шаг 7 — он покажет ошибку доставки |
| В браузере: «Откройте приложение в Telegram» | Mini App открыт не из Telegram. На компьютере используйте ссылку из `pnpm dev:link` |
| Нет ссылки на админку в профиле | Вашего ID нет в `ADMIN_TELEGRAM_IDS`. Добавьте и выполните `docker compose up -d`, затем откройте приложение заново |
| Вход в админку в браузере не работает | Не выполнен `/setdomain` в BotFather (шаг 1) |
| В приложении нет тем и уроков | Не загружен контент (шаг 6) |

Другие ситуации — в [README, «Частые проблемы»](../README.md#частые-проблемы) и [docs/operations.md](operations.md).
