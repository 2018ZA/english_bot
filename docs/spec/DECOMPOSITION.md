
# Декомпозиция ТЗ: задачи для разработки
 · 
## Обзор
Документ раскладывает ТЗ на 72 задачи для разработки. Каждая задача оформлена по единому шаблону: описание, функциональные требования, алгоритм работы, пример JSON, критерии приёмки. Строка под заголовком задачи указывает этап, исполнителя, зависимости и пункты ТЗ, из которых задача выросла.
Этапы
Этап 0 (фундамент) — 13 задач: репозиторий, окружения, схема БД, каркасы backend и Mini App, дизайн, сборка контента. Критерий перехода: деплой на staging работает, макеты утверждены, словарь собран.
MVP — 48 задач (и CNT-05, которая начинается в этапе 0 и завершается в MVP): всё, что в разделе 13 ТЗ отнесено к MVP.
Этап 2 — 10 задач: напоминания, достижения, просмотр пользователей, редактор контента, редирект для кликов, «Пригласи друга», шеринг, ярлык на экран, заморозка серии, метрики методики.
Критический путь MVP: INF-01 → BE-01 → BE-02 → BE-09 → BE-07 → BE-10 → BE-11 → BE-12 → BE-14 → FE-10 → FE-11. Параллельно идут контент (CNT-01…CNT-06) и аналитика с админкой (AN, ADM), которые сходятся на QA-01 и AN-09.
### Соглашения для всех задач
API: префикс `/api/v1`, JSON, имена полей в `snake_case`. Авторизация: `POST /auth` принимает `Authorization: tma <initData>`, остальные методы — `Authorization: Bearer <JWT>`. Админские методы — под `/api/v1/admin/*`, тот же JWT с `role = admin`.
Идентификаторы: внутренние ID — целые числа (`bigint`); `app_session_id` — UUID v4, создаётся клиентом. Telegram ID хранится только в `users` и не выходит в API, логи, события и выгрузки (кроме S2-03 с записью в журнал).
Время: в API и БД — UTC в ISO 8601; даты без времени — `YYYY-MM-DD`. Streak, дневная цель и `user_daily_stats` считаются в часовом поясе пользователя; рейтинг — по Europe/Moscow; отчёты админки — в `report_timezone` (по умолчанию Europe/Moscow).
Списки: `page` (с 1), `page_size` (по умолчанию 20, максимум 100), в ответе `total`.
Ошибки: `{"error": {"code", "message", "details"?}}`. `400 VALIDATION_ERROR` — нарушена структура запроса (типы, лишние или отсутствующие поля); `422 VALIDATION_ERROR` — значения вне допустимых диапазонов и бизнес-ограничения.
События аналитики: имена в `snake_case`; клиент может отправлять только `screen_view` и `session_heartbeat`, все остальные события пишет сервер в той же транзакции, что и действие. Справочник — AN-01.
Настройки (`settings`, меняются в ADM-06 без релиза): `churn_threshold_days`, `report_timezone`, `xp_rules`, `fsrs`, `features`.
### Справочник кодов ошибок
Код
 | HTTP
 | Где возникает
 | 
VALIDATION_ERROR
 | 400 / 422
 | Все методы (BE-01)
 | 
UNAUTHORIZED
 | 401
 | Нет токена или неверная подпись JWT (BE-03)
 | 
TOKEN_EXPIRED
 | 401
 | Истёк JWT (BE-03, FE-03)
 | 
INIT_DATA_INVALID
 | 401
 | Неверная подпись initData или Login Widget (BE-03, ADM-01)
 | 
INIT_DATA_EXPIRED
 | 401
 | `auth_date` старше 24 часов (BE-03, ADM-01)
 | 
USER_BLOCKED
 | 403
 | Пользователь заблокирован (BE-03, S2-03)
 | 
FORBIDDEN
 | 403
 | Нет нужной роли (ADM-01, S2-04)
 | 
TOPIC_NOT_FOUND
 | 404
 | BE-07
 | 
ATTEMPT_NOT_FOUND
 | 404
 | BE-11
 | 
REFERRAL_LINK_NOT_FOUND
 | 404
 | ADM-03, AN-07
 | 
NICKNAME_TAKEN
 | 409
 | BE-05
 | 
ONBOARDING_ALREADY_COMPLETED
 | 409
 | BE-06
 | 
TOPIC_COMPLETED, NOTHING_TO_REVIEW, GRAMMAR_REVIEW_UNAVAILABLE
 | 409
 | BE-10
 | 
ATTEMPT_NOT_ACTIVE
 | 409
 | BE-11
 | 
LESSON_INCOMPLETE
 | 409
 | BE-12
 | 
REFERRAL_CODE_TAKEN, REFERRAL_LINK_ARCHIVED
 | 409
 | ADM-03
 | 
CANNOT_DEMOTE_SELF
 | 409
 | S2-03
 | 
CONFIRMATION_REQUIRED
 | 400
 | BE-17
 | 
ATTEMPT_EXPIRED
 | 410
 | BE-10, BE-11
 | 
FILE_TOO_LARGE
 | 413
 | ADM-05
 | 
NICKNAME_INVALID, NICKNAME_PROFANITY
 | 422
 | BE-05
 | 
REFERRAL_CODE_INVALID
 | 422
 | ADM-03
 | 
ATTRIBUTION_MISSING
 | 422
 | ADM-05, S2-04
 | 
RATE_LIMITED
 | 429
 | BE-16
 | 
INTERNAL_ERROR
 | 500
 | Глобальный фильтр (BE-01)
 | 
SERVICE_UNAVAILABLE
 | 503
 | `GET /health` (BE-01)
 | 
### Реестр задач
ID
 | Задача
 | Этап
 | Исполнитель
 | Зависит от
 | 
INF-01
 | Монорепозиторий, линтеры и CI
 | Этап 0
 | Backend (DevOps)
 | —
 | 
INF-02
 | Окружения dev/staging/production и деплой
 | Этап 0
 | Backend (DevOps)
 | INF-01
 | 
INF-03
 | Объектное хранилище и CDN
 | Этап 0
 | Backend (DevOps)
 | INF-02
 | 
INF-04
 | Наблюдаемость: логи, метрики, Sentry, алерты
 | Этап 0
 | Backend (DevOps) + Frontend
 | INF-02, BE-01
 | 
INF-05
 | Бэкапы БД и проверка восстановления
 | Этап 0
 | Backend (DevOps)
 | INF-02, INF-03
 | 
INF-06
 | Регистрация ботов и Mini App в BotFather
 | Этап 0
 | Backend
 | INF-02
 | 
QA-01
 | Тест-матрица и e2e-тесты ключевых сценариев
 | MVP
 | QA / Frontend
 | FE-04, FE-08, FE-09, ADM-04
 | 
QA-02
 | Нагрузочное тестирование
 | MVP
 | Backend
 | BE-10, BE-11, BE-12, BE-13, BE-15
 | 
BE-01
 | Каркас backend, формат ошибок, OpenAPI
 | Этап 0
 | Backend
 | INF-01
 | 
BE-02
 | Схема БД и миграции MVP
 | Этап 0
 | Backend
 | BE-01
 | 
BE-03
 | Авторизация по initData и JWT
 | MVP
 | Backend
 | BE-02
 | 
BE-04
 | Реферальная атрибуция при входе
 | MVP
 | Backend
 | BE-03, ADM-03
 | 
BE-05
 | Профиль и настройки: GET/PATCH /me
 | MVP
 | Backend
 | BE-03
 | 
BE-06
 | Онбординг и стартовый тест
 | MVP
 | Backend
 | BE-05, CNT-06
 | 
BE-07
 | Каталог тем и источники контента
 | MVP
 | Backend
 | BE-02, BE-09
 | 
BE-08
 | Грамматика: разделы, теория, шпаргалка
 | MVP
 | Backend
 | BE-02
 | 
BE-09
 | Планировщик FSRS и статусы слов
 | MVP
 | Backend
 | BE-02
 | 
BE-10
 | Старт урока: POST /sessions и GET /sessions/active
 | MVP
 | Backend
 | BE-07, BE-08, BE-09
 | 
BE-11
 | Проверка ответов: POST /sessions/{id}/answers
 | MVP
 | Backend
 | BE-10, BE-16
 | 
BE-12
 | Завершение урока: XP, streak, дневная статистика
 | MVP
 | Backend
 | BE-11, BE-09, BE-15
 | 
BE-13
 | Главный экран и повторение: GET /home, GET /review/due
 | MVP
 | Backend
 | BE-07, BE-08, BE-12
 | 
BE-14
 | Статистика профиля: GET /me/stats
 | MVP
 | Backend
 | BE-12, BE-15
 | 
BE-15
 | Рейтинг: неделя, месяц, всё время
 | MVP
 | Backend
 | BE-02, BE-05
 | 
BE-16
 | Античит и ограничение частоты запросов
 | MVP
 | Backend
 | BE-01, BE-02
 | 
BE-17
 | Удаление аккаунта: DELETE /me
 | MVP
 | Backend
 | BE-05, BE-15
 | 
BOT-01
 | Webhook, /start и отслеживание блокировки бота
 | MVP
 | Backend
 | INF-06, BE-02, AN-01
 | 
FE-01
 | Дизайн-система и макеты экранов
 | Этап 0
 | Дизайнер
 | —
 | 
FE-02
 | Каркас Mini App: SDK, тема, навигация, локализация
 | Этап 0
 | Frontend
 | INF-01, FE-01
 | 
FE-03
 | Авторизация на клиенте и маршрутизация первого запуска
 | MVP
 | Frontend
 | FE-02, BE-03
 | 
FE-04
 | Онбординг и стартовый тест
 | MVP
 | Frontend
 | FE-03, BE-06
 | 
FE-05
 | Главный экран
 | MVP
 | Frontend
 | FE-03, BE-13
 | 
FE-06
 | Каталог тем и экран темы
 | MVP
 | Frontend
 | FE-02, BE-07
 | 
FE-07
 | Грамматика: разделы, теория, шпаргалка
 | MVP
 | Frontend
 | FE-02, BE-08
 | 
FE-08
 | Плеер урока: карточки, упражнения, итоги
 | MVP
 | Frontend
 | FE-02, BE-10, BE-11, BE-12
 | 
FE-09
 | Рейтинг
 | MVP
 | Frontend
 | FE-02, BE-15
 | 
FE-10
 | Профиль и статистика
 | MVP
 | Frontend
 | FE-02, BE-14
 | 
FE-11
 | Настройки, политика, «Об источниках», удаление аккаунта
 | MVP
 | Frontend
 | FE-10, BE-05, BE-07, BE-17
 | 
FE-12
 | Клиентская аналитика: screen_view и session_heartbeat
 | MVP
 | Frontend
 | FE-03, AN-01
 | 
CNT-01
 | Формат контента и схема импорта
 | Этап 0
 | Backend + Методист
 | BE-02
 | 
CNT-02
 | Сборка словаря: CEFR-J и Wiktionary
 | Этап 0
 | Backend (скрипт)
 | CNT-01
 | 
CNT-03
 | Примеры предложений из Tatoeba
 | Этап 0
 | Backend (скрипт)
 | CNT-02
 | 
CNT-04
 | Генерация аудио TTS при импорте
 | MVP
 | Backend
 | INF-03, ADM-05
 | 
CNT-05
 | Темы: разбивка слов и вычитка 20 тем
 | Этап 0 / MVP
 | Методист + Backend (скрипт)
 | CNT-02, CNT-03
 | 
CNT-06
 | Грамматика и стартовый тест
 | MVP
 | Методист
 | CNT-01
 | 
ADM-01
 | Доступ в админку и журнал действий
 | MVP
 | Backend
 | BE-01, BE-02, BE-03, INF-06
 | 
ADM-02
 | Каркас интерфейса админки
 | MVP
 | Frontend
 | FE-01, FE-02, ADM-01
 | 
ADM-03
 | Реферальные ссылки: бэкенд
 | MVP
 | Backend
 | BE-02, ADM-01
 | 
ADM-04
 | Реферальные ссылки: интерфейс
 | MVP
 | Frontend
 | ADM-02, ADM-03, AN-07
 | 
ADM-05
 | Импорт контента
 | MVP
 | Backend + Frontend
 | ADM-01, ADM-02, CNT-01
 | 
ADM-06
 | Настройки и журнал действий
 | MVP
 | Backend + Frontend
 | ADM-01, ADM-02, BE-02
 | 
ADM-07
 | Экран «Дашборд»
 | MVP
 | Frontend
 | ADM-02, AN-04
 | 
ADM-08
 | Экран «Активность»
 | MVP
 | Frontend
 | ADM-02, AN-05
 | 
ADM-09
 | Экран «Пользователи и когорты»
 | MVP
 | Frontend
 | ADM-02, AN-06
 | 
AN-01
 | Хранилище событий и приём клиентских событий
 | MVP
 | Backend
 | BE-01, BE-02
 | 
AN-02
 | Агрегаты активности и сессий
 | MVP
 | Backend
 | AN-01
 | 
AN-03
 | Отток, возвраты и блокировка бота
 | MVP
 | Backend
 | AN-02, BOT-01
 | 
AN-04
 | Отчёт «Дашборд»: GET /admin/overview
 | MVP
 | Backend
 | AN-02, AN-03, ADM-01
 | 
AN-05
 | Отчёт «Активность»: динамика и распределения
 | MVP
 | Backend
 | AN-02, ADM-01
 | 
AN-06
 | Отчёты «Движение аудитории», «Источники» и «Когорты»
 | MVP
 | Backend
 | AN-03, BE-04, ADM-01
 | 
AN-07
 | Статистика реферальных ссылок
 | MVP
 | Backend
 | BE-04, ADM-03, AN-02
 | 
AN-08
 | Экспорт отчётов в CSV
 | MVP
 | Backend
 | AN-04, AN-05, AN-06, AN-07
 | 
AN-09
 | Сверка отчётов с контрольными SQL-запросами
 | MVP
 | Backend + QA
 | AN-04, AN-05, AN-06, AN-07
 | 
S2-01
 | Напоминания в боте
 | Этап 2
 | Backend + Frontend
 | BOT-01, BE-05, BE-13, FE-11
 | 
S2-02
 | Достижения
 | Этап 2
 | Backend + Frontend + Дизайнер
 | BE-12, BE-14, FE-10
 | 
S2-03
 | Админка: список и карточка пользователя
 | Этап 2
 | Backend + Frontend
 | ADM-01, ADM-02, AN-02
 | 
S2-04
 | Роль «Контент-менеджер» и редактор контента
 | Этап 2
 | Backend + Frontend
 | ADM-05, S2-03
 | 
S2-05
 | Редирект /r/{code} для подсчёта кликов
 | Этап 2
 | Backend
 | ADM-03, AN-07
 | 
S2-06
 | «Пригласи друга»
 | Этап 2
 | Backend + Frontend
 | BE-04, FE-10
 | 
S2-07
 | Поделиться результатом
 | Этап 2
 | Frontend + Backend
 | FE-08, BE-12, S2-06
 | 
S2-08
 | Добавление на домашний экран
 | Этап 2
 | Frontend
 | FE-05, FE-12
 | 
S2-09
 | Заморозка серии
 | Этап 2
 | Backend + Frontend
 | BE-12, FE-05
 | 
S2-10
 | Метрики методики в админке
 | Этап 2
 | Backend + Frontend
 | BE-09, BE-11, AN-02, ADM-02
 | 
## Эпик INF. Инфраструктура и качество
Эпик готовит окружения, CI/CD, хранилище, мониторинг и бэкапы до начала разработки фич; задачи QA закрывают Definition of Done MVP (раздел 13 ТЗ). Сервер у заказчика уже есть за рубежом, поэтому базовый вариант — Docker Compose на этом сервере; managed PostgreSQL и Redis — опция, если сервер не тянет нагрузку.
### INF-01. Монорепозиторий, линтеры и CI
Этап: 0 · Исполнитель: Backend (DevOps) · Зависит от: — · ТЗ: 10 «Окружения», 12
#### Описание задачи
Создать монорепозиторий с пакетами `apps/miniapp` (React + Vite), `apps/admin` (админ-панель, тот же стек), `apps/api` (NestJS, включая модуль бота на grammY), `packages/api-types` (типы, сгенерированные из OpenAPI), `tools/content-pipeline` (скрипты сборки контента).
Настроить CI в GitHub Actions: линт, проверка типов, unit-тесты, сборка, генерация OpenAPI-типов.
#### Функциональные требования
Менеджер пакетов pnpm workspaces; Node.js LTS (версия фиксируется в `.nvmrc` и `engines`).
ESLint + Prettier с общей конфигурацией; TypeScript `strict: true` во всех пакетах.
CI запускается на каждый pull request и push в `main`: `lint`, `typecheck`, `test`, `build`.
Ветка `main` защищена: merge только после зелёного CI и одного ревью.
Секреты в репозиторий не коммитятся; в корне есть `.env.example` со всеми переменными без значений.
Отчёт о покрытии unit-тестами публикуется в CI; порог 80% для модулей XP, streak, FSRS, проверки initData, атрибуции (ТЗ, раздел 10 «Качество»).
#### Алгоритм работы
Разработчик открывает pull request.
CI устанавливает зависимости с кешем pnpm.
CI выполняет `lint` → `typecheck` → `test --coverage` → `build` по пакетам.
Если покрытие критичных модулей ниже 80%, шаг `test` падает.
При зелёном CI и одобрении ревьюера PR сливается в `main`; это запускает деплой на staging (INF-02).
#### Пример JSON
Фрагмент корневого `package.json`:
```
{
  "name": "english-bot",
  "private": true,
  "packageManager": "pnpm@9.15.0",
  "engines": { "node": ">=22" },
  "scripts": {
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck",
    "test": "pnpm -r test",
    "build": "pnpm -r build",
    "gen:api-types": "pnpm --filter api-types generate"
  }
}
```
#### Критерии приемки
Репозиторий содержит пакеты `apps/miniapp`, `apps/admin`, `apps/api`, `packages/api-types`, `tools/content-pipeline`.
PR с ошибкой линтера или типов не может быть слит: CI красный, кнопка merge недоступна.
CI проходит за ≤ 10 минут на проекте-каркасе.
`.env.example` содержит все переменные, которые читает код (проверяется скриптом в CI).
Порог покрытия 80% для критичных модулей проверен на искусственно непокрытом коде: CI падает.
### INF-02. Окружения dev/staging/production и деплой
Этап: 0 · Исполнитель: Backend (DevOps) · Зависит от: INF-01 · ТЗ: 10, 12
#### Описание задачи
Развернуть staging и production на имеющемся зарубежном сервере (Docker Compose): api (с модулем бота), worker (BullMQ), PostgreSQL, Redis, reverse proxy с HTTPS.
Настроить CD: автодеплой staging из `main`, production — по ручному подтверждению.
#### Функциональные требования
Каждый сервис собирается в отдельный Docker-образ и публикуется в реестр с тегом коммита.
Staging и production изолированы: отдельные БД, Redis, домены, боты (INF-06) и секреты.
HTTPS на всех доменах (Let's Encrypt, автопродление); HTTP перенаправляется на HTTPS.
Домены: `app.<домен>` (Mini App), `admin.<домен>` (админка), `api.<домен>` (API и webhook); для staging — с префиксом `staging-`.
Миграции БД применяются автоматически перед стартом новой версии api; при ошибке миграции деплой останавливается, старая версия продолжает работать.
Деплой production без простоя: новая версия api поднимается, проходит `/health`, затем старая гасится.
CORS API разрешает только домены Mini App и админки своего окружения.
Секреты (`BOT_TOKEN`, `JWT_SECRET`, `DATABASE_URL`, S3-ключи, `ADMIN_TELEGRAM_IDS`, `TELEGRAM_WEBHOOK_SECRET`) хранятся в GitHub Environments secrets и передаются в контейнеры через переменные окружения.
Логи reverse proxy не содержат IP-адресов клиентов (раздел 10.1 ТЗ): формат лога без `$remote_addr`.
#### Алгоритм работы
Merge в `main` → GitHub Actions собирает образы и пушит их в реестр.
Job `deploy-staging` по SSH обновляет сервисы на сервере: `pull` → `migrate` → `up -d` → проверка `GET /api/v1/health`.
Если `/health` не ответил 200 за 60 с, выполняется откат на предыдущий тег и отправляется алерт.
Для production владелец нажимает «Approve» в GitHub Environment `production`; дальше шаги 2–3.
#### Пример JSON
Ответ `GET /api/v1/health`, по которому проверяется деплой:
```
{
  "status": "ok",
  "version": "1.4.2+a1b2c3d",
  "checks": { "db": "ok", "redis": "ok" },
  "time": "2026-12-13T11:00:00Z"
}
```
#### Критерии приемки
Merge в `main` за ≤ 15 минут выкатывает новую версию на staging без ручных действий.
Деплой production не стартует без ручного подтверждения в GitHub.
Ошибочная миграция (проверено на staging) останавливает деплой, предыдущая версия продолжает отвечать на `/health`.
Запрос к API с Origin чужого домена получает отказ CORS.
`http://` на всех доменах перенаправляется на `https://`, сертификаты валидны.
В логах reverse proxy и api нет IP-адресов клиентов (проверка поиском по логам staging за сутки).
### INF-03. Объектное хранилище и CDN
Этап: 0 · Исполнитель: Backend (DevOps) · Зависит от: INF-02 · ТЗ: 5.1 FR-C6, 12
#### Описание задачи
Подключить S3-совместимое хранилище и CDN для аудио, изображений и статики Mini App и админки.
#### Функциональные требования
Бакеты: `media` (аудио, изображения слов) и `static` (сборки фронтенда); отдельные для staging и production.
Файлы в `media` доступны на чтение публично через CDN, запись — только ключом сервиса контент-пайплайна и api.
Ключи медиа: `audio/words/{word_id}-{hash}.mp3`, `audio/examples/{example_id}-{hash}.mp3`, `images/words/{word_id}-{hash}.webp`; хеш содержимого в имени позволяет кешировать навсегда.
Заголовки кеша: медиа — `Cache-Control: public, max-age=31536000, immutable`; `index.html` фронтенда — `no-cache`.
CDN отдаёт `Content-Type: audio/mpeg` для mp3 и поддерживает HTTP Range (нужно для аудио в iOS).
#### Алгоритм работы
Сервис загрузки получает файл, считает хеш содержимого и кладёт файл в бакет через S3 API.
В БД сохраняется публичный URL вида `https://cdn.<домен>/audio/words/123-9f2c.mp3`.
Клиент проигрывает аудио напрямую с CDN.
#### Пример JSON
Переменные окружения хранилища (в виде JSON для наглядности):
```
{
  "S3_ENDPOINT": "https://s3.example-provider.com",
  "S3_BUCKET_MEDIA": "eb-prod-media",
  "S3_BUCKET_STATIC": "eb-prod-static",
  "CDN_BASE_URL": "https://cdn.example.com",
  "S3_ACCESS_KEY_ID": "]]><secret>",
  "S3_SECRET_ACCESS_KEY": "<secret>"
}
```
#### Критерии приемки
Загруженный тестовый mp3 открывается по CDN-URL и проигрывается в Telegram на iOS и Android.
Ответ CDN на mp3 содержит `Cache-Control: public, max-age=31536000, immutable` и поддерживает `Range`.
Запись в бакет без ключа возвращает 403.
Новая сборка фронтенда видна пользователям сразу после деплоя: кеш `index.html` не мешает.
### INF-04. Наблюдаемость: логи, метрики, Sentry, алерты
Этап: 0 · Исполнитель: Backend (DevOps) + Frontend · Зависит от: INF-02, BE-01 · ТЗ: 10 «Наблюдаемость», 10.1
#### Описание задачи
Настроить структурированные логи, метрики Prometheus + Grafana, Sentry для api, worker, Mini App и админки, uptime-мониторинг и алерты в Telegram-чат команды.
#### Функциональные требования
Логи api и worker — JSON в stdout с полями `level`, `time`, `request_id`, `user_id` (внутренний), `route`, `status`, `duration_ms`.
Запрещено логировать: `initData`, JWT, Telegram ID, токен бота, IP-адрес. Логгер маскирует эти поля по списку ключей.
Метрики: RPS, доля ошибок 5xx, латентность p50/p95/p99 по маршрутам, длина очередей BullMQ, число упавших задач.
Sentry: в событие передаётся только внутренний `user_id`; `sendDefaultPii: false`; IP не сохраняется.
Алерты в Telegram-чат команды: 5xx > 2% за 5 минут; p95 пользовательских методов > 300 мс 10 минут подряд; `/health` недоступен 2 минуты подряд; упавших задач worker > 10 за час; бэкап не выполнен (INF-05).
Uptime-проверка `/health` и Mini App раз в минуту.
#### Алгоритм работы
Каждый запрос получает `request_id` (заголовок `X-Request-Id` или новый UUID); он пишется во все логи запроса и возвращается в ответе.
Prometheus собирает `/metrics` api и worker (эндпоинт закрыт от внешней сети).
Правила Grafana проверяют пороги и шлют алерт через бота мониторинга в чат команды.
#### Пример JSON
Строка лога api:
```
{
  "level": "info",
  "time": "2026-12-13T11:02:03.120Z",
  "request_id": "7f1c2a9e-3b4d-4c5e-8f60-1a2b3c4d5e6f",
  "user_id": 10452,
  "route": "POST /api/v1/sessions/:id/answers",
  "status": 200,
  "duration_ms": 42
}
```
#### Критерии приемки
В Grafana есть дашборд с RPS, ошибками, p95 по маршрутам и очередями.
Искусственная ошибка 500 на staging появляется в Sentry с `user_id`, без IP и Telegram ID.
Остановка api на staging приводит к алерту в чат ≤ 3 минут.
Поиск по логам staging за сутки не находит initData, JWT и Telegram ID.
`/metrics` недоступен из внешней сети.
### INF-05. Бэкапы БД и проверка восстановления
Этап: 0 · Исполнитель: Backend (DevOps) · Зависит от: INF-02, INF-03 · ТЗ: 10 «Надёжность данных», 13 DoD
#### Описание задачи
Ежедневный бэкап PostgreSQL с хранением 14 дней и ежемесячная автоматическая проверка восстановления.
#### Функциональные требования
Ежедневный полный бэкап (`pg_dump -Fc`) в 03:00 Europe/Moscow в отдельный бакет `backups` (не тот, где медиа), с шифрованием на стороне сервера.
Хранение 14 дней: бэкапы старше удаляются правилом жизненного цикла бакета.
Ежемесячная проверка: восстановление последнего бэкапа во временную БД, контрольный запрос (число строк `users`, `xp_ledger`), удаление временной БД.
Результат каждого бэкапа и проверки пишется в метрики; неуспех — алерт (INF-04).
#### Алгоритм работы
Cron-задача запускает `pg_dump` и загружает файл `backup-YYYY-MM-DD.dump` в бакет.
Сохраняет время успеха в метрику `backup_last_success_timestamp`.
1-го числа месяца задача проверки скачивает последний дамп, выполняет `pg_restore` во временную БД и сравнивает число строк с числом, записанным при создании бэкапа (допуск 0%).
#### Пример JSON
Отчёт задачи проверки восстановления:
```
{
  "backup_file": "backup-2026-12-01.dump",
  "restored": true,
  "duration_s": 184,
  "row_counts": { "users": 10234, "xp_ledger": 801233 },
  "checked_at": "2026-12-01T04:10:00Z"
}
```
#### Критерии приемки
В бакете `backups` лежат бэкапы за последние 14 дней и нет более старых.
Ручной запуск проверки восстановления проходит успешно, отчёт сохранён.
Отключение доступа к бакету приводит к алерту о неуспешном бэкапе.
Процедура восстановления описана в README и выполнена один раз вручную до запуска (DoD).
### INF-06. Регистрация ботов и Mini App в BotFather
Этап: 0 · Исполнитель: Backend · Зависит от: INF-02 · ТЗ: 7.1
#### Описание задачи
Создать боты production и staging, зарегистрировать Mini App (`/newapp`), назначить главный Mini App и кнопку меню, настроить webhook.
#### Функциональные требования
Два бота: production и staging (отдельные токены, имена, Mini App).
Для каждого бота: `/newapp` с коротким именем приложения, URL Mini App своего окружения; Main Mini App включён (кнопка «Открыть» в профиле бота).
Кнопка меню бота открывает Mini App.
Webhook: `setWebhook` на `https://api.<домен>/api/v1/telegram/webhook` с `secret_token` из `TELEGRAM_WEBHOOK_SECRET`; `allowed_updates`: `message`, `my_chat_member`.
Имена бота и приложения фиксируются в конфигурации (`BOT_USERNAME`, `MINIAPP_SHORT_NAME`); из них строятся реферальные ссылки (ADM-03).
#### Алгоритм работы
Владелец создаёт ботов в @BotFather и передаёт токены через менеджер секретов.
Скрипт `tools/setup-bot` вызывает `setWebhook`, `setChatMenuButton`, `setMyCommands` (`/start`).
Скрипт выводит результат `getWebhookInfo` для проверки.
#### Пример JSON
Тело запроса `setWebhook`:
```
{
  "url": "https://api.example.com/api/v1/telegram/webhook",
  "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
  "allowed_updates": ["message", "my_chat_member"],
  "drop_pending_updates": false
}
```
#### Критерии приемки
Ссылки `https://t.me/<bot>/<app>` и `https://t.me/<bot>?startapp` открывают Mini App нужного окружения.
`getWebhookInfo` показывает правильный URL и `pending_update_count` = 0 после `/start`.
Staging-бот открывает только staging Mini App, production-бот — только production.
Токены ботов отсутствуют в репозитории и логах.
### QA-01. Тест-матрица и e2e-тесты ключевых сценариев
Этап: MVP · Исполнитель: QA / Frontend · Зависит от: FE-04, FE-08, FE-09, ADM-04 · ТЗ: 10 «Качество», «Совместимость», 13 DoD
#### Описание задачи
Автоматизировать e2e-сценарии: онбординг, урок, рейтинг, создание реферальной ссылки; составить и пройти ручную тест-матрицу клиентов Telegram.
#### Функциональные требования
E2E (Playwright) запускаются против staging с тестовой подписью initData (режим из BE-03), в CI по ночам и перед релизом production.
Сценарии: (а) новый пользователь проходит онбординг и попадает на главную; (б) урок слов от старта до итогов, XP начислен; (в) недельный рейтинг показывает пользователя после урока; (г) админ создаёт реферальную ссылку, новый пользователь входит по ней, ссылка показывает 1 новую регистрацию.
Ручная тест-матрица: Telegram iOS, Android, Desktop (Windows, macOS), Web (web.telegram.org); светлая и тёмная тема; ширина 320 px и 430 px.
Отчёт матрицы хранится в репозитории (`docs/qa/matrix-<версия>.md`).
#### Алгоритм работы
Тест создаёт пользователя с новым тестовым Telegram ID и подписывает initData тестовым ключом.
Проходит сценарий через UI Mini App в эмулированном мобильном браузере.
Проверяет результат через UI и через API (например, `GET /api/v1/me/stats`).
После прогона тестовые пользователи удаляются через `DELETE /api/v1/me`.
#### Пример JSON
Фикстура тестового пользователя:
```
{
  "telegram_id": 900000001,
  "start_param": "ref_TEST1234",
  "expected": { "is_new": true, "acquisition_source": "referral" }
}
```
#### Критерии приемки
Четыре e2e-сценария проходят на staging три ночи подряд без падений.
Тест-матрица пройдена на iOS, Android, Telegram Desktop и Web; критичных дефектов нет (DoD).
Отчёт матрицы с версиями клиентов Telegram сохранён в репозитории.
### QA-02. Нагрузочное тестирование
Этап: MVP · Исполнитель: Backend · Зависит от: BE-10, BE-11, BE-12, BE-13, BE-15 · ТЗ: 10 «Производительность», «Нагрузка»
#### Описание задачи
Проверить, что API выдерживает 200 запросов/с при профиле 10 000 DAU с p95 ≤ 300 мс для пользовательских методов и ≤ 2 с для отчётов админки.
#### Функциональные требования
Сценарий k6: `POST /auth` → `GET /home` → `POST /sessions` → 10 × `POST /sessions/{id}/answers` → `POST /sessions/{id}/finish` → `GET /leaderboard`.
Тестовые данные: 100 000 пользователей, 3 месяца событий (~30 млн строк `events`).
Нагрузка: разгон до 200 rps за 5 минут, удержание 15 минут.
Параллельно 5 rps на отчёты админки (`/admin/activity`, `/admin/retention`).
#### Алгоритм работы
Сгенерировать тестовые данные скриптом на отдельном стенде (не production).
Запустить k6, собрать метрики из Grafana.
При превышении порогов найти узкие места (EXPLAIN, индексы, кеш) и повторить.
#### Пример JSON
Пороговые значения k6:
```
{
  "thresholds": {
    "http_req_duration{group:user}": ["p(95)<300"],
    "http_req_duration{group:admin}": ["p(95)<2000"],
    "http_req_failed": ["rate<Критерии приемки
При 200 rps в течение 15 минут p95 пользовательских методов ≤ 300 мс, доля ошибок < 1%.
p95 отчётов админки ≤ 2 с на наборе 30 млн событий.
Отчёт с графиками и найденными узкими местами приложен к задаче.
## Эпик BE. Бэкенд: ядро обучения
Эпик реализует пользовательский REST API `/api/v1` (раздел 9.1 ТЗ): авторизацию, профиль, каталог, уроки, интервальное повторение, XP, streak и рейтинг. Все форматы ответов, имена полей и коды ошибок задаёт раздел «Соглашения» в обзоре; при расхождении задача правится под соглашения.
### BE-01. Каркас backend, формат ошибок, OpenAPI
Этап: 0 · Исполнитель: Backend · Зависит от: INF-01 · ТЗ: 9, 12
#### Описание задачи
Создать каркас NestJS-приложения: конфигурация из переменных окружения, единый формат ошибок, валидация DTO, генерация OpenAPI 3, `GET /api/v1/health`, подключение PostgreSQL (ORM Prisma или Drizzle) и Redis, очередь BullMQ и процесс worker.
#### Функциональные требования
Все маршруты под префиксом `/api/v1`.
Ошибки отдаются в формате `{"error": {"code", "message", "details"?}}`; коды HTTP: 400, 401, 403, 404, 409, 410, 413, 422, 429, 500, 503. `code` — машиночитаемая строка в UPPER_SNAKE_CASE из общего справочника (см. «Соглашения»).
Входные DTO валидируются; лишние поля отклоняются (400 `VALIDATION_ERROR` со списком полей в `details`).
OpenAPI-спецификация генерируется из кода и публикуется на `/api/v1/openapi.json` (на production — только для администраторов); из неё собирается пакет `packages/api-types`.
Конфигурация валидируется при старте; если обязательной переменной нет, процесс не стартует и пишет, какой именно.
Процесс worker (BullMQ) запускается из того же кода отдельной командой; расписания задач (cron) регистрируются только в worker.
`GET /api/v1/health` проверяет БД и Redis; без авторизации.
Время в API — ISO 8601 в UTC (`2026-12-13T11:00:00Z`); даты без времени — `YYYY-MM-DD`.
#### Алгоритм работы
Запрос проходит middleware `request_id` → логгер → guard авторизации (BE-03) → валидация DTO → контроллер.
Любое исключение перехватывается глобальным фильтром и превращается в стандартный формат ошибки; 500 отправляется в Sentry.
При сборке CI генерирует `openapi.json` и проверяет, что `packages/api-types` обновлён (diff пустой).
#### Пример JSON
Ошибка валидации:
```
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные параметры запроса",
    "details": [
      { "field": "daily_goal_min", "issue": "must be one of 5, 10, 15" }
    ]
  }
}
```
#### Критерии приемки
Запрос с лишним полем возвращает 400 `VALIDATION_ERROR` с именем поля в `details`.
Необработанное исключение возвращает 500 в стандартном формате без стека вызовов и попадает в Sentry.
`openapi.json` содержит все реализованные маршруты; CI падает, если типы в `packages/api-types` устарели.
Без `DATABASE_URL` процесс не стартует и пишет понятную ошибку.
`GET /api/v1/health` возвращает 200 при живых БД и Redis и 503, если одна из зависимостей недоступна.
### BE-02. Схема БД и миграции MVP
Этап: 0 · Исполнитель: Backend · Зависит от: BE-01 · ТЗ: 8, 10.1, 16.2
#### Описание задачи
Создать миграции всех таблиц MVP по разделу 8 ТЗ с дополнениями, найденными при декомпозиции (поля streak, источники контента, элементы попытки, активность по часам).
#### Функциональные требования
Все даты-время — `timestamptz` в UTC; служебные `created_at`, `updated_at` во всех таблицах.
`users`: `id`, `telegram_id` (unique, nullable после удаления), `nickname` (unique), `avatar_seed`, `role` (`user`/`admin`/`content`_manager; content_manager используется с этапа 2, S2-04), `level` (`A1`–`B2`), `goal` (`travel`/`work`/`study`/`self`), `daily_goal_min` (5/10/15), `timezone` (IANA, по умолчанию `Europe/Moscow`), `reminder_time`, `reminders_enabled`, `leaderboard_visible`, `acquisition_source` (`organic`/`referral`/`organic_inactive_link`), `referral_link_id`, `onboarding_completed_at`, `xp_total`, `current_streak`, `best_streak`, `last_streak_date`, `lifecycle_state` (`active`/`churned`/deleted, см. AN-03), `is_blocked`, `bot_blocked`, `first_seen_at`, `last_active_at`, `deleted_at`.
Контент: `topics` (+ `description_ru`), `words` (+ `frequency_rank`, `source`, `license`, `author`, `source_url`), `word_examples` (`id`, `word_id`, `text_en`, `text_ru`, `audio_url`, `source`, `license`, `author`, `source_url`, `sort_order`), `topic_words`, `grammar_sections` (+ `cheatsheet_md`), `grammar_lessons` (+ `is_comparison`), `exercises` (+ `purpose`: `lesson`/`placement`, `level`).
Прогресс: `user_words` (поля FSRS по ТЗ + `state` FSRS), `user_grammar_progress` (`user_id`, `lesson_id`, `status` `not_started`/`failed`/`passed`, `best_accuracy`, `passed_at`), `lesson_attempts` (+ `status` `active`/`finished`/`expired`, `expires_at`), `attempt_items` (`id`, `attempt_id`, `position`, `type`, `word_id`, `exercise_id`, `payload` jsonb, `correct_answers` jsonb, `is_retry`), `answers` (`id`, `attempt_id`, `attempt_item_id` unique, `answer`, `is_correct`, `time_ms`, `xp_eligible`, `answered_at`), `xp_ledger`, review_logs (id, user_id, word_id, attempt_id, rating again/hard/good/easy, state_before, elapsed_days, scheduled_days, reviewed_at — журнал FSRS для анализа методики, S2-10), `user_daily_stats` (`user_id`, `date` в часовом поясе пользователя, `xp`, `lessons`, `words_learned`, `study_seconds`, `correct`, `total`, `goal_met`).
Рейтинг и рефералы: `leaderboard_periods` (+ `reached_at`), `referral_links`, `referral_events` (`type`: `click`/`open`/`signup`).
Аналитика: `events` (партиции по месяцам), `app_sessions`, `user_activity_hourly`, `user_lifecycle_events` (описаны в AN-01…AN-03).
Служебные: `admin_audit_log`, `settings`, `suspicious_activity` (`id`, `user_id`, `type`, `details` jsonb, `created_at`), `content_imports`.
Индексы из раздела 8 ТЗ + `user_activity_hourly (hour_start)`, `user_activity_hourly (user_id, hour_start)`, `lesson_attempts (user_id, status)`.
Telegram ID хранится только в `users`; во всех остальных таблицах — только внутренний `user_id`.
Сид-миграция заполняет `settings` значениями по умолчанию (см. ADM-06).
#### Алгоритм работы
Миграции версионируются в репозитории и применяются при деплое (INF-02).
Перед применением на production миграция прогоняется на копии staging-БД.
Обратная совместимость: удаление и переименование столбцов — в две миграции (сначала код перестаёт читать поле, затем поле удаляется).
#### Пример JSON
Значения `settings` по умолчанию:
```
{
  "churn_threshold_days": 14,
  "report_timezone": "Europe/Moscow",
  "xp_rules": {
    "new_word_correct": 10,
    "review_correct": 5,
    "grammar_correct": 10,
    "lesson_bonus": 20,
    "daily_cap": 2000,
    "min_answer_ms": 300
  },
  "fsrs": { "request_retention": 0.9, "fast_ms": 2500, "slow_ms": 10000 }
}
```
#### Критерии приемки
Миграции применяются на пустую БД и откатываются без ошибок.
Все таблицы и поля из пунктов 2–7 существуют; ERD-диаграмма приложена в `docs/db.md`.
Telegram ID есть только в `users` (проверка запросом к `information_schema`).
`events` создаётся как партиционированная таблица; партиции на текущий и следующий месяц созданы.
Сид `settings` содержит значения из примера.
### BE-03. Авторизация по initData и JWT
Этап: MVP · Исполнитель: Backend · Зависит от: BE-02 · ТЗ: 7.2, 9.1, 10 «Безопасность», 10.1
#### Описание задачи
Реализовать `POST /api/v1/auth`: проверка подписи initData, upsert пользователя по Telegram ID, выдача JWT на 1 час, событие `app_open`. Остальные методы принимают `Authorization: Bearer <JWT>`.
#### Функциональные требования
Клиент передаёт initData в заголовке `Authorization: tma <initData>`; тело — `{app_session_id, platform}`.
Подпись проверяется по алгоритму раздела 7.2 ТЗ: `secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token)`, сравнение `hash` устойчивым к таймингу способом.
`auth_date` старше 24 часов → 401 `INIT_DATA_EXPIRED`; неверная подпись → 401 `INIT_DATA_INVALID`.
Из initData используются только `user.id` и `start_param`. Имя, username, фото, язык не сохраняются и не логируются.
Новый пользователь получает псевдоним вида «Животное-NNNN» (словарь 50 животных × 4 цифры, уникальность проверяется, до 5 попыток), случайный `avatar_seed`, `level = A1`, `daily_goal_min = 10`, `timezone = Europe/Moscow`.
Если `telegram_id` есть в `ADMIN_TELEGRAM_IDS`, роль выставляется `admin` при каждом входе.
Заблокированный пользователь (`is_blocked`) получает 403 `USER_BLOCKED`.
JWT (HS256, `JWT_SECRET`) содержит `sub` (внутренний id), `role`, `exp` = +3600 с. При 401 `TOKEN_EXPIRED` клиент повторяет `POST /auth`. Запрос без токена или с невалидной подписью JWT → 401 UNAUTHORIZED.
Каждый вызов `/auth` пишет событие `app_open` (`platform`, `start_param`, `is_new`) и создаёт запись `app_sessions`; новый пользователь — также `user_registered`.
Режим разработки: при `AUTH_DEV_MODE=true` принимается initData, подписанная тестовым ключом `DEV_BOT_TOKEN`. На production флаг запрещён: при `NODE_ENV=production` и `AUTH_DEV_MODE=true` процесс не стартует.
Обработка `start_param` — в BE-04.
#### Алгоритм работы
Разобрать initData как query-строку, извлечь `hash`, собрать data-check-string из остальных пар, отсортированных по ключу, через `\n`.
Проверить подпись и `auth_date`.
Найти пользователя по `telegram_id`; если нет — создать (`is_new = true`) в транзакции с обработкой гонки (unique-конфликт → повторное чтение).
Вызвать обработку `start_param` (BE-04).
Обновить `role` по `ADMIN_TELEGRAM_IDS`; записать события; выпустить JWT.
Вернуть профиль (формат как `GET /me`, BE-05), `is_new`, `onboarding_required = onboarding_completed_at IS NULL`.
#### Пример JSON
Запрос `POST /api/v1/auth` (заголовок `Authorization: tma query_id=...&user=...&auth_date=...&hash=...`), тело:
```
{ "app_session_id": "4b8f0f8e-2d1c-4c9a-9a51-3f8f6a0c2b11", "platform": "ios" }
```
Ответ 200:
```
{
  "access_token": "eyJhbGciOiJIUzI1NiJ9...",
  "expires_in": 3600,
  "is_new": true,
  "onboarding_required": true,
  "user": {
    "id": 10452,
    "nickname": "Сова-4821",
    "avatar_seed": "a9f3c1",
    "role": "user",
    "level": "A1",
    "goal": null,
    "daily_goal_min": 10,
    "timezone": "Europe/Moscow",
    "reminder_time": null,
    "reminders_enabled": false,
    "leaderboard_visible": true,
    "onboarding_completed": false,
    "xp_total": 0,
    "streak": { "current": 0, "best": 0 }
  }
}
```
#### Критерии приемки
Unit-тесты: валидная подпись, изменённый параметр, чужой токен бота, `auth_date` 24 ч + 1 с, пустой `hash` — покрытие модуля ≥ 80%.
После входа в `users` нет имени, username, фото и языка; в логах нет initData (проверка grep).
Два параллельных первых входа одного Telegram ID создают одного пользователя.
Telegram ID из `ADMIN_TELEGRAM_IDS` получает `role = admin`; после удаления из списка и повторного входа — `user`.
Запрос к любому методу с истёкшим JWT возвращает 401 `TOKEN_EXPIRED`.
Каждый вызов `/auth` создаёт ровно одно событие `app_open`; первый — также `user_registered`.
Сервер с `NODE_ENV=production` и `AUTH_DEV_MODE=true` не стартует.
### BE-04. Реферальная атрибуция при входе
Этап: MVP · Исполнитель: Backend · Зависит от: BE-03, ADM-03 · ТЗ: 4 AS-03/AS-04, 7.3
#### Описание задачи
Обработать `start_param` вида `ref_<code>` при каждом `POST /auth`: записать открытие по ссылке и закрепить нового пользователя за ссылкой по модели first touch.
#### Функциональные требования
`start_param` берётся только из проверенной initData; параметры URL клиента не используются.
Формат: `ref_` + код 8–12 символов `[A-Za-z0-9_-]`. Иной формат игнорируется (событие `app_open` сохраняет `start_param` для анализа).
Ссылка найдена → событие `referral_events(type=open, is_new_user)` и событие `referral_open`.
Пользователь новый и ссылка `active`, срок не истёк → `users.referral_link_id = link.id`, `acquisition_source = referral`, `referral_events(type=signup)`, событие `referral_signup`.
Пользователь новый, ссылка `paused`, `archived` или истекла → `acquisition_source = organic_inactive_link`, `referral_link_id` остаётся пустым; открытие засчитывается ссылке.
Пользователь новый без ссылки или с неизвестным кодом → `acquisition_source = organic`.
Существующий пользователь: только событие open; `referral_link_id` и `acquisition_source` никогда не перезаписываются.
#### Алгоритм работы
BE-03 передаёт `user`, `is_new`, `start_param`.
Если `start_param` не начинается с `ref_` — для нового пользователя выставить `organic`, конец.
Найти ссылку по коду (кеш в Redis на 60 с).
Выполнить пункты 3–7 ФТ в той же транзакции, что и создание пользователя.
#### Пример JSON
Запись `referral_events` и событие аналитики для нового пользователя по активной ссылке:
```
{
  "referral_event": { "link_id": 7, "user_id": 10452, "type": "signup", "is_new_user": true, "created_at": "2026-12-13T11:05:00Z" },
  "event": { "name": "referral_signup", "user_id": 10452, "props": { "link_id": 7 } }
}
```
#### Критерии приемки
Новый пользователь по активной ссылке: `acquisition_source = referral`, `referral_link_id` = id ссылки, есть события open и signup.
Существующий пользователь по другой ссылке: `referral_link_id` не изменился, у новой ссылки +1 открытие и 0 регистраций.
Новый пользователь по приостановленной ссылке: `acquisition_source = organic_inactive_link`, у ссылки +1 открытие, 0 регистраций.
Неизвестный код и `start_param` без префикса не вызывают ошибок; пользователь — `organic`.
Unit-тесты атрибуции покрывают пункты 3–7 ФТ, покрытие модуля ≥ 80%.
### BE-05. Профиль и настройки: GET/PATCH /me
Этап: MVP · Исполнитель: Backend · Зависит от: BE-03 · ТЗ: 3 US-01, US-06, 5.3 FR-R3, 6 «Настройки»
#### Описание задачи
Реализовать чтение и изменение профиля и настроек: псевдоним, уровень, цель, дневная цель, часовой пояс, время и включение напоминаний, участие в рейтинге.
#### Функциональные требования
`GET /api/v1/me` возвращает объект `user` (формат как в ответе `/auth`, BE-03). Telegram ID не возвращается.
`PATCH /api/v1/me` принимает любое подмножество полей: `nickname`, `level`, `goal`, `daily_goal_min`, `timezone`, `reminder_time`, `reminders_enabled`, `leaderboard_visible`.
`nickname`: 3–20 символов, буквы (кириллица, латиница), цифры, пробел, `-`, `_`; без пробелов по краям; уникален без учёта регистра; проходит фильтр нецензурной лексики (словарь RU + EN в конфигурации). Ошибки: 422 `NICKNAME_INVALID`, 409 `NICKNAME_TAKEN`, 422 `NICKNAME_PROFANITY`.
`level` ∈ `A1`, `A2`, `B1`, `B2`; `goal` ∈ `travel`, `work`, `study`, `self`; `daily_goal_min` ∈ 5, 10, 15; `timezone` — валидный IANA-идентификатор; `reminder_time` — `HH:MM`.
Смена `leaderboard_visible` применяется к рейтингу ≤ 1 минуты (BE-15).
Смена `timezone` влияет на streak с следующего календарного дня пользователя, уже начисленный streak не пересчитывается.
Поля напоминаний сохраняются в MVP, а отправка включается на этапе 2 (S2-01).
#### Алгоритм работы
Валидировать DTO, проверить псевдоним (формат → фильтр → уникальность).
Обновить `users` одной транзакцией.
При смене `nickname` или `leaderboard_visible` поставить задачу обновления кеша рейтинга (BE-15).
Вернуть обновлённый `user`.
#### Пример JSON
Запрос `PATCH /api/v1/me`:
```
{ "nickname": "Lisa_B1", "daily_goal_min": 15, "leaderboard_visible": false }
```
Ошибка:
```
{ "error": { "code": "NICKNAME_TAKEN", "message": "Такой псевдоним уже занят" } }
```
#### Критерии приемки
Ответ `GET /me` не содержит `telegram_id`.
Псевдонимы «ab», строка из 21 символа, «Lisa!» отклоняются с 422 `NICKNAME_INVALID`; занятый в другом регистре — 409.
Псевдоним из словаря нецензурной лексики отклоняется с 422 `NICKNAME_PROFANITY`.
`daily_goal_min = 20` отклоняется с 400 `VALIDATION_ERROR`.
После `leaderboard_visible = false` пользователь пропадает из `GET /leaderboard` ≤ 60 с.
### BE-06. Онбординг и стартовый тест
Этап: MVP · Исполнитель: Backend · Зависит от: BE-05, CNT-06 · ТЗ: 3 US-01, 15.4
#### Описание задачи
Отдать вопросы стартового теста и сохранить результат онбординга: цель, уровень (выбран вручную или определён тестом), дневная цель; поддержать пропуск.
#### Функциональные требования
`GET /api/v1/onboarding/placement-test` отдаёт 10 вопросов без правильных ответов: 4 уровня A1, 3 — A2, 3 — B1; из пула `exercises` c `purpose = placement` выбираются случайно.
`POST /api/v1/me/onboarding` принимает: `skipped`, `goal`, `daily_goal_min`, и либо `level`, либо `placement` (`test_id` + ответы).
При `skipped = true`: `level = A1`, `daily_goal_min = 10`, `goal = null`.
Определение уровня по тесту: A1-верных ≥ 3 и A2-верных ≥ 2 → A2; дополнительно B1-верных ≥ 2 → B1; иначе A1.
Ответы теста проверяются на сервере; `test_id` подписан и живёт 1 час (защита от подмены вопросов).
Записываются `onboarding_completed_at` и событие `onboarding_completed` (`level`, `goal`, `skipped`).
Повторный вызов после завершения → 409 `ONBOARDING_ALREADY_COMPLETED`; дальше уровень меняется через `PATCH /me`.
#### Алгоритм работы
Клиент запрашивает тест (если пользователь выбрал «Пройти тест»).
Клиент отправляет ответы вместе с целью и дневной целью.
Сервер проверяет `test_id`, считает верные по уровням, определяет уровень по правилу п. 4.
Сервер обновляет профиль и возвращает уровень, результат теста и рекомендованный первый урок (тот же объект, что `recommended_topic` в `GET /home`).
#### Пример JSON
Запрос `POST /api/v1/me/onboarding`:
```
{
  "skipped": false,
  "goal": "travel",
  "daily_goal_min": 10,
  "placement": {
    "test_id": "pt_9c1f2b",
    "answers": [
      { "question_id": 301, "answer": "goes" },
      { "question_id": 305, "answer": "have been" }
    ]
  }
}
```
Ответ 200:
```
{
  "level": "A2",
  "placement_result": { "correct": 6, "total": 10, "by_level": { "A1": 4, "A2": 2, "B1": 0 } },
  "recommended_topic": { "id": 3, "title": "Еда", "level": "A2", "progress_pct": 0 }
}
```
#### Критерии приемки
Ответ `GET /onboarding/placement-test` не содержит правильных ответов; распределение по уровням 4/3/3.
Таблица из 6 комбинаций верных ответов даёт ожидаемый уровень (unit-тест правила п. 4).
Пропуск онбординга сохраняет `A1`, 10 минут; `onboarding_required` в следующем `/auth` = false.
Повторный `POST /me/onboarding` возвращает 409.
Событие `onboarding_completed` записано с `skipped` true/false.
### BE-07. Каталог тем и источники контента
Этап: MVP · Исполнитель: Backend · Зависит от: BE-02, BE-09 · ТЗ: 3 US-02, 5.1, 16.2
#### Описание задачи
Реализовать `GET /api/v1/topics` (каталог с прогрессом пользователя, фильтр по уровню, поиск), `GET /api/v1/topics/{id}` (тема со словами и их статусами) и `GET /api/v1/content/sources` (атрибуция источников для экрана «Об источниках»).
#### Функциональные требования
Возвращаются только опубликованные темы (`is_published = true`), сортировка по `sort_order`.
Фильтр `level` ∈ `A1`, `A2`, `B1`, `B2` (C1 — этап 3, в MVP значений нет); поиск `q` — по `title_ru`, без учёта регистра, от 2 символов.
`progress_pct` = выученные слова темы / всего слов темы × 100, целое, округление вниз. Прогресс по слову общий для всех тем (FR-C3).
Статус слова для пользователя: нет записи в `user_words` → `new`; иначе значение `user_words.status` (`learning`/`learned`).
`GET /topics/{id}` отдаёт слова в порядке `topic_words.sort_order` с переводом, транскрипцией, аудио и статусом.
`GET /content/sources` возвращает список источников, лицензий и цитат из раздела 16 ТЗ (хранится в конфигурации контента).
Неопубликованная или несуществующая тема → 404 `TOPIC_NOT_FOUND`.
#### Алгоритм работы
Получить список тем из кеша контента (Redis, сбрасывается при импорте).
Одним запросом посчитать выученные слова пользователя по темам (`user_words` ⋈ `topic_words`).
Склеить и отдать.
#### Пример JSON
Ответ `GET /api/v1/topics?level=A1`:
```
{
  "items": [
    {
      "id": 3,
      "slug": "food",
      "title": "Еда",
      "icon": "food",
      "level": "A1",
      "words_total": 42,
      "words_learned": 12,
      "progress_pct": 28
    }
  ]
}
```
Ответ `GET /api/v1/topics/3` (фрагмент):
```
{
  "id": 3,
  "slug": "food",
  "title": "Еда",
  "description": "Продукты, блюда, кафе и магазин",
  "level": "A1",
  "words_total": 42,
  "words_learned": 12,
  "progress_pct": 28,
  "words": [
    {
      "id": 101,
      "text_en": "apple",
      "ipa": "/ˈæp.əl/",
      "translations_ru": ["яблоко"],
      "audio_url": "https://cdn.example.com/audio/words/101-9f2c.mp3",
      "status": "learned"
    }
  ]
}
```
#### Критерии приемки
Неопубликованная тема не видна в каталоге и по прямому id (404).
Слово, выученное в теме «Еда», показано выученным в другой теме, где оно тоже есть.
Поиск «ЕД» находит «Еда»; поиск из 1 символа возвращает 400.
p95 `GET /topics` ≤ 300 мс на 10 000 пользователей с прогрессом (QA-02).
`GET /content/sources` содержит все источники раздела 16 ТЗ с лицензиями.
### BE-08. Грамматика: разделы, теория, шпаргалка
Этап: MVP · Исполнитель: Backend · Зависит от: BE-02 · ТЗ: 3 US-04, US-05, 5.1 FR-C4
#### Описание задачи
Реализовать `GET /api/v1/grammar/sections` (разделы и уроки с отметкой прохождения), `GET /api/v1/grammar/lessons/{id}` (теория урока) и `GET /api/v1/grammar/cheatsheet?section=` (сводная шпаргалка раздела).
#### Функциональные требования
Разделы: `tenses` (12 времён + 2 урока-сравнения), `modals` (8 уроков + 3 сравнения); порядок уроков — по `sort_order`, заданному методикой (раздел 15.2 ТЗ).
Статус урока для пользователя: `not_started`, `failed` (была попытка < 70%), `passed` (≥ 70%); `best_accuracy` — лучшая точность.
`GET /grammar/lessons/{id}` отдаёт `theory_md` и число упражнений; упражнения выдаются только через `POST /sessions` (BE-10), правильные ответы клиенту заранее не отдаются.
Шпаргалка хранится на уровне раздела (`grammar_sections.cheatsheet_md`).
Для каждого раздела отдаётся `grammar_review_available = true`, если пройдено ≥ 2 урока раздела (смешанное повторение, раздел 15.1 ТЗ).
#### Алгоритм работы
Загрузить разделы и уроки из кеша контента.
Подмешать `user_grammar_progress` текущего пользователя.
Отдать ответ.
#### Пример JSON
Ответ `GET /api/v1/grammar/sections` (фрагмент):
```
{
  "sections": [
    {
      "id": 1,
      "type": "tenses",
      "title": "Времена",
      "lessons_total": 14,
      "lessons_passed": 2,
      "grammar_review_available": true,
      "lessons": [
        { "id": 11, "slug": "present-simple", "title": "Present Simple", "level": "A1", "is_comparison": false, "status": "passed", "best_accuracy": 0.9 },
        { "id": 12, "slug": "present-continuous", "title": "Present Continuous", "level": "A1", "is_comparison": false, "status": "failed", "best_accuracy": 0.6 }
      ]
    }
  ]
}
```
#### Критерии приемки
Раздел «Времена» содержит 14 уроков, «Модальные глаголы» — 11, в порядке раздела 15.2 ТЗ.
Ответ `GET /grammar/lessons/{id}` не содержит упражнений и правильных ответов.
После попытки с точностью 0.6 урок имеет статус `failed`, после 0.7 — `passed`; `passed` не меняется на `failed` при последующей слабой попытке.
`grammar_review_available` = true только при ≥ 2 пройденных уроках раздела.
### BE-09. Планировщик FSRS и статусы слов
Этап: MVP · Исполнитель: Backend · Зависит от: BE-02 · ТЗ: 3 US-03, 15.1
#### Описание задачи
Реализовать доменный сервис интервального повторения на ts-fsrs: автоматическая оценка ответа, расчёт следующего повторения, правила статусов `learning`/`learned`.
#### Функциональные требования
Целевое удержание `request_retention = 0.9` (из `settings.fsrs`).
Состояние слова обновляется один раз на слово за попытку — при завершении урока (BE-12) по всем ответам на это слово в попытке.
Автооценка: есть неверный ответ → Again; все верные и время последнего ответа > `slow_ms` (10 000 мс) → Hard; < `fast_ms` (2 500 мс) → Easy; иначе Good.
Статус: первое обновление создаёт запись со статусом `learning`. `correct_streak` +1 при оценке не Again, но не чаще раза в календарный день пользователя; Again → `correct_streak = 0`, статус `learning`.
`correct_streak ≥ 3` → статус `learned` (3 верных ответа подряд в 3 разные даты = на разных интервалах).
Слово `learned` продолжает повторяться по FSRS; ошибка возвращает его в `learning` (US-03).
Сервис — чистая функция без обращения к БД: `schedule(state, rating, now) → newState`; покрытие unit-тестами ≥ 80%.
#### Алгоритм работы
BE-12 собирает ответы попытки по словам.
Для каждого слова: вычислить оценку (п. 3) → вызвать `schedule` → обновить `stability`, `difficulty`, `reps`, `lapses`, `due_at`, `state`, `last_reviewed_at`; записать строку в review_logs.
Применить правила статусов (пп. 4–6), вернуть список слов, перешедших в `learned`.
#### Пример JSON
Запись `user_words` после третьего верного повторения:
```
{
  "user_id": 10452,
  "word_id": 101,
  "status": "learned",
  "state": "review",
  "stability": 12.4,
  "difficulty": 4.8,
  "reps": 5,
  "lapses": 1,
  "correct_streak": 3,
  "due_at": "2026-12-25T09:00:00Z",
  "last_reviewed_at": "2026-12-13T09:00:00Z"
}
```
#### Критерии приемки
Unit-тесты: оценки Again/Hard/Good/Easy по таблице времени; три верных ответа в один день дают `correct_streak = 1`; в три разных дня — `learned`.
Ошибка по выученному слову переводит его в `learning` и обнуляет `correct_streak`.
При Good интервал растёт от повторения к повторению; при Again `due_at` ≤ 1 суток.
Параметры `request_retention`, `fast_ms`, `slow_ms` меняются через `settings` без релиза.
### BE-10. Старт урока: POST /sessions и GET /sessions/active
Этап: MVP · Исполнитель: Backend · Зависит от: BE-07, BE-08, BE-09 · ТЗ: 3 US-02…US-05, 5.2 FR-P5, 9.1, 15.1, 15.3, 15.4
#### Описание задачи
Реализовать сборку урока на сервере: выбор слов или упражнений, генерацию заданий по словам, выдачу набора без правильных ответов. Реализовать продолжение незавершённого урока в течение 24 часов.
#### Функциональные требования
`POST /api/v1/sessions` принимает `kind`: `words` (`topic_id`, `count` 5/10/15, по умолчанию 10), `review` (без параметров), `grammar` (`lesson_id`), `grammar_review` (`section_id`).
У пользователя одна активная попытка. Новый старт переводит прежнюю активную попытку в `expired`.
`expires_at = started_at + 24 ч`; после этого попытка `expired`, ответы на неё возвращают 410 `ATTEMPT_EXPIRED`.
words: берутся `count` слов темы без записи в `user_words`, в порядке `topic_words.sort_order`. Для каждого слова — карточка знакомства (`intro_cards`) и 2 задания: узнавание (`choice_en_ru`, `choice_ru_en` или `listening`, по кругу) и воспроизведение (`spell_letters` или `fill_gap`). Сначала все задания узнавания, затем все задания воспроизведения, внутри групп — случайный порядок. Новых слов нет → 409 `TOPIC_COMPLETED`.
review: до 20 слов с `due_at ≤ now`, по возрастанию `due_at`; по одному заданию на слово. Тип задания: узнавание, если `stability < 3` дней или точность пользователя за 7 дней < 60% (раздел 15.4 ТЗ); иначе воспроизведение. Нет слов к повторению → 409 `NOTHING_TO_REVIEW`.
grammar: 10 случайных упражнений из пула урока (в пуле ≥ 10, FR-C4).
grammar_review: 10 упражнений из пройденных уроков раздела, минимум из 3 разных уроков, если пройдено ≥ 3; доступно при ≥ 2 пройденных уроках, иначе 409 `GRAMMAR_REVIEW_UNAVAILABLE`.
Варианты-дистракторы для `choice_*` и `listening`: 3 слова той же части речи и уровня ≤ уровня слова, с другим переводом.
Ответ не содержит правильных ответов; они хранятся в `attempt_items.correct_answers`.
`GET /api/v1/sessions/active` возвращает активную попытку с ещё не отвеченными заданиями и результатами уже отвеченных или `{"attempt": null}`.
Пишется событие `lesson_started` (`kind`, `topic_id` или `lesson_id`).
#### Алгоритм работы
Проверить параметры и доступность контента (тема и урок опубликованы).
Завершить прежнюю активную попытку статусом `expired`.
Выбрать слова или упражнения по правилам п. 4–7.
Сгенерировать `attempt_items` (для слов — задания по шаблонам типов), сохранить с `correct_answers`.
Создать `lesson_attempts` (`status = active`, `expires_at`), записать событие, вернуть набор.
#### Пример JSON
Запрос:
```
{ "kind": "words", "topic_id": 3, "count": 10 }
```
Ответ 201 (фрагмент):
```
{
  "attempt_id": 9001,
  "kind": "words",
  "expires_at": "2026-12-14T11:00:00Z",
  "intro_cards": [
    {
      "word_id": 101,
      "text_en": "apple",
      "ipa": "/ˈæp.əl/",
      "translations_ru": ["яблоко"],
      "audio_url": "https://cdn.example.com/audio/words/101-9f2c.mp3",
      "image_url": null,
      "example": { "text_en": "I eat an apple every day.", "text_ru": "Я ем яблоко каждый день.", "audio_url": null }
    }
  ],
  "items": [
    {
      "item_id": 50001,
      "type": "choice_en_ru",
      "word_id": 101,
      "prompt": { "text": "apple", "audio_url": null },
      "options": ["яблоко", "груша", "слива", "хлеб"]
    },
    {
      "item_id": 50011,
      "type": "fill_gap",
      "word_id": 101,
      "prompt": { "text": "I eat an ___ every day.", "hint_ru": "яблоко" },
      "options": null
    }
  ],
  "total_items": 20
}
```
#### Критерии приемки
Урок слов на 10 слов содержит 10 карточек и 20 заданий: первые 10 — узнавание, последние 10 — воспроизведение.
Ни один ответ `POST /sessions` и `GET /sessions/active` не содержит правильных ответов (автотест по всем типам заданий).
Повторный старт урока переводит прежнюю попытку в `expired`; `GET /sessions/active` возвращает новую.
Через 24 ч попытка недоступна: ответ возвращает 410 `ATTEMPT_EXPIRED`.
При точности за 7 дней < 60% все задания повторения — на узнавание.
Дистракторы не совпадают по переводу с правильным ответом (автотест на 1 000 сгенерированных заданий).
### BE-11. Проверка ответов: POST /sessions/{id}/answers
Этап: MVP · Исполнитель: Backend · Зависит от: BE-10, BE-16 · ТЗ: 3 US-02, 5.2, 9.1, 10 «Античит», 15.1
#### Описание задачи
Проверять ответ на задание на сервере, мгновенно возвращать результат, правильный ответ и пояснение; добавлять повтор слова в конец урока при ошибке.
#### Функциональные требования
Тело: `item_id`, `answer` (строка), `time_ms` (целое ≥ 0).
Попытка должна принадлежать пользователю (иначе 404 `ATTEMPT_NOT_FOUND`), быть `active` (иначе 409 `ATTEMPT_NOT_ACTIVE`) и не истекшей (иначе 410 `ATTEMPT_EXPIRED`).
Идемпотентность: повторный ответ на то же задание возвращает сохранённый результат с кодом 200 и не создаёт новую запись.
Нормализация перед сравнением: обрезка пробелов, нижний регистр, схлопывание пробелов, замена `’` на `'`. Ответ верен, если совпадает с любым из `correct_answers`.
`xp_eligible = is_correct И time_ms ≥ min_answer_ms (300) И интервал с предыдущим ответом по серверному времени ≥ 300 мс И задание не повтор`.
Ошибка в уроке `words` или `review` → в ответ добавляется `retry_item`: новое задание по тому же слову другого типа, `is_retry = true`, не более одного повтора на слово за попытку (US-02).
Для грамматики при ошибке возвращаются `explanation` и `rule_ref` (id урока и якорь правила).
Обновляется `users.last_active_at`; пишется событие `answer_submitted` (`exercise_type`, `is_correct`, `time_ms`).
Лимит 60 запросов в минуту на пользователя (BE-16).
#### Алгоритм работы
Загрузить попытку и задание, проверить владельца и статус.
Если ответ на задание уже есть — вернуть его.
Нормализовать и сравнить, вычислить `xp_eligible`.
Сохранить `answers` в транзакции с уникальностью по `attempt_item_id`.
При ошибке в уроке слов — создать `retry_item`.
Записать событие и вернуть результат с прогрессом урока.
#### Пример JSON
Запрос:
```
{ "item_id": 50001, "answer": "груша", "time_ms": 2300 }
```
Ответ 200:
```
{
  "item_id": 50001,
  "is_correct": false,
  "correct_answer": "яблоко",
  "explanation": null,
  "rule_ref": null,
  "retry_item": {
    "item_id": 50021,
    "type": "listening",
    "word_id": 101,
    "prompt": { "text": null, "audio_url": "https://cdn.example.com/audio/words/101-9f2c.mp3" },
    "options": ["apple", "apply", "able", "maple"]
  },
  "progress": { "answered": 1, "total": 21 }
}
```
#### Критерии приемки
Ответы « Яблоко » и «яблоко» засчитываются одинаково; «I’m» и «I'm» — тоже.
Повторная отправка того же `item_id` возвращает тот же результат, в `answers` одна запись.
Ответ с `time_ms = 200` засчитывается как верный, но `xp_eligible = false`.
Ошибка по слову добавляет ровно один `retry_item`; вторая ошибка по тому же слову повтор не добавляет.
Ответ на чужую попытку возвращает 404, на истекшую — 410.
p95 ответа ≤ 300 мс при нагрузке QA-02.
### BE-12. Завершение урока: XP, streak, дневная статистика
Этап: MVP · Исполнитель: Backend · Зависит от: BE-11, BE-09, BE-15 · ТЗ: 3 US-02…US-06, 5.2 FR-P1…FR-P4, 9.1
#### Описание задачи
Реализовать `POST /api/v1/sessions/{id}/finish`: подсчёт итогов и XP на сервере, обновление FSRS, прогресса грамматики, streak, дневной статистики и рейтинга. Метод идемпотентен.
#### Функциональные требования
Урок можно завершить, если отвечены все задания, включая повторы; иначе 409 `LESSON_INCOMPLETE` с числом оставшихся заданий в `details`.
Повторный вызов на завершённой попытке возвращает тот же результат, XP не начисляется повторно.
`correct` и `total` считаются по основным заданиям (без повторов); `accuracy = correct / total`.
`passed`: для `grammar` и `grammar_review` — `accuracy ≥ 0.7`; для `words` и `review` — всегда `true`.
XP за каждый ответ с `xp_eligible`: `words` — `new_word_correct` (10), `review` — `review_correct` (5), `grammar` и `grammar_review` — `grammar_correct` (10); плюс `lesson_bonus` (20) за завершённый урок. Значения берутся из `settings.xp_rules`.
Дневной лимит `daily_cap` (2 000 XP) считается по календарному дню пользователя; начисляется не больше остатка; при срабатывании `xp_capped = true` и запись в `suspicious_activity` (тип `xp_daily_cap`).
Начисление пишется в `xp_ledger` двумя строками: `reason = answers` и `reason = lesson_bonus`.
Для `words` и `review` вызывается FSRS (BE-09); в ответ попадают `words_introduced` (новые слова урока) и `words_learned` (слова, перешедшие в `learned`).
Для грамматики обновляется `user_grammar_progress` (`passed` не понижается).
Streak: день пользователя = дата `finished_at` в `users.timezone`. Если `last_streak_date` = сегодня → без изменений; = вчера → +1; иначе → 1. `best_streak = max`. Засчитывается любой завершённый урок, в том числе непройденный урок грамматики.
`user_daily_stats` за день пользователя: `xp`, `lessons + 1`, `words_learned`, `study_seconds + min(finished_at − started_at, 1200)`, `correct`, `total`, `goal_met = study_seconds ≥ daily_goal_min × 60`.
Обновляются `users.xp_total`, рейтинг (BE-15); события `lesson_completed` (`correct`, `total`, `xp`, `passed`, `duration_s`) и `streak_updated` (если изменился).
#### Алгоритм работы
Заблокировать строку попытки (`SELECT … FOR UPDATE`). Если `finished` — вернуть сохранённый результат.
Проверить, что все задания отвечены.
Посчитать итоги, XP с учётом лимита, обновить FSRS, грамматику, streak, дневную статистику в одной транзакции.
Сохранить результат в попытке (`status = finished`, `xp_earned`, `passed`, `correct`, `total`).
После коммита: обновить рейтинг в Redis, записать события.
#### Пример JSON
Ответ 200:
```
{
  "attempt_id": 9001,
  "kind": "words",
  "correct": 17,
  "total": 20,
  "accuracy": 0.85,
  "passed": true,
  "xp_earned": 190,
  "xp_capped": false,
  "words_introduced": [{ "id": 101, "text_en": "apple" }],
  "words_learned": [],
  "streak": { "current": 6, "best": 9, "increased": true },
  "daily_goal": { "minutes_done": 11, "minutes_target": 10, "met": true }
}
```
#### Критерии приемки
Урок слов: 17 верных ответов с `xp_eligible` дают 17 × 10 + 20 = 190 XP; урок повторения: 12 верных дают 12 × 5 + 20 = 80 XP.
Значение XP, присланное клиентом в теле, игнорируется (тело не принимается вообще).
Два параллельных вызова `finish` начисляют XP один раз.
Пользователь с 1 950 XP за день получает не больше 50 XP, `xp_capped = true`, запись в `suspicious_activity`.
Streak: уроки 1, 2, 3 декабря → 3; урок 5 декабря → 1. Граница дня считается по `users.timezone` (тест на 23:30 и 00:30 по Москве).
После `finish` значения в `GET /me/stats` и `GET /home` обновлены без задержки.
Unit-тесты XP и streak покрывают модуль ≥ 80%.
### BE-13. Главный экран и повторение: GET /home, GET /review/due
Этап: MVP · Исполнитель: Backend · Зависит от: BE-07, BE-08, BE-12 · ТЗ: 3 US-03, US-08, 6 «Главная», 15.3, 15.4
#### Описание задачи
Отдать данные главного экрана одним запросом: дневная цель, streak, число слов к повторению, незавершённый урок, рекомендации и план дневной сессии. Отдать список слов к повторению.
#### Функциональные требования
`daily_goal`: минуты за сегодня (`study_seconds / 60`, вниз), цель, `met`.
`streak.current` отображается как 0, если `last_streak_date` раньше вчерашнего дня пользователя; `at_risk = true`, если сегодня урока ещё не было и `current > 0`.
`review_due_count` — число слов с `due_at ≤ now`.
`active_session` — активная попытка (`attempt_id`, `kind`, `answered`, `total`, `expires_at`) или `null`.
`recommended_topic` — тема уровня пользователя с прогрессом < 100%: сначала начатая, затем первая по `sort_order`.
`level_up_suggestion = true`, если точность последних 3 уроков слов > 90% (раздел 15.4 ТЗ); тогда добавляется `next_level`.
`next_grammar_lesson` — первый непройденный урок: сначала раздел «Времена», затем «Модальные глаголы», по `sort_order`.
`daily_plan` (раздел 15.3 ТЗ): шаг `review` (до 20 слов), если есть слова к повторению; шаг `words` с `count` = 5/10/15 по дневной цели, если слов к повторению ≤ 50; шаг `grammar` (`next_grammar_lesson`) или `grammar_review`, если все уроки пройдены.
`GET /api/v1/review/due` возвращает `count` и до 100 слов (`id`, `text_en`, `translations_ru`, `due_at`) по возрастанию `due_at`.
#### Алгоритм работы
Параллельно получить: профиль, дневную статистику, счётчик повторений (индекс `user_words (user_id, due_at)`), активную попытку, прогресс тем и грамматики.
Вычислить рекомендации и план по правилам п. 5–8.
Отдать ответ.
#### Пример JSON
Ответ `GET /api/v1/home`:
```
{
  "nickname": "Сова-4821",
  "avatar_seed": "a9f3c1",
  "daily_goal": { "minutes_done": 4, "minutes_target": 10, "met": false },
  "streak": { "current": 5, "best": 9, "at_risk": true },
  "review_due_count": 14,
  "active_session": null,
  "recommended_topic": { "id": 3, "title": "Еда", "level": "A1", "progress_pct": 28 },
  "level_up_suggestion": false,
  "next_level": null,
  "next_grammar_lesson": { "id": 12, "title": "Present Continuous", "section": "tenses" },
  "daily_plan": [
    { "step": "review", "count": 14 },
    { "step": "words", "topic_id": 3, "count": 10 },
    { "step": "grammar", "lesson_id": 12 }
  ]
}
```
#### Критерии приемки
При 51 слове к повторению `daily_plan` не содержит шага `words`.
При дневной цели 15 минут шаг `words` имеет `count = 15`.
Пользователь, не занимавшийся 2 дня, видит `streak.current = 0`.
Незавершённый урок возвращается в `active_session` до истечения 24 ч.
p95 `GET /home` ≤ 300 мс при нагрузке QA-02.
### BE-14. Статистика профиля: GET /me/stats
Этап: MVP · Исполнитель: Backend · Зависит от: BE-12, BE-15 · ТЗ: 3 US-06, 9.1
#### Описание задачи
Отдать статистику профиля: XP, streak, выученные слова, пройденные уроки грамматики, место в рейтинге, точность, XP по дням, календарь активности, прогресс по разделам.
#### Функциональные требования
Параметр `range` ∈ `7d`, `30d`, `90d` (по умолчанию `7d`) влияет только на `xp_by_day`.
`xp_by_day` — массив по каждому дню диапазона, дни без занятий с `xp = 0`; дни — в часовом поясе пользователя.
`accuracy.d7` и `accuracy.d30` = сумма `correct` / сумма `total` из `user_daily_stats`; при `total = 0` — `null`.
`activity_calendar` — всегда 90 дней: дата, число уроков, XP.
`leaderboard_rank.week` — место в недельном рейтинге или `null` (скрыт, 0 XP за неделю).
`progress.topics` — темы с начатым прогрессом; `progress.grammar` — процент пройденных уроков по разделам.
Данные актуальны сразу после `finish` (чтение из основной БД, без отложенного кеша).
#### Алгоритм работы
Прочитать `user_daily_stats` за 90 дней одним запросом.
Построить ряды и точность в коде.
Получить место в рейтинге из Redis (BE-15), прогресс — из `user_words` и `user_grammar_progress`.
#### Пример JSON
Ответ `GET /api/v1/me/stats?range=7d` (фрагмент):
```
{
  "range": "7d",
  "level": "A2",
  "xp_total": 1240,
  "streak": { "current": 5, "best": 9 },
  "words_learned": 86,
  "grammar_lessons_passed": 4,
  "leaderboard_rank": { "week": 37 },
  "accuracy": { "d7": 0.82, "d30": 0.79 },
  "xp_by_day": [
    { "date": "2026-12-07", "xp": 0 },
    { "date": "2026-12-08", "xp": 190 }
  ],
  "activity_calendar": [{ "date": "2026-12-08", "lessons": 2, "xp": 190 }],
  "progress": {
    "topics": [{ "topic_id": 3, "title": "Еда", "progress_pct": 28 }],
    "grammar": [{ "section": "tenses", "lessons_passed": 2, "lessons_total": 14, "progress_pct": 14 }]
  }
}
```
#### Критерии приемки
`xp_by_day` для `30d` содержит ровно 30 элементов, включая дни с нулём.
Сумма `xp_by_day` за 90 дней равна сумме `xp_ledger` пользователя за тот же период.
Точность без ответов за период возвращается как `null`, а не 0.
После завершения урока статистика обновлена при следующем запросе.
### BE-15. Рейтинг: неделя, месяц, всё время
Этап: MVP · Исполнитель: Backend · Зависит от: BE-02, BE-05 · ТЗ: 3 US-07, 5.3 FR-R1…FR-R4, 9.1
#### Описание задачи
Реализовать рейтинги в Redis (sorted sets) с обновлением по событию начисления XP, кешем топ-100, снимками прошлых периодов и `GET /api/v1/leaderboard`.
#### Функциональные требования
Периоды: `week` — с понедельника 00:00 Europe/Moscow; `month` — с 1-го числа 00:00 Europe/Moscow; `all` — без сброса. Часовой пояс рейтинга фиксирован и не зависит от `users.timezone` и настройки отчётов.
Ключи Redis: `lb:week:<YYYY-MM-DD понедельника>`, `lb:month:<YYYY-MM>`, `lb:all`.
Сортировка по XP за период; при равенстве выше тот, кто набрал это значение раньше. Score = `xp × 10^9 + (10^9 − 1 − секунд от начала периода до последнего начисления)`; для `all` начало периода — 2026-01-01.
В рейтинге не участвуют пользователи с `leaderboard_visible = false`, `is_blocked = true` или удалённые: они удаляются из sorted set и не учитываются в нумерации мест (FR-R4). При возврате видимости XP текущих периодов восстанавливается из `xp_ledger`.
Топ-100 (`rank`, `nickname`, `avatar_seed`, `xp`, `is_me`) кешируется и пересобирается не реже раза в минуту.
`me`: место и XP текущего пользователя; `hidden = true`, если он скрыт; `rank = null`, если XP за период 0.
При закрытии периода (понедельник 00:00 и 1-е число 00:00 по Москве) worker сохраняет снимок в `leaderboard_periods` (`period_type`, `period_start`, `user_id`, `xp`, `rank`, `reached_at`).
Ночная сверка пересобирает sorted sets текущих периодов из `xp_ledger` (источник истины) и пишет метрику расхождений.
#### Алгоритм работы
BE-12 после коммита вызывает `ZADD` для трёх ключей с новым score.
Worker раз в минуту читает `ZREVRANGE 0 99` и профили, кладёт готовый JSON топ-100 в Redis.
`GET /leaderboard` берёт кеш топ-100 и `ZREVRANK` текущего пользователя.
#### Пример JSON
Ответ `GET /api/v1/leaderboard?period=week`:
```
{
  "period": "week",
  "period_start": "2026-12-07",
  "updated_at": "2026-12-13T11:00:00Z",
  "items": [
    { "rank": 1, "nickname": "Лиса-0193", "avatar_seed": "77ac01", "xp": 4120, "is_me": false },
    { "rank": 2, "nickname": "Сова-4821", "avatar_seed": "a9f3c1", "xp": 3980, "is_me": true }
  ],
  "me": { "rank": 2, "xp": 3980, "hidden": false }
}
```
#### Критерии приемки
Два пользователя с равным XP: выше тот, кто набрал его раньше.
Скрытый и заблокированный пользователи отсутствуют в списке, нумерация мест идёт без пропусков.
В понедельник в 00:00 по Москве недельный рейтинг пуст, снимок прошлой недели есть в `leaderboard_periods`.
Новое начисление XP отражается в `GET /leaderboard` ≤ 60 с.
Ответ не содержит Telegram ID и внутренних id других пользователей.
Ночная сверка на тестовых данных показывает 0 расхождений с `xp_ledger`.
### BE-16. Античит и ограничение частоты запросов
Этап: MVP · Исполнитель: Backend · Зависит от: BE-01, BE-02 · ТЗ: 5.2 FR-P3, 10 «Безопасность», «Античит»
#### Описание задачи
Реализовать rate limit на Redis, журнал подозрительной активности и общие правила античита, используемые в BE-11 и BE-12.
#### Функциональные требования
Лимиты (скользящее окно, ключ — внутренний `user_id`): `POST /sessions/{id}/answers` — 60/мин; прочие пользовательские методы — 300/мин; `POST /auth` — 20/мин на Telegram ID (ключ — хеш Telegram ID, не сам ID).
Превышение → 429 `RATE_LIMITED` с заголовком `Retry-After`.
`suspicious_activity` пишется при: срабатывании дневного лимита XP (`xp_daily_cap`), ≥ 5 ответах быстрее 300 мс в одной попытке (`fast_answers`), ≥ 3 ответах 429 за 10 минут (`rate_limited`).
Пороги вынесены в `settings.xp_rules` (`daily_cap`, `min_answer_ms`) и конфигурацию лимитов.
Записи `suspicious_activity` содержат только внутренний `user_id`.
#### Алгоритм работы
Guard лимитов выполняется до контроллера, инкрементирует счётчик в Redis с TTL окна.
При превышении возвращает 429 и инкрементирует счётчик нарушений.
Сервисы BE-11 и BE-12 вызывают `SuspiciousActivityService.record(type, user_id, details)`.
#### Пример JSON
Ответ 429:
```
{ "error": { "code": "RATE_LIMITED", "message": "Слишком много запросов, попробуйте через 20 секунд", "details": { "retry_after_s": 20 } } }
```
Запись `suspicious_activity`:
```
{ "user_id": 10452, "type": "fast_answers", "details": { "attempt_id": 9001, "fast_count": 7 }, "created_at": "2026-12-13T11:10:00Z" }
```
#### Критерии приемки
61-й ответ за минуту возвращает 429 с `Retry-After`.
Попытка с 7 ответами по 150 мс создаёт запись `fast_answers`, XP за эти ответы не начислен.
Изменение `daily_cap` в настройках применяется без релиза.
В Redis-ключах лимитов нет Telegram ID в открытом виде.
### BE-17. Удаление аккаунта: DELETE /me
Этап: MVP · Исполнитель: Backend · Зависит от: BE-05, BE-15 · ТЗ: 8 «Удаление аккаунта», 10 «Персональные данные», 10.1
#### Описание задачи
Реализовать удаление аккаунта по запросу пользователя: обезличивание персональных полей с сохранением событий и агрегатов по внутреннему ID.
#### Функциональные требования
`DELETE /api/v1/me` с телом `{"confirm": true}`; без подтверждения — 400 `CONFIRMATION_REQUIRED`.
Обезличивание: `telegram_id = NULL`, `nickname = NULL`, `avatar_seed = NULL`, `reminders_enabled = false`, `leaderboard_visible = false`, `deleted_at = now()`.
Пользователь удаляется из всех sorted sets рейтинга и из кешей топ-100.
Активная попытка → `expired`.
События, `xp_ledger`, агрегаты и `user_daily_stats` сохраняются по внутреннему ID (раздел 10.1 ТЗ).
Пишется событие `account_deleted`; ответ 204.
Повторный вход того же Telegram-аккаунта создаёт нового пользователя (`is_new = true`), прежний прогресс не восстанавливается.
#### Алгоритм работы
Проверить подтверждение.
В транзакции обезличить `users`, завершить попытку.
После коммита удалить пользователя из Redis, записать событие.
Вернуть 204; клиент очищает CloudStorage и закрывает приложение.
#### Пример JSON
Запрос:
```
{ "confirm": true }
```
Состояние `users` после удаления:
```
{ "id": 10452, "telegram_id": null, "nickname": null, "avatar_seed": null, "deleted_at": "2026-12-13T11:20:00Z" }
```
#### Критерии приемки
После удаления в `users` нет Telegram ID и псевдонима; в `xp_ledger` и `events` записи пользователя сохранены.
Пользователь исчезает из рейтинга ≤ 60 с.
Повторный вход тем же Telegram-аккаунтом создаёт новый `users.id` с нулевым прогрессом.
Запрос без `confirm` возвращает 400 `CONFIRMATION_REQUIRED`.
## Эпик BOT. Telegram-бот
В MVP бот отвечает на /start и отслеживает блокировку бота пользователем; рассылка напоминаний — этап 2 (S2-01).
### BOT-01. Webhook, /start и отслеживание блокировки бота
Этап: MVP · Исполнитель: Backend · Зависит от: INF-06, BE-02, AN-01 · ТЗ: 5.4 FR-N1, FR-N3, 7.1, 9.3, 4 AS-02
#### Описание задачи
Реализовать модуль бота на grammY в составе api: приём обновлений через `POST /api/v1/telegram/webhook`, ответ на /start с кнопкой открытия Mini App, обработку `my_chat_member` для флага `bot_blocked`.
#### Функциональные требования
Webhook проверяет заголовок `X-Telegram-Bot-Api-Secret-Token`; несовпадение → 401, обновление не обрабатывается.
Webhook отвечает 200 сразу после постановки обновления в обработку; длительная работа выполняется асинхронно, чтобы Telegram не повторял доставку.
/start (с любым payload или без) → приветствие на русском и inline-кнопка `web_app` «Начать учиться», открывающая Mini App.
Бот не создаёт пользователя по /start: аккаунт создаётся только при входе в Mini App (BE-03). Telegram ID из обновления используется только для поиска существующего пользователя и не логируется.
`my_chat_member` со статусом `kicked` → `users.bot_blocked = true`, событие `bot_blocked`; статус `member` после блокировки → `bot_blocked = false`, событие `bot_unblocked`. Неизвестный Telegram ID игнорируется.
Повторная доставка одного `update_id` обрабатывается один раз (дедупликация в Redis на 24 ч).
Тексты бота хранятся в файле локализации.
#### Алгоритм работы
Telegram присылает обновление на webhook.
Сервер проверяет секрет и `update_id`, ставит обновление в обработчик grammY.
Для /start отправляется `sendMessage` с кнопкой `web_app`.
Для `my_chat_member` сервер ищет пользователя по Telegram ID, меняет флаг и пишет событие.
#### Пример JSON
Тело `sendMessage` в ответ на /start:
```
{
  "chat_id": 123456789,
  "text": "Привет! Здесь можно учить английский по 5–15 минут в день: слова по темам, времена и модальные глаголы.",
  "reply_markup": {
    "inline_keyboard": [[{ "text": "Начать учиться", "web_app": { "url": "https://app.example.com" } }]]
  }
}
```
#### Критерии приемки
/start в production- и staging-боте возвращает приветствие с кнопкой, открывающей Mini App своего окружения.
Запрос на webhook без секрета или с неверным секретом получает 401.
Блокировка бота тестовым аккаунтом выставляет `bot_blocked = true` и создаёт событие `bot_blocked` ≤ 1 минуты; разблокировка — обратное.
Повторная доставка того же `update_id` не создаёт второго события.
После /start без входа в Mini App запись в `users` не появляется.
## Эпик FE. Mini App (фронтенд)
Эпик реализует пользовательские экраны раздела 6 ТЗ на React + Vite с @telegram-apps/sdk-react, TanStack Query и Zustand. Все данные берутся из API эпика BE; типы запросов и ответов — из `packages/api-types`.
### FE-01. Дизайн-система и макеты экранов
Этап: 0 · Исполнитель: Дизайнер · Зависит от: — · ТЗ: 6, 3 US-09
#### Описание задачи
Подготовить в Figma дизайн-систему (цвета на основе themeParams, типографика, компоненты) и макеты всех экранов Mini App и админки в светлой и тёмной теме до начала вёрстки.
#### Функциональные требования
Цветовые токены связаны с themeParams Telegram (`bg_color`, `text_color`, `hint_color`, `button_color`, `secondary_bg_color` и др.); фирменный акцент — только для прогресса и наград.
Компоненты: таб-бар, карточка темы, кольцо дневной цели, прогресс-бар урока, вариант ответа (состояния: обычный, выбран, верно, ошибка, неактивен), плитки букв, поле ввода, строка рейтинга, графики, скелетоны, пустые состояния, тосты ошибок.
Макеты всех экранов из таблицы раздела 6 ТЗ, а также: стартовый тест, «Об источниках», политика конфиденциальности, удаление аккаунта, экраны ошибок (нет сети, сессия устарела, аккаунт заблокирован, открыто вне Telegram).
Макеты админки: десктоп 1280 px и телефон 360 px.
Исполнение требований UI ТЗ: зона нажатия ≥ 44×44 px, шрифт ≥ 16 px, контраст WCAG AA, ширина от 320 px.
Генератор аватара по `avatar_seed`: стиль и палитра утверждены (реализация — библиотека вроде DiceBear с лицензией, допускающей коммерческое использование).
#### Алгоритм работы
Дизайнер собирает токены и компоненты, затем вайрфреймы ключевого сценария (онбординг → урок → итоги).
Заказчик утверждает вайрфреймы; дизайнер делает чистовые макеты в двух темах.
Токены экспортируются в JSON для Tailwind.
#### Пример JSON
Экспорт токенов:
```
{
  "color": {
    "bg": "var(--tg-theme-bg-color)",
    "text": "var(--tg-theme-text-color)",
    "hint": "var(--tg-theme-hint-color)",
    "button": "var(--tg-theme-button-color)",
    "success": "#2EAD5B",
    "error": "#E5484D",
    "brand_progress": "#7C5CFF"
  },
  "font": { "base_px": 16, "title_px": 22 },
  "radius": { "card": 16, "button": 12 },
  "motion": { "fast_ms": 150, "base_ms": 250 }
}
```
#### Критерии приемки
В Figma есть макеты всех экранов из п. 3–4 в светлой и тёмной теме.
Контраст текста проверен плагином и соответствует WCAG AA в обеих темах.
Токены выгружены в JSON и подключаются в Tailwind.
Макеты и дизайн-система утверждены заказчиком (критерий перехода этапа 0).
### FE-02. Каркас Mini App: SDK, тема, навигация, локализация
Этап: 0 · Исполнитель: Frontend · Зависит от: INF-01, FE-01 · ТЗ: 6, 7.4, 10 «Производительность», «Совместимость»
#### Описание задачи
Собрать каркас приложения: инициализация Telegram SDK, применение темы и безопасных зон, роутинг с нижним таб-баром и BackButton, локализация, общие состояния загрузки и ошибок, сгенерированный API-клиент.
#### Функциональные требования
При старте: `init()`, `miniApp.ready()`, `viewport.expand()`; полноэкранный режим не включается принудительно.
Цвета берутся из CSS-переменных themeParams и меняются без перезагрузки при смене темы Telegram.
Отступы учитывают `safeAreaInset` и `contentSafeAreaInset`.
Навигация: таб-бар «Главная», «Учить», «Рейтинг», «Профиль»; внутренние экраны открываются поверх вкладки; BackButton видна на вложенных экранах и скрыта на вкладках.
Обёртки над MainButton и HapticFeedback; перед вызовом любого метода WebApp проверяется его поддержка версией клиента; неподдерживаемая функция скрывается без ошибки.
Все тексты — в `locales/ru.json` (i18next); в коде нет захардкоженных строк интерфейса (проверка линтером).
API-клиент с типами из `packages/api-types`, TanStack Query; ошибки формата `{error: {code, message}}` превращаются в локализованные сообщения по `code`.
Скелетоны при загрузке, пустые состояния, экран «Нет соединения» с повтором.
Анимации 150–300 мс (Framer Motion); при `prefers-reduced-motion` анимации отключены.
Производительность: JS первого экрана ≤ 250 КБ gzip; графики, админка и редкие экраны загружаются лениво; бюджет проверяется в CI.
Sentry подключён с внутренним `user_id` без персональных данных (INF-04).
#### Алгоритм работы
`main.tsx` инициализирует SDK; вне Telegram показывается экран «Откройте приложение в Telegram» со ссылкой на бота.
Применяются тема и отступы, запускается авторизация (FE-03).
Роутер рендерит таб-бар и текущую вкладку; переход вглубь показывает BackButton, нажатие — `navigate(-1)`.
#### Пример JSON
Фрагмент `locales/ru.json`:
```
{
  "tabs": { "home": "Главная", "learn": "Учить", "leaderboard": "Рейтинг", "profile": "Профиль" },
  "errors": {
    "RATE_LIMITED": "Слишком быстро, подождите немного",
    "INIT_DATA_EXPIRED": "Сессия устарела, перезапустите приложение",
    "network": "Нет соединения. Повторить?"
  },
  "empty": { "review": "Пока нечего повторять" }
}
```
#### Критерии приемки
При смене темы Telegram светлая/тёмная интерфейс перекрашивается без перезапуска.
На iPhone с чёлкой контент не перекрывается системными элементами.
Системная кнопка «Назад» видна только на вложенных экранах и возвращает на предыдущий экран.
CI падает, если JS первого экрана > 250 КБ gzip.
Первый экран интерактивен ≤ 2,5 с на среднем Android и 4G (Lighthouse с профилем Moto G Power, сеть Fast 4G).
В старой версии Telegram без нужного метода (эмуляция версии 6.0) приложение работает, функция скрыта.
При `prefers-reduced-motion` анимации переходов отключены.
### FE-03. Авторизация на клиенте и маршрутизация первого запуска
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-02, BE-03 · ТЗ: 7.2, 3 US-01
#### Описание задачи
При каждом запуске передать initData в `POST /api/v1/auth`, хранить JWT, обновлять его при истечении и направлять пользователя на онбординг или главную.
#### Функциональные требования
На старте клиент генерирует `app_session_id` (UUID v4) и вызывает `POST /auth` с заголовком `Authorization: tma <initData>` и телом `{app_session_id, platform}`.
JWT хранится только в памяти (не в localStorage); все запросы идут с `Authorization: Bearer <JWT>`.
Ответ 401 `TOKEN_EXPIRED` → один повторный `POST /auth` и повтор исходного запроса; параллельные запросы ждут одного обновления.
401 `INIT_DATA_EXPIRED` → экран «Перезапустите приложение» с кнопкой закрытия; 403 `USER_BLOCKED` → экран «Доступ ограничен».
`onboarding_required = true` → онбординг (FE-04), иначе главная.
Данные `initDataUnsafe` не используются для логики и не отображаются (имя из Telegram не показывается, только псевдоним).
Пункт меню «Админ-панель» в профиле виден только при `user.role = admin`.
#### Алгоритм работы
Показать сплэш-скелетон.
Вызвать `/auth`, положить JWT и `user` в store.
Перейти на онбординг или главную.
При ошибке показать экран по коду ошибки.
#### Пример JSON
Состояние store после входа:
```
{
  "auth": { "status": "authenticated", "expires_at": "2026-12-13T12:00:00Z" },
  "app_session_id": "4b8f0f8e-2d1c-4c9a-9a51-3f8f6a0c2b11",
  "user": { "id": 10452, "nickname": "Сова-4821", "role": "user", "onboarding_completed": true }
}
```
#### Критерии приемки
Новый пользователь попадает на онбординг, существующий — на главную.
С истёкшим JWT три параллельных запроса вызывают ровно один `POST /auth` и завершаются успешно.
JWT нет в localStorage, sessionStorage и CloudStorage.
На любом экране не отображается имя или фото из Telegram.
Пункт «Админ-панель» виден администратору и не виден обычному пользователю.
### FE-04. Онбординг и стартовый тест
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-03, BE-06 · ТЗ: 3 US-01, 6 «Онбординг»
#### Описание задачи
Реализовать онбординг из 3 шагов (цель, уровень или тест, дневная цель) с возможностью пропуска и экран стартового теста из 10 вопросов.
#### Функциональные требования
Шаг 1 — цель: «Путешествия», «Работа», «Учёба», «Для себя» (`travel`, `work`, `study`, `self`).
Шаг 2 — уровень: A1, A2, B1 или «Определить тестом»; тест — 10 вопросов с выбором ответа, без показа правильности на каждом шаге, с прогресс-баром.
Шаг 3 — дневная цель: 5, 10 (по умолчанию) или 15 минут.
Главное действие — MainButton «Продолжить», неактивна до выбора; на каждом шаге есть «Пропустить», которая отправляет `skipped = true`.
После отправки показывается результат («Ваш уровень: A2») и переход на главную с рекомендованным первым уроком.
BackButton на шагах 2–3 возвращает на предыдущий шаг с сохранением выбора.
#### Алгоритм работы
Пользователь проходит шаги; ответы хранятся в локальном состоянии.
При выборе теста клиент запрашивает `GET /api/v1/onboarding/placement-test`.
На последнем шаге клиент отправляет `POST /api/v1/me/onboarding` и показывает результат.
Переход на главную, кеш `GET /home` и `GET /me` инвалидируется.
#### Пример JSON
Ответ `GET /api/v1/onboarding/placement-test` (фрагмент), который отрисовывает экран:
```
{
  "test_id": "pt_9c1f2b",
  "expires_at": "2026-12-13T12:10:00Z",
  "questions": [
    { "question_id": 301, "prompt": "She ___ to work every day.", "options": ["go", "goes", "going", "gone"] }
  ]
}
```
#### Критерии приемки
Онбординг занимает не более 3 экранов (без учёта теста).
«Пропустить» на любом шаге ведёт на главную; в профиле — A1 и 10 минут.
После теста показан уровень, возвращённый сервером.
Повторный запуск приложения после онбординга открывает главную.
E2E-сценарий «онбординг» из QA-01 проходит.
### FE-05. Главный экран
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-03, BE-13 · ТЗ: 6 «Главная», 3 US-03, US-08, US-09, 15.3
#### Описание задачи
Реализовать главный экран по данным `GET /api/v1/home`: приветствие, кольцо дневной цели, streak, «Продолжить урок», «Повторить N слов», рекомендованная тема и урок грамматики, запуск плана дня.
#### Функциональные требования
Кольцо цели: `minutes_done / minutes_target`, состояние «цель выполнена» при `met = true`.
Streak с индикацией `at_risk` («Занимайтесь сегодня, чтобы сохранить серию»).
Если `active_session` не пустой — карточка «Продолжить урок» с прогрессом `answered/total`.
Блок «Повторить сейчас: N слов» показывается только при `review_due_count > 0`.
Главное действие (MainButton «Начать занятие») запускает первый невыполненный шаг `daily_plan`; после итогов урока кнопка «Дальше по плану» запускает следующий шаг.
При `level_up_suggestion = true` — карточка «Попробовать уровень B1» с сменой уровня через `PATCH /me`.
Любое основное действие доступно не более чем в 2 тапа с главного экрана (US-09).
Данные обновляются при возврате на вкладку и после завершения урока.
#### Алгоритм работы
Запросить `GET /home`, пока ждём — скелетон.
Отрисовать блоки по данным.
По нажатию на шаг плана вызвать `POST /api/v1/sessions` с соответствующим `kind` и открыть плеер урока (FE-08).
#### Пример JSON
Соответствие шага плана и запроса старта урока:
```
{
  "plan_step": { "step": "words", "topic_id": 3, "count": 10 },
  "start_request": { "kind": "words", "topic_id": 3, "count": 10 }
}
```
#### Критерии приемки
При `review_due_count = 0` блок повторения скрыт.
Незавершённый урок открывается с того же задания, на котором пользователь остановился.
После урока кольцо цели и streak обновлены без перезапуска приложения.
С главного экрана за ≤ 2 тапа открываются: урок, повторение, каталог, рейтинг, профиль, настройки.
### FE-06. Каталог тем и экран темы
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-02, BE-07 · ТЗ: 3 US-02, 6 «Учить: каталог», «Тема»
#### Описание задачи
Реализовать вкладку «Учить» с сегментами «Слова» / «Грамматика», каталог тем с фильтром и поиском и экран темы со списком слов и кнопкой «Учить 10 слов».
#### Функциональные требования
Карточка темы: иконка, название, уровень, число слов, прогресс в процентах.
Фильтр уровня (чипы A1–B2, по умолчанию — уровень пользователя) и поиск по названию с задержкой 300 мс от 2 символов.
Экран темы: описание, прогресс, список слов со статусами (новое / изучается / выучено) и кнопкой аудио у каждого слова.
MainButton «Учить 10 слов» запускает `POST /sessions` c `kind = words`, `count = 10`; если новых слов меньше 10, кнопка показывает фактическое число; если новых нет — «Тема изучена» и переход к повторению.
Пустой результат поиска — понятное пустое состояние.
#### Алгоритм работы
`GET /api/v1/topics?level=<уровень>` при открытии вкладки; при смене фильтра или поиска — новый запрос.
Нажатие на карточку → `GET /api/v1/topics/{id}`.
Нажатие MainButton → старт урока и переход в плеер.
#### Пример JSON
Ключ кеша TanStack Query и параметры запроса каталога:
```
{ "queryKey": ["topics", { "level": "A1", "q": "ед" }], "request": "GET /api/v1/topics?level=A1&q=ед" }
```
#### Критерии приемки
Фильтр по умолчанию равен уровню пользователя; смена фильтра перестраивает список.
Поиск срабатывает от 2 символов и не чаще раза в 300 мс.
Процент прогресса на карточке совпадает с `progress_pct` API.
Аудио слова проигрывается на iOS, Android и Desktop.
Для полностью изученной темы кнопка не запускает пустой урок.
### FE-07. Грамматика: разделы, теория, шпаргалка
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-02, BE-08 · ТЗ: 3 US-04, US-05, 6 «Грамматика: раздел», «Урок (теория)»
#### Описание задачи
Реализовать сегмент «Грамматика»: разделы «Времена» и «Модальные глаголы» со списком уроков и отметками, экран теории урока (Markdown), шпаргалку и запуск смешанного повторения.
#### Функциональные требования
Список уроков раздела: название, уровень, метка «сравнение», статус (`not_started`, `failed` — «повторите», `passed` — галочка) и лучший результат.
Кнопка «Шпаргалка» открывает сводную таблицу раздела (`GET /api/v1/grammar/cheatsheet?section=tenses`); таблица прокручивается горизонтально на ширине 320 px.
Кнопка «Смешанная практика» видна при `grammar_review_available = true` и запускает `kind = grammar_review`.
Экран теории рендерит `theory_md` (заголовки, таблицы формул, списки, выделение) без HTML-вставок (санитизация); английские примеры выделены стилем.
MainButton «К упражнениям» запускает `POST /sessions` с `kind = grammar`, `lesson_id`.
Якоря правил в теории совпадают с `rule_ref` из ответа на ошибку (BE-11): ссылка «Правило» из упражнения открывает теорию на нужном месте.
#### Алгоритм работы
`GET /api/v1/grammar/sections` при выборе сегмента.
Нажатие на урок → `GET /api/v1/grammar/lessons/{id}` → экран теории.
MainButton → старт попытки и переход в плеер (FE-08).
#### Пример JSON
Ответ `GET /api/v1/grammar/lessons/11`, который отрисовывает экран:
```
{
  "id": 11,
  "slug": "present-simple",
  "title": "Present Simple",
  "section": "tenses",
  "level": "A1",
  "theory_md": "## Когда используем\nПривычки и факты...\n\n## Формула {#formula}\n| + | − | ? |\n|---|---|---|\n| I work | I don't work | Do I work? |",
  "exercises_count": 10,
  "status": "not_started"
}
```
#### Критерии приемки
Теория урока помещается на один экран с прокруткой, таблицы читаемы на 320 px.
HTML-тег `<script>` в `theory_md` не исполняется и не отображается.
Статусы уроков совпадают с ответом API и обновляются после прохождения урока.
Смешанная практика скрыта, пока пройдено меньше 2 уроков раздела.
### FE-08. Плеер урока: карточки, упражнения, итоги
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-02, BE-10, BE-11, BE-12 · ТЗ: 3 US-02…US-05, 5.2 FR-P5, 6 «Упражнение», «Итоги урока», 7.4
#### Описание задачи
Реализовать плеер урока: карточки знакомства, 9 типов заданий, мгновенную проверку с подсветкой и тактильным откликом, повтор ошибок в конце, экран итогов и продолжение незавершённого урока.
#### Функциональные требования
Карточка знакомства: слово, транскрипция, перевод, аудио (автовоспроизведение при показе, если клиент позволяет), пример с переводом, картинка при наличии. Карточки показываются один раз перед заданиями.
Типы заданий: `choice_en_ru`, `choice_ru_en`, `listening` (кнопка повтора аудио), `spell_letters` (плитки букв + удаление последней), `fill_gap` (поле ввода с английской раскладкой), `choose_form`, `word_order` (перетаскивание или тап по словам), `find_error` (тап по слову с ошибкой), `translate_choice`.
Задания с выбором проверяются по тапу на вариант; задания с вводом и сборкой — по MainButton «Проверить». После результата MainButton — «Дальше».
Ответ отправляется в `POST /sessions/{id}/answers` с `time_ms` от показа задания до ответа. Верно — зелёная подсветка и `HapticFeedback.notificationOccurred('success')`; ошибка — красная подсветка, `error`, правильный ответ, пояснение и ссылка «Правило» для грамматики.
`retry_item` из ответа добавляется в конец очереди; прогресс-бар строится по `progress` из ответа.
Сетевая ошибка при отправке ответа → до 3 повторов с задержкой 1, 2, 4 с (метод идемпотентен), затем тост с кнопкой повтора.
Во время урока включён `closingConfirmation`; BackButton спрашивает «Выйти из урока? Прогресс сохранится на 24 часа».
Позиция в уроке сохраняется в Telegram CloudStorage (ключ `active_attempt`) после каждого ответа. Источник истины — сервер (`GET /sessions/active`); CloudStorage нужен для быстрого восстановления экрана, при расхождении побеждает сервер.
После последнего задания — `POST /sessions/{id}/finish` и экран итогов: точность, XP, новые и выученные слова, streak (анимация при `increased`), дневная цель; для грамматики при `passed = false` — «Нужно 70%. Повторить?». Кнопки «На главную» и «Ещё урок».
Аудио следующего задания предзагружается.
#### Алгоритм работы
Плеер получает набор из `POST /sessions` или `GET /sessions/active`, показывает карточки (если есть и урок не начат).
Для каждого задания: показ → ответ → запрос → подсветка и отклик → сохранение позиции в CloudStorage → «Дальше».
Очередь пуста → `finish` → экран итогов → очистка `active_attempt` и инвалидация кешей `home`, `me/stats`, `leaderboard`, `topics`.
#### Пример JSON
Значение ключа CloudStorage `active_attempt`:
```
{
  "attempt_id": 9001,
  "kind": "words",
  "position": 6,
  "intro_done": true,
  "expires_at": "2026-12-14T11:00:00Z",
  "saved_at": "2026-12-13T11:07:12Z"
}
```
#### Критерии приемки
Все 9 типов заданий работают на iOS, Android, Desktop и Web.
Подсветка результата появляется ≤ 300 мс после ответа при нормальной сети; тактильный отклик различается для верного и неверного ответа.
Слово с ошибкой появляется повторно в конце урока.
Закрытие приложения на 6-м задании и повторный запуск через 1 ч открывает урок с 6-го задания; через 25 ч — урока нет.
При пропадании сети ответ не теряется и не засчитывается дважды.
Экран итогов показывает значения из ответа `finish` без пересчёта на клиенте.
E2E-сценарий «урок» из QA-01 проходит.
### FE-09. Рейтинг
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-02, BE-15 · ТЗ: 3 US-07, 6 «Рейтинг»
#### Описание задачи
Реализовать вкладку «Рейтинг»: переключатель периода, топ-100 и закреплённая строка текущего пользователя.
#### Функциональные требования
Сегменты: «Неделя» (по умолчанию), «Месяц», «Всё время».
Строка: место, сгенерированный аватар по `avatar_seed`, псевдоним, XP; строка с `is_me = true` выделена.
Если строка текущего пользователя вне видимой части или вне топ-100 — она закреплена внизу по данным `me`.
`me.hidden = true` → внизу текст «Вы скрыты из рейтинга» со ссылкой на настройки; `me.rank = null` → «Наберите XP, чтобы попасть в рейтинг».
При открытой вкладке данные обновляются раз в 60 с.
#### Алгоритм работы
`GET /api/v1/leaderboard?period=week` при открытии вкладки.
Смена сегмента → запрос с другим `period`.
IntersectionObserver определяет, видна ли строка «Я»; если нет — показывается закреплённая строка.
#### Пример JSON
Данные закреплённой строки из поля `me` ответа `GET /leaderboard` (пользователь вне топ-100):
```
{ "me": { "rank": 412, "xp": 230, "hidden": false } }
```
#### Критерии приемки
По умолчанию открыта «Неделя».
Пользователь на 412-м месте видит свою строку закреплённой внизу.
Строка «Я» в топ-100 не дублируется закреплённой, когда видна на экране.
Скрытый пользователь видит подсказку со ссылкой на настройки.
E2E-сценарий «рейтинг» из QA-01 проходит.
### FE-10. Профиль и статистика
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-02, BE-14 · ТЗ: 3 US-06, 6 «Профиль»
#### Описание задачи
Реализовать вкладку «Профиль»: аватар и псевдоним, уровень, XP, streak, выученные слова, пройденные уроки, место в рейтинге, точность, график XP по дням, тепловая карта активности за 3 месяца, прогресс по разделам.
#### Функциональные требования
Карточки показателей: всего XP, текущий и лучший streak, выучено слов, пройдено уроков грамматики, место в недельном рейтинге, точность за 7 и 30 дней (при `null` — «—»).
График XP по дням с переключателем 7 / 30 дней (`range` = `7d`/`30d`).
Тепловая карта за 90 дней по `activity_calendar` (интенсивность — по числу уроков: 0, 1, 2–3, 4+).
Список прогресса по темам и разделам грамматики в процентах.
Пункты меню: «Настройки», «Об источниках», «Политика конфиденциальности», «Админ-панель» (только администратору).
Библиотека графиков загружается лениво (не входит в бандл первого экрана).
Бейджи — этап 2 (S2-02); в MVP блок не отображается.
#### Алгоритм работы
`GET /api/v1/me/stats?range=7d` при открытии.
Переключение на 30 дней → запрос с `range=30d`.
Данные инвалидируются после завершения урока.
#### Пример JSON
Данные для тепловой карты после преобразования `activity_calendar` на клиенте:
```
[
  { "date": "2026-12-07", "lessons": 0, "bucket": 0 },
  { "date": "2026-12-08", "lessons": 2, "bucket": 2 },
  { "date": "2026-12-09", "lessons": 5, "bucket": 3 }
]
```
#### Критерии приемки
Значения на экране совпадают с ответом `GET /me/stats`.
После завершения урока профиль показывает новые XP и streak без перезапуска.
Тепловая карта показывает ровно 90 дней и читается на ширине 320 px.
Библиотека графиков отсутствует в бандле первого экрана (отчёт сборки).
### FE-11. Настройки, политика, «Об источниках», удаление аккаунта
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-10, BE-05, BE-07, BE-17 · ТЗ: 6 «Настройки», 10 «Персональные данные», 13 DoD, 16.2
#### Описание задачи
Реализовать экран настроек, экраны «Политика конфиденциальности» и «Об источниках», сценарий удаления аккаунта.
#### Функциональные требования
Настройки: псевдоним (валидация 3–20 символов на клиенте, ошибки сервера `NICKNAME_*` под полем), уровень, цель, дневная цель, часовой пояс (список IANA с поиском; по умолчанию предлагается пояс устройства из `Intl`), участие в рейтинге.
Поля «Время напоминания» и «Напоминания» скрыты флагом `features.reminders` до этапа 2 (S2-01). Флаг хранится в settings (ключ features, по умолчанию reminders = false) и приходит клиенту в ответе GET /me в поле features, чтобы не обещать функцию, которой нет.
MainButton «Сохранить» активна только при изменениях; отправляет в `PATCH /api/v1/me` только изменённые поля.
«Об источниках»: список из `GET /api/v1/content/sources` — название, лицензия, цитата, ссылка (открывается через `openLink`).
«Политика конфиденциальности»: текст из статического файла (текст готовит заказчик с юристом).
«Удалить аккаунт»: подтверждение через `showConfirm` с текстом о необратимости → `DELETE /api/v1/me` → очистка CloudStorage → закрытие Mini App.
#### Алгоритм работы
Форма инициализируется из `GET /me`.
При сохранении — `PATCH /me`; успех → тост «Сохранено», ошибка → сообщение под полем по `code`.
Удаление аккаунта по шагам п. 6.
#### Пример JSON
Запрос `PATCH /api/v1/me` после смены часового пояса и участия в рейтинге:
```
{ "timezone": "Asia/Yekaterinburg", "leaderboard_visible": false }
```
#### Критерии приемки
Изменение одного поля отправляет в PATCH только это поле.
Ошибка `NICKNAME_TAKEN` показывается под полем псевдонима.
Экраны «Об источниках» и «Политика конфиденциальности» доступны из профиля (DoD).
После удаления аккаунта приложение закрывается, повторный запуск начинает онбординг.
Настройки напоминаний не видны при `features.reminders = false`.
### FE-12. Клиентская аналитика: screen_view и session_heartbeat
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-03, AN-01 · ТЗ: 11.1, 9.1 «/events»
#### Описание задачи
Отправлять клиентские события `screen_view` и `session_heartbeat` пакетами в `POST /api/v1/events` для анализа воронок и расчёта времени в приложении.
#### Функциональные требования
`screen_view` — при каждой смене экрана; `props.screen` — идентификатор из фиксированного списка (`onboarding_goal`, `home`, `catalog`, `topic`, `grammar_section`, `lesson_theory`, `exercise`, `lesson_result`, `leaderboard`, `profile`, `settings`, `sources`, `privacy`, `admin`).
`session_heartbeat` — раз в 30 с, пока приложение видимо (`document.visibilityState = visible` и событие Telegram `activated`); при сворачивании останавливается.
Каждое событие содержит `app_session_id` из FE-03 и `client_ts`.
События буферизуются и отправляются пакетом до 50 штук раз в 30 с и при сворачивании (`navigator.sendBeacon` недоступен с заголовком авторизации, поэтому `fetch` с `keepalive: true`).
Ошибка отправки не влияет на работу приложения; буфер не больше 200 событий, старые отбрасываются.
В событиях нет персональных данных и свободного текста.
#### Алгоритм работы
Роутер вызывает `track('screen_view', {screen})`.
Таймер добавляет `session_heartbeat` каждые 30 с видимости.
Флашер отправляет буфер пакетами до 50; при ошибке сети повторяет при следующем цикле.
#### Пример JSON
Запрос `POST /api/v1/events`:
```
{
  "events": [
    { "name": "screen_view", "app_session_id": "4b8f0f8e-2d1c-4c9a-9a51-3f8f6a0c2b11", "client_ts": "2026-12-13T11:00:05Z", "props": { "screen": "home" } },
    { "name": "session_heartbeat", "app_session_id": "4b8f0f8e-2d1c-4c9a-9a51-3f8f6a0c2b11", "client_ts": "2026-12-13T11:00:35Z", "props": {} }
  ]
}
```
#### Критерии приемки
5 минут активной работы дают 10 ± 1 событие `session_heartbeat`; в свёрнутом состоянии событий нет.
Один запрос содержит не более 50 событий.
Отключение API аналитики не вызывает ошибок в интерфейсе.
Все значения `screen` входят в список п. 1 (проверка типами TypeScript).
## Эпик CNT. Контент-пайплайн
Эпик собирает словарную базу из открытых источников раздела 16 ТЗ, озвучивает её и готовит грамматику и стартовый тест. Пайплайн живёт в `tools/content-pipeline` и выдаёт файлы в едином формате импорта (CNT-01), которые загружаются через админку (ADM-05).
### CNT-01. Формат контента и схема импорта
Этап: 0 · Исполнитель: Backend + Методист · Зависит от: BE-02 · ТЗ: 5.1 FR-C1…FR-C7, 16.2
#### Описание задачи
Зафиксировать формат файлов импорта (JSON и CSV) для тем, слов с примерами, уроков грамматики с упражнениями и вопросов стартового теста; описать его JSON Schema и использовать одну схему в пайплайне и в импорте админки.
#### Функциональные требования
Типы файлов: `topics`, `words`, `grammar`, `placement`. Один файл — один тип.
Естественные ключи: тема — `slug`; слово — `key` = `<text_en>#<part_of_speech>`; урок — `slug`; вопрос теста — `key`. Повторный импорт с тем же ключом обновляет запись, а не создаёт дубль.
Слово: `text_en`, `ipa`, `translations_ru` (1–3), `part_of_speech`, `level` (A1–B2), `frequency_rank`, `image_url` (необязательно), блок атрибуции `source` (`name`, `license`, `author`, `url`) и 1–2 примера (`text_en`, `text_ru`, свой блок `source`). `audio_url` не обязателен: если его нет, аудио генерирует импорт (CNT-04).
Тема: `slug`, `title_ru`, `description_ru`, `icon`, `level`, `sort_order`, `is_published`, список `words` (ключи слов в порядке изучения).
Урок грамматики: `section` (`tenses`/`modals`), `slug`, `title`, `level`, `sort_order`, `is_comparison`, `theory_md`, `exercises` (≥ 10): `type` (`choose_form`, `word_order`, `find_error`, `translate_choice`), `prompt`, `options`, `answers` (≥ 1 допустимый ответ), `explanation`, `rule_anchor`.
Шпаргалка раздела передаётся в файле `grammar` полем `section_cheatsheet_md` у первого урока раздела.
CSV поддерживается для `words` и `topics` (массивы — через `|`); `grammar` и `placement` — только JSON.
Схема лежит в `packages/content-schema` и используется валидатором пайплайна и эндпоинтом импорта.
#### Алгоритм работы
Методист и разработчик согласуют поля и пример файла каждого типа.
Разработчик описывает JSON Schema и пишет валидатор с сообщениями об ошибках по строкам.
Пример файлов кладётся в `docs/content-format/` и утверждается заказчиком (критерий перехода этапа 0).
#### Пример JSON
Запись файла `words`:
```
{
  "key": "apple#noun",
  "text_en": "apple",
  "ipa": "/ˈæp.əl/",
  "translations_ru": ["яблоко"],
  "part_of_speech": "noun",
  "level": "A1",
  "frequency_rank": 812,
  "image_url": null,
  "source": { "name": "Wiktionary (kaikki.org)", "license": "CC BY-SA 4.0", "author": null, "url": "https://en.wiktionary.org/wiki/apple" },
  "examples": [
    {
      "text_en": "I eat an apple every day.",
      "text_ru": "Я ем яблоко каждый день.",
      "source": { "name": "Tatoeba", "license": "CC BY 2.0 FR", "author": "CK", "url": "https://tatoeba.org/sentences/show/12345" }
    }
  ]
}
```
Запись файла `grammar` (фрагмент упражнения):
```
{
  "section": "tenses",
  "slug": "present-simple",
  "title": "Present Simple",
  "level": "A1",
  "sort_order": 1,
  "is_comparison": false,
  "theory_md": "## Когда используем\n...",
  "exercises": [
    {
      "type": "choose_form",
      "prompt": "She ___ to work every day.",
      "options": ["go", "goes", "is going", "went"],
      "answers": ["goes"],
      "explanation": "С he/she/it в Present Simple к глаголу добавляется -s.",
      "rule_anchor": "formula"
    }
  ]
}
```
#### Критерии приемки
JSON Schema покрывает 4 типа файлов; пример каждого типа проходит валидацию.
Файл со словом без `ipa` или без `source` не проходит валидацию с понятной ошибкой и номером записи.
Урок с 9 упражнениями не проходит валидацию (нужно ≥ 10, FR-C4).
Формат и примеры утверждены заказчиком.
### CNT-02. Сборка словаря: CEFR-J и Wiktionary
Этап: 0 · Исполнитель: Backend (скрипт) · Зависит от: CNT-01 · ТЗ: 16, 16.1 шаги 1–2, 15.1
#### Описание задачи
Написать скрипт, который берёт CEFR-J Wordlist 1.5 (A1–B2 с уровнями) и дополняет каждое слово транскрипцией, частью речи и 1–3 переводами на русский из выгрузки Wiktionary (wiktextract / kaikki.org).
#### Функциональные требования
Вход: CSV CEFR-J 1.5 и JSONL-выгрузка kaikki.org для английского; версии и даты загрузки фиксируются в `sources.lock.json`.
Сопоставление по паре «слово + часть речи»; при нескольких значениях берутся переводы первых по порядку значений, всего 1–3 уникальных перевода.
IPA — первая британская или общая транскрипция; при отсутствии слово помечается `needs_review`.
Частотный ранг для сортировки внутри уровня — из частотного списка с открытой лицензией (по умолчанию порядок CEFR-J внутри уровня).
Каждому слову проставляется `source` с лицензией CC BY-SA 4.0 и ссылкой на статью Wiktionary.
Отчёт: всего слов, сопоставлено, без перевода, без IPA, требует проверки.
Закрытые словари (Oxford 3000/5000, Cambridge, ABBYY Lingvo, Multitran, Reverso, Quizlet) не используются.
#### Алгоритм работы
Загрузить и распарсить CEFR-J.
Построить индекс kaikki по `word + pos`.
Для каждого слова CEFR-J выбрать переводы и IPA, проставить атрибуцию.
Записать `words.json` в формате CNT-01 (без примеров) и отчёт.
#### Пример JSON
Отчёт скрипта:
```
{
  "cefrj_version": "1.5",
  "kaikki_dump_date": "2026-12-01",
  "total": 7799,
  "matched": 7310,
  "no_translation": 312,
  "no_ipa": 177,
  "needs_review": 489
}
```
#### Критерии приемки
Скрипт воспроизводим: повторный запуск на тех же входах даёт идентичный `words.json`.
≥ 90% слов уровней A1–A2 имеют перевод и IPA.
У каждой записи есть `source` с лицензией и ссылкой.
Скрипт и `sources.lock.json` лежат в репозитории (раздел 16.2 ТЗ).
### CNT-03. Примеры предложений из Tatoeba
Этап: 0 · Исполнитель: Backend (скрипт) · Зависит от: CNT-02 · ТЗ: 16, 16.1 шаг 3, 15.1 «Контекст»
#### Описание задачи
Подобрать к каждому слову 1–2 примера из Tatoeba с русским переводом, короткие и без слов выше уровня изучаемого слова; сохранить автора и ссылку на каждое предложение.
#### Функциональные требования
Вход: выгрузки Tatoeba `sentences`, `links`, `sentences_detailed` (автор, лицензия); берутся только пары EN–RU.
Фильтры: длина английского предложения ≤ 12 слов; все леммы предложения есть в CEFR-J с уровнем ≤ уровня слова (имена собственные и числа допускаются); слово встречается в предложении в любой словоформе.
Лицензия CC BY 2.0 FR или CC0; предложения с другими условиями не используются. Аудио Tatoeba не используется (аудио генерируется TTS).
Приоритет: короче, с более частыми словами, с переводом, отмеченным владельцем как проверенный.
Для каждого примера сохраняются `author` и `url` вида `https://tatoeba.org/sentences/show/<id>`.
Слова без подходящего примера помечаются `needs_example` для ручного добавления.
#### Алгоритм работы
Лемматизировать английские предложения (spaCy или аналог).
Построить индекс «лемма → предложения».
Для каждого слова отфильтровать кандидатов, отсортировать, взять 1–2.
Дописать примеры в `words.json`, сформировать отчёт.
#### Пример JSON
Отчёт скрипта:
```
{ "words_total": 7799, "with_1_example": 2104, "with_2_examples": 4870, "needs_example": 825, "license_filtered_out": 1311 }
```
#### Критерии приемки
Ни один пример не длиннее 12 слов и не содержит лемм выше уровня слова (автотест на выборке 500).
У каждого примера есть `author`, `license` и рабочая ссылка `url`.
≥ 85% слов A1–A2 имеют хотя бы один пример.
### CNT-04. Генерация аудио TTS при импорте
Этап: MVP · Исполнитель: Backend · Зависит от: INF-03, ADM-05 · ТЗ: 5.1 FR-C6, 12 «TTS», 16
#### Описание задачи
При импорте контента генерировать аудио для слов и примеров через облачный TTS, загружать mp3 в объектное хранилище и записывать URL в БД. Клиент к TTS не обращается.
#### Функциональные требования
Провайдер выбирается из Google Cloud TTS, Azure, Yandex SpeechKit с учётом того, что сервер за рубежом; обязательное условие — договор провайдера разрешает хранить и использовать синтезированное аудио в продукте (проверка фиксируется в задаче).
Голос — один женский и один мужской голос en-US, выбор закрепляется в конфигурации; формат mp3, 24 кГц, моно.
Задача ставится в очередь BullMQ `tts` для каждого слова и примера без `audio_url` после успешного импорта; при повторном импорте аудио перегенерируется, только если изменился текст.
Ключ файла — по INF-03 с хешем текста и голоса; URL записывается в `words.audio_url` или `word_examples.audio_url`.
Ограничение скорости запросов к TTS в конфигурации; ошибки повторяются 3 раза с экспоненциальной задержкой, затем запись в отчёт импорта.
Расход символов TTS пишется в метрику.
#### Алгоритм работы
Импорт (ADM-05) завершается и ставит задачи `tts` для записей без аудио.
Worker вызывает TTS, получает mp3, загружает в хранилище.
Worker записывает URL и обновляет статус импорта (`audio_pending` → `audio_done`).
#### Пример JSON
Задача очереди `tts`:
```
{ "entity": "word", "entity_id": 101, "text": "apple", "voice": "en-US-female-1", "import_id": 55 }
```
#### Критерии приемки
После импорта 20 тем у 100% слов и примеров есть `audio_url`, файлы открываются по CDN.
Повторный импорт без изменений текста не вызывает TTS (счётчик символов не растёт).
Условия провайдера о хранении аудио проверены и приложены к задаче.
Сбой TTS на одной записи не останавливает остальные, запись видна в отчёте импорта.
### CNT-05. Темы: разбивка слов и вычитка 20 тем
Этап: 0 (первые 5 тем) и MVP (ещё 15) · Исполнитель: Методист + Backend (скрипт) · Зависит от: CNT-02, CNT-03 · ТЗ: 3 US-02, 15.1, 16.1 шаги 5–6
#### Описание задачи
Разложить слова по тематическим наборам (категории Wiktionary плюс AI-подсказка), утвердить состав человеком и подготовить к импорту не менее 20 тем по 30–50 слов.
#### Функциональные требования
Минимальный список тем: Еда, Путешествия, Работа, Дом, Здоровье, Покупки, Эмоции, IT и ещё 12 по согласованию с заказчиком.
В тему попадают только слова её уровня и ниже (раздел 15.1 ТЗ); внутри темы порядок — от частых к редким.
Тема содержит 30–50 слов; одно слово может входить в несколько тем.
AI-подсказка используется только для предложения кандидатов; итоговый состав утверждает методист (флаг `reviewed_by` в рабочем файле).
Методист вычитывает переводы, примеры и транскрипции слов тем; исправления вносятся в `words.json` с сохранением исходной атрибуции.
Этап 0 — первые 5 тем, этап MVP — остальные 15 (раздел 13 ТЗ).
#### Алгоритм работы
Скрипт строит кандидатов в темы по категориям Wiktionary и AI-подсказке, записывает рабочую таблицу.
Методист отбирает слова, задаёт порядок, вычитывает карточки.
Скрипт выгружает `topics.json` и обновлённый `words.json`, валидирует по CNT-01.
Файлы импортируются на staging, методист проверяет темы в приложении.
#### Пример JSON
Запись файла `topics`:
```
{
  "slug": "food",
  "title_ru": "Еда",
  "description_ru": "Продукты, блюда, кафе и магазин",
  "icon": "food",
  "level": "A1",
  "sort_order": 1,
  "is_published": true,
  "words": ["apple#noun", "bread#noun", "eat#verb"]
}
```
#### Критерии приемки
Импортировано ≥ 20 опубликованных тем, в каждой 30–50 слов.
Ни в одной теме нет слов уровнем выше уровня темы (проверочный SQL-запрос).
Все слова тем имеют перевод, IPA, пример и аудио.
Каждая тема отмечена методистом как вычитанная (DoD).
### CNT-06. Грамматика и стартовый тест
Этап: MVP · Исполнитель: Методист · Зависит от: CNT-01 · ТЗ: 3 US-04, US-05, 15.2, 15.4, 16
#### Описание задачи
Написать собственные (не скопированные из учебников) уроки грамматики: 12 времён и 2 урока-сравнения, 8 уроков модальных глаголов и 3 сравнения, шпаргалки разделов; составить пул вопросов стартового теста.
#### Функциональные требования
Времена: Present/Past/Future × Simple/Continuous/Perfect/Perfect Continuous; сравнения «Present Simple vs Present Continuous», «Past Simple vs Present Perfect». Порядок: Present Simple → Present Continuous → Past Simple → Future (will / going to) → Present Perfect → остальные.
Модальные: can/could, may/might, must, have to, should/ought to, need, will/would, shall; сравнения must vs have to, can vs may, should vs must. Порядок: can → must / have to → should → may / might → could / would → остальные.
Каждый урок: правило на русском не длиннее одного экрана, формулы утвердительной, отрицательной и вопросительной форм, маркеры времени (для времён), 3–5 примеров с переводом, типичные ошибки русскоязычных (раздел 15.2 ТЗ).
Каждый урок содержит ≥ 15 упражнений в пуле (из них в попытку попадают 10 случайных), всех 4 типов, у каждого — пояснение и `rule_anchor`.
Шпаргалки: сводная таблица всех времён; таблица модальных глаголов со значениями.
Стартовый тест: пул ≥ 30 вопросов (≥ 12 A1, ≥ 9 A2, ≥ 9 B1), тип `choose_form` или `translate_choice`, `purpose = placement`.
#### Алгоритм работы
Методист пишет уроки в шаблоне формата CNT-01.
Второй человек (вычитка) проверяет правила и ответы.
Файлы импортируются на staging, методист проходит каждый урок в приложении.
#### Пример JSON
Вопрос стартового теста:
```
{
  "key": "pt-a2-004",
  "level": "A2",
  "type": "choose_form",
  "prompt": "I ___ this film yet.",
  "options": ["didn't see", "haven't seen", "don't see", "wasn't seeing"],
  "answers": ["haven't seen"],
  "explanation": "yet в отрицании — маркер Present Perfect."
}
```
#### Критерии приемки
Импортировано 14 уроков раздела «Времена» и 11 уроков «Модальные глаголы», в каждом ≥ 15 упражнений.
Обе шпаргалки опубликованы.
Пул стартового теста ≥ 30 вопросов с распределением по уровням из п. 6.
Все уроки вычитаны вторым человеком (DoD).
Ни один текст урока не совпадает с текстами учебников (проверка методистом при вычитке).
## Эпик ADM. Админ-панель
### ADM-01. Доступ в админку и журнал действий
Этап: MVP · Исполнитель: Backend · Зависит от: BE-01, BE-02, BE-03, INF-06 · ТЗ: FR-A1, 10.1, 10.3
#### Описание задачи
Админка доступна двумя путями: внутри Mini App (вкладка видна только админам) и как веб-страница `/admin` с входом через Telegram Login Widget.
Роль хранится в `users.role` (`user` / `admin`; `content_manager` появляется на этапе 2). Первичные админы задаются переменной окружения `ADMIN_TELEGRAM_IDS`; роль `admin` выставляется им при каждом входе (BE-03).
Каждое действие админа, которое меняет данные или раскрывает Telegram ID, пишется в `admin_audit_log`.
#### Функциональные требования
`AdminGuard` проверяет `role = admin` по JWT; все маршруты `/api/v1/admin/*` закрыты им, кроме `/admin/auth/telegram-login`. Без роли: 403 `FORBIDDEN`.
`POST /api/v1/admin/auth/telegram-login` принимает данные Login Widget и проверяет подпись: ключ = SHA256(bot_token), HMAC-SHA256 от data_check_string (поля по алфавиту, кроме `hash`). `auth_date` не старше 24 часов, иначе 401 `INIT_DATA_EXPIRED`; неверная подпись: 401 `INIT_DATA_INVALID`.
Поля `first_name`, `last_name`, `username`, `photo_url` используются только для проверки подписи и не сохраняются (раздел 10.1).
Если `id` не принадлежит пользователю с ролью `admin`, ответ 403 `FORBIDDEN`, запись в журнал с `action = login_denied` и `admin_user_id = null`.
Успешный вход выдаёт JWT админа на 1 час, запись `action = login`.
Таблица `admin_audit_log`: `id`, `admin_user_id`, `action`, `target_type`, `target_id`, `payload` (jsonb, без персональных данных), `created_at`.
Домен админки зарегистрирован в BotFather через `/setdomain` (выполняется в INF-06).
#### Алгоритм работы
Админ открывает `/admin`, виджет Telegram возвращает подписанные данные.
Фронт отправляет их в `POST /api/v1/admin/auth/telegram-login`.
Сервер проверяет подпись и срок, ищет пользователя по `telegram_id`, проверяет роль.
При успехе выдаёт JWT и пишет `login` в журнал; при отказе пишет `login_denied` и отвечает 403.
Внутри Mini App админ получает обычный JWT из BE-03; поле `user.role = admin` показывает вкладку «Админка».
#### Пример JSON
```
{
  "request": {
    "id": 123456789,
    "first_name": "Ivan",
    "auth_date": 1765620000,
    "hash": "9f2c0b...e1"
  },
  "response": {
    "access_token": "eyJhbGciOi...",
    "expires_in": 3600,
    "admin": { "id": 1, "role": "admin", "nickname": "Сова-4821" }
  }
}
```
#### Критерии приемки
Запрос к `/api/v1/admin/overview` с JWT пользователя без роли возвращает 403 `FORBIDDEN`.
Вход через виджет с валидной подписью для ID из `ADMIN_TELEGRAM_IDS` возвращает токен и создаёт запись `login`.
Подпись с изменённым полем возвращает 401 `INIT_DATA_INVALID`; `auth_date` старше 24 часов возвращает 401 `INIT_DATA_EXPIRED`.
Вход не-админа возвращает 403 и создаёт запись `login_denied`.
В БД после входа нет имени, username и фото админа.
### ADM-02. Каркас интерфейса админки
Этап: MVP · Исполнитель: Frontend · Зависит от: FE-01, FE-02, ADM-01 · ТЗ: FR-A1, FR-A2, FR-A4, AS-01
#### Описание задачи
Общий каркас для всех экранов админки: меню (Дашборд, Активность, Пользователи и когорты, Реферальные ссылки, Контент, Настройки, Журнал), фильтр периода, выбор гранулярности, экспорт CSV.
Одна сборка работает внутри Mini App и в браузере по `/admin`.
#### Функциональные требования
Фильтр периода: пресеты «Сегодня», «7 дней», «30 дней», «90 дней», «Год», произвольный диапазон. Даты отображаются в часовом поясе отчётов (`report_timezone`, по умолчанию Europe/Moscow).
Гранулярность: `hour`, `day`, `week`, `month`, `year`. Значение `hour` доступно только для периода не длиннее 31 дня и только на экране «Активность».
Состояние фильтров хранится в query-параметрах URL, ссылку можно скопировать.
Кнопка «Экспорт CSV» на каждом отчёте вызывает соответствующий эндпоинт AN-08.
Вёрстка корректна от ширины 360 px; таблицы прокручиваются горизонтально.
Состояния загрузки, пустых данных и ошибки показываются на каждом виджете отдельно.
#### Алгоритм работы
При открытии проверяется JWT; без роли `admin` показывается экран «Нет доступа».
Фильтры читаются из URL, при отсутствии ставится «30 дней, по дням».
При смене фильтра обновляется URL и перезапрашиваются данные экрана.
#### Пример JSON
```
{
  "filters": {
    "from": "2026-11-13",
    "to": "2026-12-13",
    "granularity": "day",
    "timezone": "Europe/Moscow"
  }
}
```
#### Критерии приемки
Пользователь без роли видит «Нет доступа», вкладка «Админка» в Mini App ему не показывается.
Скопированная ссылка с фильтрами открывает тот же период и гранулярность.
Гранулярность `hour` недоступна при периоде больше 31 дня.
На ширине 360 px нет горизонтального скролла страницы, кроме таблиц.
### ADM-03. Реферальные ссылки: бэкенд
Этап: MVP · Исполнитель: Backend · Зависит от: BE-02, ADM-01 · ТЗ: AS-03, 7.3, 8 (referral_links)
#### Описание задачи
CRUD реферальных ссылок с генерацией URL вида `https://t.me/<BOT_USERNAME>/<MINIAPP_SHORT_NAME>?startapp=ref_<code>` и QR-кода.
Статистика ссылок считается в AN-07, атрибуция пользователей в BE-04.
#### Функциональные требования
`POST /api/v1/admin/referral-links`: поля `name` (1–100 символов, обязательно), `channel` (`telegram_channel` / `blogger` / `ads` / `other`), `code` (необязательно; 8–12 символов `[A-Za-z0-9_-]`; если не передан, генерируется случайный из 10 символов), `comment` (до 500 символов), expires_at (необязательно; после этой даты ссылка работает как приостановленная). Поле created_by сервер заполняет ID текущего админа.
Код уникален глобально, в том числе среди архивных: при совпадении 409 `REFERRAL_CODE_TAKEN`; при неверном формате 422 `REFERRAL_CODE_INVALID`.
`GET /api/v1/admin/referral-links?``q=&status=&channel=&sort=&order``=&page=&page_size=` возвращает список со статистикой за всё время (`opens`, `unique_users`, `new_users`, `activated`, `retention_d7` — те же формулы, что в AN-07); `q` — поиск по названию, `sort` — любая колонка списка.
`GET /api/v1/admin/referral-links/{id}`; несуществующий id: 404 `REFERRAL_LINK_NOT_FOUND`.
`PATCH /api/v1/admin/referral-links/{id}` меняет `name`, `comment`, expires_at, `status`. Переходы статусов: `active ↔ paused`, `active|paused → archived`. Из `archived` переходов нет: 409 `REFERRAL_LINK_ARCHIVED`. Код и канал после создания не меняются.
`GET /api/v1/admin/referral-links/{id}/qr.png` отдаёт PNG 512×512 с URL ссылки.
Все изменения пишутся в `admin_audit_log` (`referral_link_created`, `referral_link_updated`).
#### Алгоритм работы
Админ заполняет форму, сервер валидирует поля и генерирует код при необходимости.
Сервер собирает `url` из `BOT_USERNAME`, `MINIAPP_SHORT_NAME` и `ref_<code>`.
Ссылка сохраняется со статусом `active`, пишется журнал.
При смене статуса сервер проверяет допустимость перехода; на атрибуцию статус влияет так, как описано в BE-04 (`paused``, archived и истёкший expires_at` дают `organic_inactive_link`).
#### Пример JSON
```
{
  "request": {
    "name": "Канал EnglishDaily, пост 12.12",
    "channel": "telegram_channel",
    "code": "ed_dec12",
    "comment": "Пост с закрепом",
    "expires_at": null
  },
  "response": {
    "id": 7,
    "name": "Канал EnglishDaily, пост 12.12",
    "channel": "telegram_channel",
    "code": "ed_dec12",
    "url": "https://t.me/english_bot/app?startapp=ref_ed_dec12",
    "status": "active",
    "comment": "Пост с закрепом",
    "expires_at": null,
    "created_by": 1,
    "created_at": "2026-12-13T09:00:00Z",
    "stats": { "opens": 0, "]]>unique_users": 0, "new_users": 0, "activated": 0, "retention_d7": null }
  }
}
```
#### Критерии приемки
Создание без `code` возвращает ссылку с 10-символьным кодом и корректным `url`.
Повтор существующего кода, в том числе архивного, возвращает 409 `REFERRAL_CODE_TAKEN`.
Код `ab` или `код!` возвращает 422 `REFERRAL_CODE_INVALID`.
Перевод из `archived` в `active` возвращает 409 `REFERRAL_LINK_ARCHIVED`.
QR-код сканируется телефоном и открывает Mini App с нужным `start_param`.
Каждое создание и изменение видно в журнале действий.
### ADM-04. Реферальные ссылки: интерфейс
Этап: MVP · Исполнитель: Frontend · Зависит от: ADM-02, ADM-03, AN-07 · ТЗ: AS-03, AS-04
#### Описание задачи
Экран «Реферальные ссылки»: список, создание, карточка ссылки со статистикой и воронкой, копирование URL, скачивание QR, смена статуса.
#### Функциональные требования
Список: колонки «Название», «Канал», «Код», «Статус», «Открытия», «Уникальные пользователи», «Новые пользователи», «Активировались», «Удержание D7», «Создана»; поиск по названию; фильтры по статусу и каналу; сортировка по любой колонке (на сервере).
Форма создания: поля `name`, `channel`, `code` (необязательно, с подсказкой формата), `comment`. Ошибки сервера `REFERRAL_CODE_TAKEN` и `REFERRAL_CODE_INVALID` выводятся под полем «Код».
Кнопки «Скопировать ссылку» (копирует `url`, показывает тост «Скопировано») и «Скачать QR» (`qr.png`).
Карточка ссылки: метрики AN-07 за выбранный период (`opens`, `unique_users`, `new_users`, `activated`, `retention_d7`), график открытий и новых пользователей по дням, воронка «открытие → регистрация → онбординг → первый урок → вернулся на 7-й день».
Смена статуса: «Приостановить», «Возобновить», «В архив». Перевод в архив требует подтверждения в модальном окне с текстом «Действие необратимо».
Архивные ссылки скрыты из списка по умолчанию, доступны фильтром «Архив».
#### Алгоритм работы
Экран запрашивает `GET /admin/referral-links` с фильтрами из URL.
При создании отправляется `POST /admin/referral-links`; после успеха открывается карточка новой ссылки.
Карточка запрашивает `GET /admin/referral-links/{id}` и `GET /admin/referral-links/{id}/stats?from=&to=` (AN-07).
Смена статуса отправляет `PATCH` и обновляет карточку и список.
#### Пример JSON
```
{
  "items": [
    {
      "id": 7,
      "name": "Канал EnglishDaily, пост 12.12",
      "channel": "telegram_channel",
      "code": "ed_dec12",
      "status": "active",
      "created_at": "2026-12-13T09:00:00Z",
      "stats": { "opens": 412, "unique_users": 301, "new_users": 238, "activated": 174, "retention_d7": 0.27Критерии приемки
Созданная через форму ссылка сразу видна в списке со статусом «Активна».
Ошибка занятого кода показывается под полем «Код», форма не сбрасывается.
Кнопка «Скопировать ссылку» кладёт в буфер точный `url` из ответа сервера.
Перевод в архив без подтверждения невозможен; после подтверждения кнопки смены статуса пропадают.
Цифры в карточке совпадают с ответом AN-07 за тот же период.
### ADM-05. Импорт контента
Этап: MVP · Исполнитель: Backend + Frontend · Зависит от: ADM-01, ADM-02, CNT-01 · ТЗ: FR-C7, 16
#### Описание задачи
Загрузка файлов контента (темы, слова, грамматика, вопросы теста уровня) в формате CNT-01 через админку с предварительной проверкой и отчётом об ошибках.
После успешного импорта ставятся задачи генерации озвучки (CNT-04).
#### Функциональные требования
`POST /api/v1/admin/content/import` (multipart): поля `file` (JSON или CSV, до 20 МБ), `type` (`topics` / `words` / `grammar` / `placement`), `dry_run` (`true` / `false`, по умолчанию `true`).
Файл валидируется схемой из `packages/content-schema`. Импорт транзакционный на весь файл: при хотя бы одной ошибке ничего не сохраняется.
Ответ содержит `import_id`, `status` (`validated` / `applied` / `failed`), счётчики `created`, `updated`, `unchanged`, `errors` и список ошибок с номером строки, полем и кодом.
Слово идентифицируется ключом `text#pos`; повторный импорт того же файла даёт `created = 0`, `updated = 0`.
Обязательные поля атрибуции (источник, лицензия, автор, ссылка) проверяются для словарных статей и примеров (раздел 16.2); без них строка считается ошибкой `ATTRIBUTION_MISSING`.
Каждый импорт пишется в `content_imports` и в `admin_audit_log` (`content_import`).
Для новых и изменённых слов без аудио ставится задача в очередь `tts`.
Интерфейс: выбор типа, загрузка файла, кнопка «Проверить», таблица ошибок, кнопка «Применить» активна только после успешной проверки того же файла.
Слишком большой файл: 413 `FILE_TOO_LARGE`; неизвестный `type`: 422 `VALIDATION_ERROR`.
#### Алгоритм работы
Админ выбирает тип и файл, нажимает «Проверить», уходит запрос с `dry_run = true`.
Сервер парсит файл, валидирует каждую строку, сравнивает с БД по ключам и возвращает отчёт без записи.
Если ошибок нет, админ нажимает «Применить», уходит тот же файл с `dry_run = false`.
Сервер повторяет валидацию и в одной транзакции пишет изменения, затем ставит задачи `tts`.
Результат сохраняется в `content_imports`, админ видит итог.
#### Пример JSON
```
{
  "import_id": 12,
  "type": "words",
  "dry_run": true,
  "status": "failed",
  "counts": { "created": 0, "updated": 0, "unchanged": 0, "errors": 2 },
  "errors": [
    { "row": 14, "field": "cefr", "code": "VALIDATION_ERROR", "message": "Допустимо A1, A2, B1, B2" },
    { "row": 27, "field": "examples[0].source", "code": "ATTRIBUTION_MISSING", "message": "Не указан источник примера" }
  ]
}
```
#### Критерии приемки
Файл с одной ошибкой не изменяет ни одной записи в БД даже при `dry_run = false`.
Повторный импорт того же файла возвращает `created = 0` и `updated = 0`.
Строка без источника примера возвращает `ATTRIBUTION_MISSING` с номером строки.
После применения для новых слов появляются задачи в очереди `tts`, через 10 минут у них есть `audio_url`.
Кнопка «Применить» неактивна, пока проверка не прошла без ошибок.
Импорт виден в журнале действий.
### ADM-06. Настройки и журнал действий
Этап: MVP · Исполнитель: Backend + Frontend · Зависит от: ADM-01, ADM-02, BE-02 · ТЗ: FR-A1 («Настройки», «Журнал аудита»), AS-02 (порог оттока), FR-P1, FR-P3, 15.1
#### Описание задачи
Экран настроек: порог оттока, часовой пояс отчётов, правила начисления XP, параметры FSRS.
Экран журнала действий админов с фильтрами.
#### Функциональные требования
`GET /api/v1/admin/settings` возвращает все настройки из таблицы `settings`.
`PATCH /api/v1/admin/settings` принимает частичный объект. Валидация: `churn_threshold_days` целое 7–90; `report_timezone` из базы IANA; `xp_rules.*` целые ≥ 0, `daily_cap` 100–10000, `min_answer_ms` 100–2000; `fsrs.request_retention` 0.80–0.97. Ошибка: 422 `VALIDATION_ERROR` с полем в `details`.
Изменение `churn_threshold_days` ставит задачу пересчёта оттока (AN-03) и показывает в интерфейсе «Пересчёт запущен».
Изменение настроек действует для новых событий; уже начисленный XP не пересчитывается.
Каждое изменение пишется в `admin_audit_log` (`settings_updated`) со старым и новым значением.
`GET /api/v1/admin/audit-log?from=&to=&action=&admin_id=&page=&page_size=` возвращает записи журнала, новые сверху.
#### Алгоритм работы
Админ открывает настройки, фронт загружает текущие значения.
Админ меняет значение и сохраняет, фронт отправляет только изменённые поля.
Сервер валидирует, сохраняет, пишет журнал, сбрасывает кэш настроек во всех инстансах (Redis pub/sub).
Если изменён порог оттока, ставится задача `churn_recompute`.
#### Пример JSON
```
{
  "request": { "churn_threshold_days": 21 },
  "response": {
    "churn_threshold_days": 21,
    "report_timezone": "Europe/Moscow",
    "xp_rules": {
      "new_word_correct": 10,
      "review_correct": 5,
      "grammar_correct": 10,
      "lesson_bonus": 20,
      "daily_cap": 2000,
      "min_answer_ms": 300
    },
    "fsrs": { "request_retention": 0.9, "fast_ms": 2500, "slow_ms": 10000 },
    "recompute": { "churn": "queued" }
  }
}
```
#### Критерии приемки
`churn_threshold_days = 5` возвращает 422 `VALIDATION_ERROR` с `details.field = churn_threshold_days`.
После смены порога на 21 день отчёт по оттоку за прошлый месяц пересчитывается в течение 15 минут.
Изменение `xp_rules.review_correct` применяется к следующему ответу без перезапуска сервера.
В журнале видна запись со старым и новым значением и автором изменения.
Фильтр журнала по `action` возвращает только записи этого типа.
### ADM-07. Экран «Дашборд»
Этап: MVP · Исполнитель: Frontend · Зависит от: ADM-02, AN-04 · ТЗ: FR-A1 («Дашборд»), AS-02 (карточки KPI), 11.2
#### Описание задачи
Стартовый экран админки с ключевыми метриками за выбранный период и сравнением с предыдущим периодом той же длины. Данные из `GET /admin/overview` (AN-04).
#### Функциональные требования
Карточки: DAU (среднее за период), WAU, MAU, новые пользователи, ушедшие, вернувшиеся, доля оттока (`churn_rate`), завершённые уроки, среднее время в приложении на активного пользователя, заблокировавшие бота, всего пользователей.
На каждой карточке: значение, изменение в % к предыдущему периоду, цвет изменения (для «Ушедшие» и `churn_rate` рост показывается красным), тултип с определением метрики из раздела 11 ТЗ.
Если предыдущее значение равно 0, изменение показывается как «—».
График «DAU по дням» и график «Новые против ушедших» за период.
Подпись «Данные обновлены: <время>» из поля `data_updated_at`.
#### Алгоритм работы
Экран читает фильтр периода и запрашивает `GET /admin/overview?from=&to=`.
Рендерит карточки и графики из ответа; фронт ничего не пересчитывает, кроме форматирования.
Клик по карточке переводит на детальный экран (Активность или Пользователи и когорты) с тем же периодом.
#### Пример JSON
```
{
  "card": {
    "metric": "churned_users",
    "value": 140,
    "previous": 118,
    "change_pct": 18.6,
    "trend": "bad"
  }
}
```
#### Критерии приемки
Все одиннадцать карточек отображают значения, совпадающие с ответом `GET /admin/overview` за тот же период.
При предыдущем значении 0 вместо процента выводится «—».
Рост оттока показан красным, рост DAU зелёным.
Экран загружается за 2 секунды или быстрее на периоде «Год» при 100 000 пользователей в тестовых данных.
### ADM-08. Экран «Активность»
Этап: MVP · Исполнитель: Frontend · Зависит от: ADM-02, AN-05 · ТЗ: AS-01, FR-A2
#### Описание задачи
Графики активности по часам, дням, неделям, месяцам и годам, распределение по часу суток и дню недели, тепловая карта «день недели × час». Данные из AN-05.
#### Функциональные требования
Выбор метрики: `active_users`, `wau_rolling`, `mau_rolling`, `lessons_completed`, `sessions`, `avg_time_per_user_s`. Метрики wau_rolling и mau_rolling доступны только при гранулярности day, при другой гранулярности они неактивны в списке.
Линейный график по выбранной гранулярности с переключателем «Сравнить с предыдущим периодом» (вторая линия пунктиром).
Столбчатые диаграммы «Активность по часу суток» (0–23) и «по дню недели» (Пн–Вс) и тепловая карта 7 × 24 за выбранный период.
Все часы и дни показаны в `report_timezone`, подпись часового пояса видна на экране.
Тултип точки: дата или час, значение, значение за предыдущий период (если включено сравнение).
#### Алгоритм работы
Экран запрашивает `GET /admin/activity?metric=&granularity=&from=&to=&compare=` для графика.
Параллельно запрашивает `GET /admin/activity/distribution?by=hour_of_day|day_of_week|heatmap&metric=&from=&to=`.
При смене метрики или фильтра запросы повторяются.
#### Пример JSON
```
{
  "query": {
    "metric": "active_users",
    "granularity": "hour",
    "from": "2026-12-06",
    "to": "2026-12-13",
    "compare": true
  }
}
```
#### Критерии приемки
Для каждой из пяти гранулярностей график строится без ошибок, число точек равно числу интервалов в периоде.
Тепловая карта содержит 168 ячеек, часы в поясе отчётов.
Переключатель сравнения добавляет вторую линию с данными предыдущего периода.
Значения на графике совпадают с CSV-экспортом того же отчёта.
### ADM-09. Экран «Пользователи и когорты»
Этап: MVP · Исполнитель: Frontend · Зависит от: ADM-02, AN-06 · ТЗ: AS-02, FR-A2, 11.2
#### Описание задачи
Экран движения аудитории: новые, ушедшие, вернувшиеся по периодам, источники привлечения, таблица когортного удержания. Данные из AN-06.
#### Функциональные требования
Столбчатая диаграмма «Движение аудитории»: новые и вернувшиеся вверх, ушедшие вниз, линия чистого прироста. Гранулярность: `day`, `week`, `month`, `year` (без `hour`).
Разбивка новых по источнику: `organic`, `referral`, `organic_inactive_link`, топ-10 реферальных ссылок (`GET /admin/users/sources`).
Когортная таблица: строки — недели или месяцы регистрации, столбцы — дни 1, 7, 14, 30, 60, 90; ячейка — доля в % и абсолютное число в тултипе; цвет по интенсивности.
Переключатель режима удержания: «Классическое» (`classic`, по умолчанию) и «Скользящее» (`rolling`), с тултипом-определением каждого.
Ячейки, для которых день N ещё не наступил, пустые (не 0%).
Фильтр когорт по источнику и по реферальной ссылке.
#### Алгоритм работы
Экран запрашивает `GET /admin/users/flow`, `GET /admin/users/sources` и `GET /admin/retention` с фильтрами.
Рендерит диаграмму, разбивку и таблицу; `null` в ячейке когорты рисуется пустой ячейкой.
Смена режима или фильтра перезапрашивает только когорты.
#### Пример JSON
```
{
  "cohort_cell": {
    "cohort": "2026-11-02",
    "day": 30,
    "value_pct": null,
    "users": null,
    "reason": "day_not_reached"
  }
}
```
#### Критерии приемки
На этом экране нельзя выбрать гранулярность `hour`.
Сумма новых по источникам равна общему числу новых за период.
Ячейки будущих дней пустые, а не 0%.
Переключение режима меняет значения и подпись режима; по умолчанию открывается `classic`.
Фильтр по ссылке показывает когорты только пришедших по ней пользователей.
## Эпик AN. Аналитика и отчёты
### AN-01. Хранилище событий и приём клиентских событий
Этап: MVP · Исполнитель: Backend · Зависит от: BE-01, BE-02 · ТЗ: 11.1, 11.4, 8 (events)
#### Описание задачи
Единая таблица `events` (партиции по месяцам) для серверных и клиентских событий; источник данных для всех отчётов админки.
Серверные события пишутся в той же транзакции, что и бизнес-действие. Клиент может отправлять только `screen_view` и `session_heartbeat`.
#### Функциональные требования
Поля `events`: `id`, `user_id`, `name`, `app_session_id`, `occurred_at` (UTC; для клиентских событий — client_ts из запроса), `received_at`, `props` (jsonb), `source` (`server` / `client`).
Серверные события: `user_registered`, `app_open`, `onboarding_completed`, `lesson_started`, `lesson_completed`, `answer_submitted`, `review_completed`, `level_changed`, `referral_``open, referral_signup`, `bot_blocked`, `bot_unblocked`, `account_deleted`.
`POST /api/v1/events` (JWT): массив до 50 событий; принимаются только `screen_view` (`props.screen`) и `session_heartbeat` (`props` пустой; одно событие = 30 с в открытом приложении, FE-12). Ответ 202 `{"accepted": n, "rejected": m}`; отклонённые события не ломают пакет.
`client_ts` старше 24 часов или позже серверного времени более чем на 5 минут отклоняется.
В `props` запрещены персональные данные; список допустимых ключей задан схемой для каждого события.
Партиции на следующий месяц создаются заранее ежемесячной задачей; хранение сырых событий 24 месяца.
Удаление аккаунта (BE-17) обезличивает события: `user_id` заменяется на `null`, событие `account_deleted` сохраняется без `user_id` с хэшем внутреннего ID.
#### Алгоритм работы
Сервис выполняет бизнес-действие и в той же транзакции вставляет событие.
Клиент копит `screen_view` и `session_heartbeat` и отправляет пачкой раз в 30 секунд и при сворачивании приложения.
Сервер валидирует каждое событие, вставляет принятые одной командой и возвращает счётчики.
#### Пример JSON
```
{
  "request": {
    "events": [
      { "name": "screen_view", "app_session_id": "4b8f0f8e-2d1c-4c9a-9a51-3f8f6a0c2b11", "client_ts": "2026-12-13T10:15:02Z", "props": { "screen": "home" } },
      { "name": "session_heartbeat", "app_session_id": "4b8f0f8e-2d1c-4c9a-9a51-3f8f6a0c2b11", "client_ts": "2026-12-13T10:15:32Z", "props": {} },
      { "name": "lesson_completed", "app_session_id": "4b8f0f8e-2d1c-4c9a-9a51-3f8f6a0c2b11", "client_ts": "2026-12-13T10:16:00Z", "props": {} }
    ]
  },
  "response": { "accepted": 2, "rejected": 1 }
}
```
#### Критерии приемки
Завершение урока создаёт ровно одно событие `lesson_completed`; при откате транзакции события нет.
Клиентское событие `lesson_completed` отклоняется, остальные события пакета принимаются.
Пакет из 51 события возвращает 422 `VALIDATION_ERROR`.
Событие с `occurred_at` на 2 дня в прошлом отклоняется.
После удаления аккаунта в `events` нет строк с `user_id` этого пользователя.
### AN-02. Агрегаты активности и сессий
Этап: MVP · Исполнитель: Backend · Зависит от: AN-01 · ТЗ: AS-01, 11.3
#### Описание задачи
Фоновые задачи считают агрегаты, из которых строятся отчёты: почасовая активность пользователей и длительность сессий приложения.
Отчёты не читают сырые события напрямую, кроме сверки (AN-09).
#### Функциональные требования
`user_activity_hourly`: `hour_utc`, `user_id`, `events_count`, `lessons_completed`, `foreground_seconds` (30 × число session_heartbeat в часе). Активным в часе считается пользователь с любым событием `source = server` или `session_heartbeat`.
Часы хранятся в UTC; перевод в `report_timezone` выполняется при запросе отчёта, поэтому смена пояса не требует пересчёта.
`app_sessions`: `app_session_id`, `user_id`, `started_at`, `ended_at`, `duration_s`. Сессия закрывается, если 30 минут нет событий; длительность считается по сумме `foreground_seconds`, а при их отсутствии по разнице первого и последнего события.
Задача `aggregate_hourly` работает каждые 5 минут и пересчитывает текущий и предыдущий час; задача `aggregate_nightly` в 03:00 по `report_timezone` пересчитывает прошедшие сутки целиком.
Задачи идемпотентны: повторный запуск даёт тот же результат (upsert по ключу).
Поле `data_updated_at` (время последнего успешного прогона) доступно отчётам.
#### Алгоритм работы
Задача берёт события за окно пересчёта.
Группирует по `user_id` и часу UTC и делает upsert в `user_activity_hourly`.
Собирает события по `app_session_id`, закрывает сессии без событий 30 минут и обновляет `ended_at` и `duration_s` в записях `app_sessions`, созданных при входе (BE-03).
Сохраняет `data_updated_at`.
#### Пример JSON
```
{
  "user_activity_hourly": {
    "hour_utc": "2026-12-13T07:00:00Z",
    "user_id": 10452,
    "events_count": 38,
    "lessons_completed": 2,
    "foreground_seconds": 840
  },
  "app_session": {
    "app_session_id": "4b8f0f8e-2d1c-4c9a-9a51-3f8f6a0c2b11",
    "user_id": 10452,
    "started_at": "2026-12-13T07:02:11Z",
    "ended_at": "2026-12-13T07:17:40Z",
    "duration_s": 840
  }
}
```
#### Критерии приемки
Новое событие попадает в агрегат не позже чем через 10 минут.
Двойной запуск задачи за одно окно не меняет значения агрегатов.
Смена `report_timezone` с Europe/Moscow на Asia/Yekaterinburg сдвигает почасовой график на 2 часа без пересчёта агрегатов.
Сессия с паузой 31 минута между событиями учитывается как две сессии.
### AN-03. Отток, возвраты и блокировка бота
Этап: MVP · Исполнитель: Backend · Зависит от: AN-02, BOT-01 · ТЗ: AS-02, 11.2, FR-N3
#### Описание задачи
Ночная задача определяет состояние жизненного цикла каждого пользователя и пишет переходы в `user_lifecycle_events`.
Порог оттока берётся из `settings.churn_threshold_days` (по умолчанию 14).
#### Функциональные требования
Состояния `users.lifecycle_state`: `active` (присваивается при регистрации и при возврате), `churned`, `deleted`.
Пользователь становится `churned` в дату D, если последняя активность была в дату D − N, где N = `churn_threshold_days`. Событие `churned` датируется днём D.
Пользователь в состоянии `churned`, проявивший активность, переходит в `active` с событием `returned` в дату активности.
События `bot_blocked` и `bot_unblocked` из BOT-01 переносятся в `user_lifecycle_events` и не меняют `lifecycle_state`: блокировка бота не равна уходу из приложения.
Поля `user_lifecycle_events`: `user_id`, `type` (`registered`, `churned`, `returned`, `bot_blocked`, `bot_unblocked`, `deleted`), `date` (в `report_timezone`), `created_at`.
Задача `churn_recompute` при смене порога пересчитывает все события `churned` и `returned` с даты запуска продукта; старые события этих типов удаляются и создаются заново в одной транзакции.
Задача `churn_nightly` запускается в 03:30 по `report_timezone`, после `aggregate_nightly`.
#### Алгоритм работы
Задача находит пользователей не в состоянии `churned` и `deleted`, у которых последняя активная дата раньше текущей даты минус N дней.
Переводит их в `churned` и пишет событие.
Находит пользователей в `churned`, у которых есть активность после даты ухода, переводит в `active` и пишет `returned`.
При пересчёте проходит историю активности каждого пользователя по дням и восстанавливает последовательность событий.
#### Пример JSON
```
{
  "lifecycle_events": [
    { "user_id": 10452, "type": "registered", "date": "2026-10-01" },
    { "user_id": 10452, "type": "churned", "date": "2026-10-25" },
    { "user_id": 10452, "type": "returned", "date": "2026-11-03" },
    { "user_id": 10452, "type": "bot_blocked", "date": "2026-11-20" }
  ]
}
```
#### Критерии приемки
Пользователь с последней активностью 1 декабря при пороге 14 получает `churned` с датой 15 декабря.
Активность такого пользователя 20 декабря создаёт `returned` с датой 20 декабря.
Блокировка бота не меняет `lifecycle_state`.
После смены порога на 21 день число `churned` за прошлые периоды пересчитано, дубликатов событий нет.
Повторный запуск ночной задачи в тот же день не создаёт новых событий.
### AN-04. Отчёт «Дашборд»: GET /admin/overview
Этап: MVP · Исполнитель: Backend · Зависит от: AN-02, AN-03, ADM-01 · ТЗ: AS-02, 11.2
#### Описание задачи
Сводка ключевых метрик за период и за предыдущий период той же длины для экрана ADM-07.
#### Функциональные требования
`GET /api/v1/admin/overview?from=YYYY-MM-DD&to=YYYY-MM-DD`; границы включительные, даты в `report_timezone`. `from > to` или период длиннее 366 дней: 422 `VALIDATION_ERROR`.
Метрики и формулы:
`dau_avg` — среднее за дни периода числа уникальных активных пользователей за день;
`wau` и `mau` — уникальные активные за 7 и 30 дней, заканчивающиеся датой `to`;
`new_users` — события `registered` в периоде;
`churned_users` — события `churned` в периоде;
`returned_users` — события `returned` в периоде;
`churn_rate` = `churned_users` / число пользователей в состоянии `active` на начало дня `from`; при нулевой базе `null`;
`lessons_completed` — события `lesson_completed`;
`avg_time_per_user_s` — сумма `duration_s` сессий приложения, делённая на число уникальных активных за период;
`bot_blocked_users` — события `bot_blocked` в периоде; total_users — все неудалённые пользователи на конец дня to (карточка «Всего пользователей» из AS-02).
Для каждой метрики возвращаются `value`, `previous`, `change_pct` (`null`, если `previous = 0`).
В ответе есть ряды `dau_series` и `flow_series` (новые, ушедшие по дням), `timezone`, `data_updated_at`.
Активный пользователь за день определяется по `user_activity_hourly` (хотя бы один час активности в эти сутки по `report_timezone`), а не по `user_daily_stats`, которая ведётся в часовом поясе пользователя.
Ответ кэшируется в Redis на 5 минут по ключу параметров.
#### Алгоритм работы
Сервер валидирует период и вычисляет предыдущий период той же длины, заканчивающийся днём раньше `from`.
Проверяет кэш; при промахе считает метрики по `user_activity_hourly`, `app_sessions`, `user_lifecycle_events` и `events`.
Формирует ответ, кладёт в кэш и возвращает.
#### Пример JSON
```
{
  "period": { "from": "2026-11-14", "to": "2026-12-13" },
  "previous_period": { "from": "2026-10-15", "to": "2026-11-13" },
  "timezone": "Europe/Moscow",
  "metrics": {
    "dau_avg": { "value": 1820, "previous": 1610, "change_pct": 13.0 },
    "wau": { "value": 5400, "previous": 4900, "change_pct": 10.2 },
    "mau": { "value": 12300, "previous": 11000, "change_pct": 11.8 },
    "new_users": { "value": 3100, "previous": 2800, "change_pct": 10.7 },
    "churned_users": { "value": 140, "previous": 118, "change_pct": 18.6 },
    "returned_users": { "value": 95, "previous": 0, "change_pct": null },
    "churn_rate": { "value": 0.0124, "previous": 0.0113, "change_pct": 9.7 },
    "lessons_completed": { "value": 48200, "previous": 41000, "change_pct": 17.6 },
    "avg_time_per_user_s": { "value": 1260, "previous": 1180, "change_pct": 6.8 },
    "bot_blocked_users": { "value": 37, "previous": 29, "change_pct": 27.6 }]]>,
    "total_users": { "value": 48210, "previous": 45110, "change_pct": 6.9 }
  },
  "dau_series": [ { "date": "2026-11-14", "value": 1700 } ],
  "flow_series": [ { "date": "2026-11-14", "new": 98, "churned": 4, "returned": 3 } ],
  "data_updated_at": "2026-12-13T09:55:00Z"
}
```
#### Критерии приемки
На наборе тестовых данных значения всех одиннадцати метрик совпадают с контрольными SQL-запросами из AN-09.
`change_pct` равен `null` при `previous = 0`.
Период из 367 дней возвращает 422.
Пользователь из Владивостока, занимавшийся в 01:00 по местному времени 14 декабря, учитывается в DAU за 13 декабря по Москве.
Ответ за год при 100 000 пользователей возвращается быстрее 1,5 секунды без кэша.
### AN-05. Отчёт «Активность»: динамика и распределения
Этап: MVP · Исполнитель: Backend · Зависит от: AN-02, ADM-01 · ТЗ: AS-01, 11.3
#### Описание задачи
Ряды метрик активности по часам, дням, неделям, месяцам и годам с сравнением с предыдущим периодом и распределения по часу суток и дню недели для экрана ADM-08.
#### Функциональные требования
`GET /api/v1/admin/activity?metric=&granularity=&from=&to=&compare=true|false`.
`metric`: `active_users` (уникальные активные в интервале), `wau_rolling` и `mau_rolling` (уникальные за 7 и 30 дней, заканчивающиеся концом интервала; только для `granularity = day`), `lessons_completed`, `sessions` (число сессий приложения, начавшихся в интервале), `avg_time_per_user_s`.
`granularity`: `hour` (период ≤ 31 день), `day` (≤ 366 дней), `week` (ISO-неделя с понедельника), `month`, `year`. Нарушение ограничений: 422 `VALIDATION_ERROR`.
Интервалы без данных возвращаются с значением 0; неполные крайние интервалы помечаются `partial: true`.
При `compare = true` возвращается `previous_series` той же длины, сдвинутая на длину периода.
`GET /api/v1/admin/activity/distribution?by=hour_of_day|day_of_week|heatmap&metric=active_users|lessons_completed&from=&to=` возвращает 24 значения, 7 значений или матрицу 7 × 24. Значение — среднее за период на один час (или день) данного типа. День недели: 1 = понедельник.
Все границы интервалов считаются в `report_timezone`.
#### Алгоритм работы
Сервер валидирует сочетание метрики, гранулярности и длины периода.
Строит сетку интервалов в `report_timezone`, переводит её в UTC и агрегирует `user_activity_hourly` и `app_sessions`.
При `compare = true` повторяет расчёт для предыдущего периода.
Для распределений группирует по часу и дню недели локального времени отчёта и делит на число таких часов или дней в периоде.
#### Пример JSON
```
{
  "metric": "active_users",
  "granularity": "day",
  "timezone": "Europe/Moscow",
  "series": [
    { "start": "2026-12-12", "value": 1904, "partial": false },
    { "start": "2026-12-13", "value": 1210, "partial": true }
  ],
  "previous_series": [
    { "start": "2026-12-10", "value": 1850, "partial": false },
    { "start": "2026-12-11", "value": 1877, "partial": false }
  ],
  "distribution": {
    "by": "hour_of_day",
    "values": [12, 8, 5, 3, 2, 4, 20, 85, 140, 120, 98, 90, 110, 105, 95, 100, 115, 130, 160, 190, 210, 180, 120, 40]
  }
}
```
#### Критерии приемки
Запрос `granularity = hour` на период 32 дня возвращает 422.
Запрос `wau_rolling` с `granularity = week` возвращает 422.
Сумма `lessons_completed` по часам за сутки равна значению за эти сутки при `granularity = day`.
Недели начинаются с понедельника 00:00 по `report_timezone`.
Распределение `heatmap` возвращает матрицу 7 × 24.
### AN-06. Отчёты «Движение аудитории», «Источники» и «Когорты»
Этап: MVP · Исполнитель: Backend · Зависит от: AN-03, BE-04, ADM-01 · ТЗ: AS-02, 11.2
#### Описание задачи
Три отчёта для экрана ADM-09: движение аудитории по периодам, источники новых пользователей, когортное удержание.
#### Функциональные требования
`GET /api/v1/admin/users/flow?granularity=day|week|month|year&from=&to=` возвращает по интервалам `new`, `churned`, `returned`, `net` = `new` + `returned` − `churned`. `granularity = hour`: 422 `VALIDATION_ERROR`.
`GET /api/v1/admin/users/sources?from=&to=` возвращает распределение новых по `acquisition_source` (`organic`, `referral`, `organic_inactive_link`) и топ-10 ссылок по числу новых.
`GET /api/v1/admin/retention?cohort=week|month&mode=classic|rolling&from=&to=&source=&referral_link_id=`. `mode` по умолчанию `classic`.
Когорта — пользователи, зарегистрировавшиеся в неделю (месяц). Дни удержания: 1, 7, 14, 30, 60, 90; день 0 — день регистрации пользователя.
`classic`: доля когорты, активная ровно в день N после своей регистрации. `rolling`: доля когорты, активная в день N или позже.
Если для хотя бы одного пользователя когорты день N ещё не наступил, ячейка возвращается с `value_pct: null` и `reason: "day_not_reached"`.
Удалённые пользователи остаются в размере когорты и считаются неактивными после даты удаления.
#### Алгоритм работы
Для движения сервер агрегирует `user_lifecycle_events` по интервалам в `report_timezone`.
Для источников группирует новых пользователей периода по `acquisition_source` и `referral_link_id`.
Для когорт формирует список когорт по дате регистрации и фильтрам, для каждого пользователя проверяет активность в день N (или позже для `rolling`) по `user_activity_hourly`.
Ночная задача кэширует закрытые ячейки когорт в `таблицу retention_cache (создаётся в этой задаче)`; текущие считаются при запросе.
#### Пример JSON
```
{
  "cohort": "week",
  "mode": "classic",
  "days": [1, 7, 14, 30, 60, 90],
  "rows": [
    {
      "cohort_start": "2026-11-02",
      "size": 820,
      "cells": [
        { "day": 1, "value_pct": 46.3, "users": 380 },
        { "day": 7, "value_pct": 24.1, "users": 198 },
        { "day": 14, "value_pct": 17.8, "users": 146 },
        { "day": 30, "value_pct": 11.2, "users": 92 },
        { "day": 60, "value_pct": null, "users": null, "reason": "day_not_reached" },
        { "day": 90, "value_pct": null, "users": null, "reason": "day_not_reached" }
      ]
    }
  ]
}
```
#### Критерии приемки
`GET /admin/users/flow?granularity=hour` возвращает 422.
Сумма по источникам равна `new` за тот же период в отчёте движения.
На контрольном наборе когорта из 10 пользователей, из которых 3 активны в день 7 и ещё 2 только в день 10, даёт D7 `classic` = 30% и `rolling` = 50%.
Ячейки ненаступивших дней возвращают `null`, а не 0.
Фильтр `referral_link_id` оставляет в когортах только пользователей с этой ссылкой.
### AN-07. Статистика реферальных ссылок
Этап: MVP · Исполнитель: Backend · Зависит от: BE-04, ADM-03, AN-02 · ТЗ: AS-04, 7.3, 11.4
#### Описание задачи
Метрики и воронка по каждой реферальной ссылке за период. Клики до открытия Mini App в MVP не считаются (видны только через свой редирект, задача S2-05).
#### Функциональные требования
`GET /api/v1/admin/referral-links/{id}/stats?from=&to=`.
Метрики:
`opens` — число открытий Mini App с `start_param = ref_<code>` (записи `referral_events` с `type = open` из BE-04), включая существующих пользователей;
`unique_users` — уникальные пользователи среди открытий;
`new_users` — пользователи с `acquisition_source = referral` и `referral_link_id` этой ссылки, зарегистрированные в периоде;
`onboarded` — из них завершившие онбординг;
`activated` — из них завершившие хотя бы один урок;
`retention_d7` — доля `new_users`, активных на 7-й день (режим `classic`); пользователи, у которых 7-й день ещё не наступил, исключаются из знаменателя, при пустом знаменателе `null`.
Воронка: `opens` → `new_users` → `onboarded` → `activated` → `retained_d7` (абсолютные числа и конверсия от предыдущего шага).
Ряд `daily_series (opens и new_users по дням)` в `report_timezone`.
Пользователи, открывшие приостановленную или архивную ссылку, учитываются в `opens`, но не в `new_users` (у них `organic_inactive_link`); их число возвращается отдельно в `new_users_inactive_link`.
Несуществующая ссылка: 404 `REFERRAL_LINK_NOT_FOUND`.
#### Алгоритм работы
Сервер проверяет ссылку и период.
Считает `opens` и `unique_users` по `referral_events` (`type = open`) этой ссылки.
Выбирает новых пользователей ссылки и по ним считает шаги воронки по событиям `onboarding_completed`, `lesson_completed` и `user_activity_hourly`.
Возвращает метрики, воронку и ряд.
#### Пример JSON
```
{
  "referral_link_id": 7,
  "period": { "from": "2026-12-01", "to": "2026-12-13" },
  "metrics": {
    "opens": 412,
    "unique_users": 301,
    "new_users": 238,
    "new_users_inactive_link": 0,
    "onboarded": 201,
    "activated": 174,
    "retention_d7": 0.27
  },
  "funnel": [
    { "step": "opens", "count": 412, "conversion_from_prev": null },
    { "step": "new_users", "count": 238, "conversion_from_prev": 0.578 },
    { "step": "onboarded", "count": 201, "conversion_from_prev": 0.845 },
    { "step": "activated", "count": 174, "conversion_from_prev": 0.866 },
    { "step": "retained_d7", "count": 41, "conversion_from_prev": 0.236 }
  ],
  "daily_series": [ { "date": "2026-12-12", "opens": 97, "new_usersКритерии приемки
Новый пользователь, открывший ссылку, увеличивает `opens`, `unique_users` и `new_users` на 1.
Существующий пользователь, открывший ссылку, увеличивает `opens`, но не `new_users` (first touch).
Открытие приостановленной ссылки новым пользователем увеличивает `new_users_inactive_link`, а не `new_users`.
Сумма `new_users` по всем ссылкам за период равна числу `referral` в отчёте «Источники» (AN-06).
`retention_d7` равен `null` для ссылки, созданной 3 дня назад.
### AN-08. Экспорт отчётов в CSV
Этап: MVP · Исполнитель: Backend · Зависит от: AN-04, AN-05, AN-06, AN-07 · ТЗ: FR-A2, FR-A3, 10.1
#### Описание задачи
Выгрузка любого отчёта админки в CSV с теми же фильтрами, что на экране. В выгрузках нет Telegram ID и других персональных данных.
#### Функциональные требования
`GET /api/v1/admin/export/{report}.csv`, где `report`: `overview`, `activity`, `activity-distribution`, `users-flow`, `users-sources`, `retention`, `referral-links`, `referral-link-stats`. Параметры совпадают с соответствующим JSON-эндпоинтом (для `referral-link-stats` добавляется `id`).
Формат: UTF-8 с BOM, разделитель `;`, десятичный разделитель `.`, даты ISO 8601 в `report_timezone`, первая строка — заголовки на английском (имена полей API).
Имя файла: `<report>_<from>_<to>.csv`, заголовок `Content-Disposition: attachment`.
В выгрузке запрещены колонки `telegram_id` и псевдонимы пользователей; выгрузки пользователей построчно в MVP нет.
Каждая выгрузка пишется в `admin_audit_log` (`export`, с именем отчёта и параметрами).
#### Алгоритм работы
Сервер вызывает тот же сервис, что и JSON-эндпоинт.
Преобразует результат в плоскую таблицу и отдаёт потоком.
Пишет запись в журнал.
#### Пример JSON
```
{
  "request": "GET /api/v1/admin/export/users-flow.csv?granularity=week&from=2026-11-02&to=2026-12-13",
  "response_headers": {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": "attachment; filename=users-flow_2026-11-02_2026-12-13.csv"
  },
  "csv_first_lines": [
    "start;new;churned;returned;net",
    "2026-11-02;640;31;12;621"
  ]
}
```
#### Критерии приемки
CSV каждого из восьми отчётов открывается в Excel и Google Sheets без повреждения кириллицы.
Значения в CSV совпадают с JSON-ответом с теми же параметрами.
Ни в одной выгрузке нет колонки `telegram_id`.
Выгрузка пользователем без роли возвращает 403.
Каждая выгрузка видна в журнале действий.
### AN-09. Сверка отчётов с контрольными SQL-запросами
Этап: MVP · Исполнитель: Backend + QA · Зависит от: AN-04, AN-05, AN-06, AN-07 · ТЗ: FR-A3, 13
#### Описание задачи
Набор контрольных SQL-запросов к сырым данным и автотест, который сравнивает их результаты с ответами API отчётов. Это условие приёмки всей аналитики.
#### Функциональные требования
Генератор тестовых данных создаёт детерминированный набор (seed): пользователи в разных часовых поясах, органика и рефералы, уходы и возвраты, блокировки бота, удалённые аккаунты, активность на стыке суток.
Для каждой метрики AN-04…AN-07 есть контрольный SQL-запрос к `events` и `users`, написанный независимо от кода агрегатов. Запросы лежат в репозитории `docs/analytics/reconciliation/`.
Автотест прогоняет агрегацию, вызывает отчёты и сравнивает с SQL; допустимое расхождение 0 для счётчиков и не более 0,1 п.п. для долей.
Тест запускается в CI на каждый merge request, затрагивающий модуль `analytics`.
На стейдже сверка запускается еженедельно на реальных данных и при расхождении создаёт алерт в мониторинге (INF-04).
#### Алгоритм работы
CI поднимает чистую БД и загружает seed.
Запускает `aggregate_nightly`, `churn_nightly`.
Вызывает каждый отчёт с набором периодов и гранулярностей.
Выполняет контрольные SQL и сравнивает; при расхождении выводит метрику, период, ожидаемое и фактическое значение.
#### Пример JSON
```
{
  "check": "overview.churned_users",
  "period": { "from": "2026-11-01", "to": "2026-11-30" },
  "api_value": 140,
  "sql_value": 140,
  "tolerance": 0,
  "status": "passed"
}
```
#### Критерии приемки
Для каждой метрики из AN-04…AN-07 есть контрольный SQL-запрос.
Автотест проходит на seed без расхождений и падает, если искусственно сломать перевод часового пояса в агрегатах.
Seed содержит случаи: активность в 23:59 и 00:01 по Москве, удалённый аккаунт, приостановленная ссылка, возврат после оттока.
Еженедельная сверка на стейдже настроена, алерт приходит при расхождении.
## Этап 2
Задачи этапа 2 начинаются после запуска MVP. Уровень детализации достаточен для оценки; перед взятием в работу каждая задача уточняется по данным MVP.
### S2-01. Напоминания в боте
Этап: Этап 2 · Исполнитель: Backend + Frontend · Зависит от: BOT-01, BE-05, BE-13, FE-11 · ТЗ: US-08, FR-N2, FR-N3, FR-N4
#### Описание задачи
Ежедневное напоминание в боте в выбранное пользователем время, если дневной план не выполнен или есть слова на повторение. Включает флаг `features.reminders`, скрытый в MVP (FE-11).
#### Функциональные требования
Новые поля `PATCH /me`: `reminders_enabled` (boolean, по умолчанию `false`), `reminder_time` (`HH:MM`, шаг 15 минут) в часовом поясе пользователя.
Включение напоминаний вызывает `Telegram.WebApp.requestWriteAccess`; если пользователь отказал, флаг не сохраняется.
Воркер раз в 15 минут выбирает пользователей, у которых наступило `reminder_time`, не выполнен дневной план и нет флага `bot_blocked`.
Не более одного напоминания в сутки; скорость отправки не более 25 сообщений в секунду.
Ответ Telegram 403 при отправке ставит `bot_blocked` и создаёт событие `bot_blocked`; 429 обрабатывается повтором после `retry_after`.
Сообщение содержит число слов на повторение, серию дней и кнопку «Открыть» (web_app). События `reminder_sent`, `reminder_opened` (открытие с `start_param = rem`).
#### Алгоритм работы
Пользователь включает напоминания, даёт разрешение на сообщения и выбирает время.
Воркер по расписанию находит пользователей, ставит задачи в очередь `reminders`.
Обработчик очереди перед отправкой повторно проверяет дневной план, отправляет сообщение и пишет событие.
#### Пример JSON
```
{
  "request": { "reminders_enabled": true, "reminder_time": "19:30" },
  "response": { "reminders_enabled": true, "reminder_time": "19:30", "timezone": "Asia/Yekaterinburg" }
}
```
#### Критерии приемки
Пользователь с временем 19:30 получает сообщение между 19:30 и 19:45 по своему времени.
При выполненном дневном плане сообщение не отправляется.
После блокировки бота следующая попытка даёт событие `bot_blocked`, дальше отправки не идут.
При выключенном флаге `features.reminders` настройка не видна и напоминания не уходят.
### S2-02. Достижения
Этап: Этап 2 · Исполнитель: Backend + Frontend + Дизайнер · Зависит от: BE-12, BE-14, FE-10 · ТЗ: US-10
#### Описание задачи
Набор достижений за серии, число выученных слов, пройденные разделы грамматики; показ в профиле и на экране результата урока.
#### Функциональные требования
Справочник `achievements`: `code`, `title`, `description`, `icon`, `rule` (тип и порог). Стартовый набор: серия 3/7/30/100 дней, выучено 50/250/1000 слов, раздел «Времена» и раздел «Модальные глаголы» пройдены.
Проверка правил выполняется при завершении урока (BE-12); полученные достижения возвращаются в ответе в поле `achievements_unlocked`.
Достижение выдаётся один раз; уникальный ключ (`user_id`, `achievement_code`).
`GET /api/v1/me/achievements` возвращает все достижения с признаком `unlocked_at` и прогрессом `progress`/`target`.
При запуске выполняется разовая выдача достижений за прошлые действия без анимации.
#### Алгоритм работы
При завершении урока сервер считает актуальные счётчики пользователя.
Сравнивает с правилами неполученных достижений, выдаёт новые и пишет событие `achievement_unlocked`.
Фронт показывает анимацию на экране результата для каждого нового достижения.
#### Пример JSON
```
{
  "achievements_unlocked": [
    { "code": "streak_7", "title": "Неделя без пропусков", "icon": "streak_7.svg", "unlocked_at": "2026-12-13T18:02:00Z" }
  ]
}
```
#### Критерии приемки
Седьмой день серии выдаёт `streak_7` ровно один раз.
Профиль показывает прогресс к неполученным достижениям.
Разовая выдача за прошлые действия не создаёт дубликатов при повторном запуске.
### S2-03. Админка: список и карточка пользователя
Этап: Этап 2 · Исполнитель: Backend + Frontend · Зависит от: ADM-01, ADM-02, AN-02 · ТЗ: FR-A1, AS-05, 10.3
#### Описание задачи
Список пользователей по псевдониму и внутреннему ID, карточка с прогрессом и активностью, блокировка, смена роли, сброс псевдонима. Telegram ID скрыт и раскрывается по кнопке с записью в журнал.
#### Функциональные требования
`GET /api/v1/admin/users?q=&level=&lifecycle_state=&source=&page=&page_size=`; поиск по псевдониму и внутреннему ID. Telegram ID в списке не возвращается.
`GET /api/v1/admin/users/{id}`: уровень, XP, серия, число слов по статусам, источник, даты регистрации и последней активности, состояние, записи `suspicious_activity`.
`POST /api/v1/admin/users/{id}/reveal-telegram-id` возвращает Telegram ID и пишет `telegram_id_revealed` в журнал.
`POST /api/v1/admin/users/{id}/block` и `/unblock` (причина обязательна); заблокированный получает 403 `USER_BLOCKED` на `POST /auth` и исключается из рейтингов.
`PATCH /api/v1/admin/users/{id}` с полями `role` (`user` / `admin` / `content_manager`) и `reset_nickname: true` (новый автопсевдоним). Админ не может снять роль с себя: 409 `CANNOT_DEMOTE_SELF`.
Все действия пишутся в `admin_audit_log`.
#### Алгоритм работы
Админ ищет пользователя и открывает карточку.
При необходимости нажимает «Показать Telegram ID», сервер пишет журнал и возвращает ID.
Действие блокировки отзывает активные токены пользователя и удаляет его из лидербордов.
#### Пример JSON
```
{
  "id": 10452,
  "nickname": "Сова-4821",
  "level": "A2",
  "xp_total": 12840,
  "current_streak": 9,
  "words": { "new": 40, "learning": 112, "learned": 318 },
  "acquisition_source": "referral",
  "registered_at": "2026-10-01T08:12:00Z",
  "last_active_at": "2026-12-13T07:17:40Z",
  "lifecycle_state": "active",
  "is_blocked": false,
  "suspicious_activity": []
}
```
#### Критерии приемки
Список и карточка не содержат Telegram ID до нажатия «Показать».
Каждое раскрытие Telegram ID видно в журнале с автором и временем.
Заблокированный пользователь получает 403 `USER_BLOCKED` при следующем запуске и пропадает из лидербордов.
Попытка снять роль с себя возвращает 409 `CANNOT_DEMOTE_SELF`.
### S2-04. Роль «Контент-менеджер» и редактор контента
Этап: Этап 2 · Исполнитель: Backend + Frontend · Зависит от: ADM-05, S2-03 · ТЗ: FR-C7, AS-05 (журнал), 13 (этап 2)
#### Описание задачи
Роль `content_manager` с доступом только к разделу «Контент»; редактор отдельных слов, тем и упражнений без перезагрузки файлов.
#### Функциональные требования
`content_manager` имеет доступ к `/admin/content/*`; к отчётам, ссылкам, настройкам и пользователям получает 403 `FORBIDDEN`.
CRUD: `GET/PATCH /api/v1/admin/content/words/{id}`, `GET/PATCH /api/v1/admin/content/topics/{id}`, `GET/PATCH /api/v1/admin/content/exercises/{id}`, списки с поиском и фильтром по уровню.
Валидация та же, что при импорте (`packages/content-schema`), включая атрибуцию.
Слова и упражнения не удаляются, а скрываются (`is_published = false`), чтобы не сломать прогресс FSRS.
Изменение текста слова ставит задачу `tts`; все изменения пишутся в журнал со старым и новым значением.
#### Алгоритм работы
Контент-менеджер находит слово, открывает редактор, исправляет перевод.
Сервер валидирует, сохраняет, пишет журнал, при смене текста ставит `tts`, сбрасывает кэш каталога.
#### Пример JSON
```
{
  "request": { "translation_ru": "надёжный", "is_published": true },
  "response": { "id": 2231, "text": "reliable", "pos": "adj", "translation_ru": "надёжный", "cefr": "B1", "is_published": true }
}
```
#### Критерии приемки
Контент-менеджер получает 403 на `/admin/overview`.
Скрытое слово не попадает в новые уроки и повторения, прогресс по нему сохраняется.
Правка без атрибуции примера возвращает 422 `ATTRIBUTION_MISSING`.
### S2-05. Редирект /r/{code} для подсчёта кликов
Этап: Этап 2 · Исполнитель: Backend · Зависит от: ADM-03, AN-07 · ТЗ: AS-04, 7.3
#### Описание задачи
Короткая ссылка на своём домене, которая считает клик и перенаправляет на `t.me`. Даёт первый шаг воронки «клик → открытие».
#### Функциональные требования
`GET /r/{code}` отвечает 302 на `url` ссылки; для неизвестного или архивного кода 302 на ссылку Mini App без `startapp`.
Клик сохраняется в `referral_``events (BE-02) с type = click и новым полем ua_class (mobile / desktop / bot); user_id и is_new_user пустые, так как до открытия Mini App пользователь неизвестен`. IP и полный User-Agent не хранятся (раздел 10.1).
Запросы превью-ботов (Telegram, соцсети) помечаются `ua_class = bot` и не считаются в `clicks`.
В AN-07 добавляется метрика `clicks` и шаг воронки `clicks` перед `opens`; в ADM-03 добавляется поле `short_url`.
Время ответа редиректа p95 не более 100 мс; запись клика асинхронная.
#### Алгоритм работы
Пользователь переходит по `https://<домен>/r/ed_dec12`.
Сервер находит ссылку в кэше, кладёт клик в очередь и отвечает 302.
Воркер пишет клик в `referral_``event``s`.
#### Пример JSON
```
{
  "referral_event": { "link_id": 7, "user_id": null, "type": "click", "ua_class": "mobile", "is_new_user": null, "created_at": "2026-12-13T10:00:01Z" },
  "stats_addition": { "clicks": 655, "opens": 412, "click_to_open": 0.629 }
}
```
#### Критерии приемки
Переход по `/r/{code}` открывает Mini App с нужным `start_param`.
Запрос превью-бота Telegram не увеличивает `clicks`.
В `referral_``event``s` нет IP и User-Agent.
p95 времени ответа не более 100 мс при 200 запросах в секунду.
### S2-06. «Пригласи друга»
Этап: Этап 2 · Исполнитель: Backend + Frontend · Зависит от: BE-04, FE-10 · ТЗ: 7.4, 13 (этап 2)
#### Описание задачи
Персональная ссылка-приглашение пользователя с бонусом XP обоим, когда приглашённый завершит первый урок.
#### Функциональные требования
`start_param` вида `inv_<код пользователя>`; код — случайный, не раскрывает внутренний и Telegram ID.
Атрибуция по правилу first touch: `acquisition_source = invite`, `invited_by_user_id`. Новое значение `invite` добавляется во все отчёты по источникам.
Бонус 100 XP обоим (настраивается в `xp_rules.invite_bonus`) начисляется в `xp_ledger` с `reason = invite` после первого завершённого урока приглашённого. Не более 20 бонусов на приглашающего в месяц.
В профиле: кнопка «Пригласить» (`switchInlineQuery` или копирование ссылки) и счётчик приглашённых.
#### Алгоритм работы
Пользователь делится ссылкой, друг открывает Mini App.
`POST /auth` создаёт нового пользователя с `acquisition_source = invite`.
При первом `lesson_completed` друга сервер начисляет бонус обоим и сообщает пригласившему через бота (если не `bot_blocked`).
#### Пример JSON
```
{
  "invite": { "url": "https://t.me/english_bot/app?startapp=inv_K7pQ2x", "invited_count": 3, "bonuses_this_month": 2 }
}
```
#### Критерии приемки
Приглашённый получает `acquisition_source = invite`; повторное открытие другой ссылки источник не меняет.
Бонус начисляется только после первого урока и только один раз.
21-й бонус за месяц не начисляется.
По ссылке нельзя определить Telegram ID пригласившего.
### S2-07. Поделиться результатом
Этап: Этап 2 · Исполнитель: Frontend + Backend · Зависит от: FE-08, BE-12, S2-06 · ТЗ: 7.4, 13 (этап 2)
#### Описание задачи
Кнопка «Поделиться» на экране результата урока и в профиле: картинка с серией и числом слов через `shareToStory` или сообщение с приглашением.
#### Функциональные требования
`POST /api/v1/share/card` генерирует PNG 1080×1920 (псевдоним, аватар, серия, выучено слов) и возвращает URL в CDN со сроком жизни 7 дней.
В сторис добавляется виджет-ссылка с персональным приглашением (S2-06).
Если клиент Telegram не поддерживает `shareToStory`, показывается `switchInlineQuery` с текстом и ссылкой.
Событие `result_shared` с `props.method` (`story` / `message`).
#### Алгоритм работы
Пользователь нажимает «Поделиться».
Фронт запрашивает картинку, проверяет поддержку `shareToStory` и вызывает нужный метод.
Сервер пишет событие.
#### Пример JSON
```
{
  "request": { "kind": "lesson_result", "attempt_id": 9001 },
  "response": { "image_url": "https://cdn.example.com/share/9001.png", "expires_at": "2026-12-20T18:00:00Z", "invite_url": "https://t.me/english_bot/app?startapp=inv_K7pQ2x" }
}
```
#### Критерии приемки
На iOS и Android картинка публикуется в сторис с работающей ссылкой.
В Telegram Desktop показывается вариант с сообщением.
На картинке нет данных из профиля Telegram, только псевдоним и сгенерированный аватар.
### S2-08. Добавление на домашний экран
Этап: Этап 2 · Исполнитель: Frontend · Зависит от: FE-05, FE-12 · ТЗ: 7.4, 13 (этап 2)
#### Описание задачи
Предложение добавить приложение на домашний экран через `Telegram.WebApp.addToHomeScreen` после третьего дня серии.
#### Функциональные требования
Перед показом вызывается `checkHomeScreenStatus`; баннер показывается только при статусе `missed`.
Баннер на главном экране показывается при `current_streak` ≥ 3, не чаще одного раза в 14 дней; счётчик хранится в CloudStorage (`a2hs_last_shown`).
События `screen_view` с `props.screen = a2hs_prompt` (значение добавляется в список экранов FE-12); статус добавления фиксируется серверным событием по вызову `POST /api/v1/me/home-screen` (`added` / `dismissed`).
На платформах без поддержки (Desktop, старые версии) баннер не показывается.
#### Алгоритм работы
При открытии главного экрана фронт проверяет серию, дату последнего показа и статус.
Показывает баннер; по нажатию вызывает `addToHomeScreen`, по событию `homeScreenAdded` сообщает серверу.
#### Пример JSON
```
{
  "request": { "status": "added", "platform": "android" },
  "response": { "ok": true }
}
```
#### Критерии приемки
При серии 2 дня баннер не показывается, при серии 3 показывается.
После закрытия баннер не появляется 14 дней.
Приложение, уже добавленное на экран, баннер не показывает.
### S2-09. Заморозка серии
Этап: Этап 2 · Исполнитель: Backend + Frontend · Зависит от: BE-12, FE-05 · ТЗ: FR-P4, 15.5
#### Описание задачи
«Заморозка» сохраняет серию при одном пропущенном дне. Снижает риск ухода после случайного пропуска.
#### Функциональные требования
Поле `users.streak_freezes` (0–2). Одна заморозка начисляется за каждые 7 дней серии, но не больше 2 в запасе.
Если пропущен ровно один день и есть заморозка, при следующей активности серия продолжается, заморозка списывается, пропущенный день в серию не засчитывается.
При пропуске двух дней и более серия сбрасывается, даже если есть две заморозки.
`GET /home` и `GET /me` возвращают `streak_freezes`; ответ завершения урока — флаг `streak_freeze_used`.
Событие `streak_freeze_used`.
#### Алгоритм работы
При завершении урока сервер сравнивает `last_streak_date` с сегодняшней датой в часовом поясе пользователя.
Разница 1 день: серия +1. Разница 2 дня и есть заморозка: серия +1, заморозка −1. Иначе серия = 1.
При каждом достижении серии, кратной 7, начисляется заморозка в пределах лимита.
#### Пример JSON
```
{
  "streak": { "current": 15, "best": 15, "streak_freezes": 1, "streak_freeze_used": true }
}
```
#### Критерии приемки
Серия 14, пропуск одного дня, заморозка есть: после урока серия 15, заморозок на одну меньше.
Пропуск двух дней сбрасывает серию до 1.
Запас заморозок никогда не превышает 2.
### S2-10. Метрики методики в админке
Этап: Этап 2 · Исполнитель: Backend + Frontend · Зависит от: BE-09, BE-11, AN-02, ADM-02 · ТЗ: 15.6
#### Описание задачи
Экран «Качество обучения»: фактическое удержание слов против целевого `request_retention`, сложные слова и упражнения, доля выполнения дневного плана. Нужен для настройки параметров FSRS и чистки контента.
#### Функциональные требования
`GET /api/v1/admin/learning/quality?from=&to=&level=`: `observed_retention` (доля верных ответов на повторениях в срок), `target_retention`, `daily_plan_completion_rate`, `avg_reviews_per_user_day`.
Топ-50 слов с наибольшей долей ошибок и топ-50 упражнений грамматики с наибольшей долей ошибок; в выборку попадают элементы с числом ответов не менее 30.
Распределение оценок FSRS (Again / Hard / Good / Easy) по дням.
Только агрегаты, без данных отдельных пользователей.
Из строки слова есть переход в редактор (S2-04), если задача S2-04 выполнена.
#### Алгоритм работы
Ночная задача считает агрегаты по `answers` и `review_logs` за прошедшие сутки в таблицу `learning_quality_daily` (создаётся в этой задаче).
Эндпоинт читает агрегаты за период и строит топы.
#### Пример JSON
```
{
  "period": { "from": "2026-11-14", "to": "2026-12-13" },
  "observed_retention": 0.874,
  "target_retention": 0.9,
  "daily_plan_completion_rate": 0.41,
  "avg_reviews_per_user_day": 23.5,
  "hardest_words": [ { "word_id": 412, "text": "though", "answers": 1830, "error_rate": 0.38 } ],
  "rating_distribution": [ { "date": "2026-12-12", "again": 0.11, "hard": 0.18, "good": 0.55, "easy": 0.16 } ]
}
```
#### Критерии приемки
`observed_retention` совпадает с контрольным SQL по `review_logs` за тот же период.
Слова с менее чем 30 ответами не попадают в топ.
Сумма долей оценок за день равна 1 (с точностью до 0,01).
В ответе нет идентификаторов пользователей.
## Аудит требований
Аудит проведён в два прохода: сначала ТЗ сверено с декомпозицией (полнота, противоречия внутри ТЗ), затем готовый документ проверен целиком, частью вручную, частью скриптом по выгруженному тексту. Все найденные ошибки исправлены прямо в задачах; ниже перечислено, что было не так и как исправлено.
### Автоматические проверки (после исправлений)
72 задачи; у каждой есть все пять разделов шаблона в нужном порядке.
81 пример JSON; все разбираются парсером без ошибок.
Все ссылки «Зависит от» и упоминания задач в тексте указывают на существующие задачи; циклов в графе зависимостей нет; ни одна задача не зависит от задачи более позднего этапа.
Все ссылки на пункты ТЗ (US, AS, FR, номера разделов) существуют в ТЗ.
Каждый код ошибки, встречающийся в задачах, есть в справочнике раздела «Обзор».
### Противоречия и пробелы в самом ТЗ, закрытые в декомпозиции
#
 | Что в ТЗ
 | Решение в задачах
 | 
1
 | FR-P1 не задаёт XP за грамматику
 | `grammar_correct = 10` в `settings.xp_rules` (BE-02, BE-12)
 | 
2
 | Streak считается по поясу пользователя, а уникальные в отчётах — по `user_daily_stats` (11.3) с тем же поясом: дни не совпадают с днями отчёта
 | Уникальные считаются по `user_activity_hourly` в `report_timezone` (AN-02, AN-04)
 | 
3
 | Нет формулы churn rate
 | `churned` за период / активная база на начало периода (AN-04)
 | 
4
 | AS-02 описывает rolling retention, 11.2 — классический
 | Параметр `mode`, по умолчанию `classic` (AN-06, ADM-09)
 | 
5
 | FR-A2 требует часовую группировку для всех графиков, включая отток и когорты, где она не имеет смысла
 | Час — только на экране «Активность» и для периода до 31 дня (ADM-02, AN-05, AN-06)
 | 
6
 | Фильтр уровня C1 при словаре CEFR-J A1–B2
 | В MVP уровни A1–B2
 | 
7
 | FR-A1 включает «Список пользователей», а AS-05 и раздел 13 относят его к этапу 2
 | Список и блокировка — S2-03; блокировка в MVP работает через поле `is_blocked`
 | 
8
 | Шпаргалка в ТЗ то у урока, то у раздела
 | `grammar_sections.cheatsheet_md`, `GET /grammar/cheatsheet` (BE-08)
 | 
9
 | `GET /grammar/lessons/{id}` по ТЗ отдаёт упражнения
 | Упражнения выдаются только через `POST /sessions`, чтобы не раскрывать ответы (BE-08, BE-10)
 | 
10
 | В разделе 9 не хватает методов
 | Добавлены `/onboarding/placement-test`, `/sessions/active`, `DELETE /me`, `/content/sources`, `/grammar/cheatsheet`, `/admin/auth/telegram-login`, `/admin/audit-log`, `/admin/users/sources`
 | 
11
 | Модель данных не хранит сгенерированные задания и атрибуцию примеров (16.2)
 | `attempt_items`, `word_examples` с источником и лицензией, `topics.description_ru`, поля streak и онбординга в `users` (BE-02)
 | 
12
 | «Органика с пометкой» для приостановленной ссылки не формализована
 | `acquisition_source = organic_inactive_link` (BE-04)
 | 
13
 | Слово «сессия» означает и запуск приложения, и урок
 | `app_session_id` для запуска, `attempt` для урока
 | 
14
 | Блокировка бота по ТЗ определяется при рассылке, а рассылок в MVP нет
 | `my_chat_member` в BOT-01
 | 
15
 | Экран настроек MVP показывает напоминания, хотя US-08 — этап 2
 | Флаг `features.reminders` (FE-11, S2-01)
 | 
16
 | Рейтинг по времени пользователя дал бы разные границы недели у разных людей
 | Границы рейтинга по Europe/Moscow (BE-15)
 | 
17
 | «Выученное слово» и «новые слова» на итогах урока не определены
 | 3 верных ответа в разные дни; `words_introduced` и `words_learned` (BE-09, BE-12)
 | 
18
 | В словаре событий нет удаления аккаунта и разблокировки бота
 | `account_deleted`, `bot_unblocked` (AN-01)
 | 
19
 | AS-02 «Всего пользователей» и список колонок AS-04 не были покрыты отчётами
 | `total_users` (AN-04, ADM-07); `unique_users`, `activated`, `retention_d7`, поиск и сортировка в списке ссылок (ADM-03, ADM-04); график открытий по дням (AN-07)
 | 
### Ошибки в самой декомпозиции, найденные при проверке
#
 | Ошибка
 | Исправление
 | 
1
 | В примерах ADM, AN и этапа 2 идентификаторы строковые (`u_1042`, `rl_0007`), в BE — целые
 | Все примеры приведены к целым ID; `app_session_id` — UUID
 | 
2
 | Событие открытия называлось `app_opened` в AN-01 и AN-07 и `app_open` в BE-03, BE-04 и ТЗ 11.4
 | Везде `app_open`; `referral_attributed` заменено на `referral_open` и `referral_signup` из ТЗ 7.3
 | 
3
 | AN-07 считал открытия по событиям, а BE-04 пишет их в `referral_events`
 | AN-07 считает по `referral_events (type = open)`
 | 
4
 | Время клиентского события: `occurred_at` в AN-01 против `client_ts` в FE-12; AN-01 требовал `foreground_seconds`, которого FE-12 не шлёт
 | Поле `client_ts`, пустой `props` у heartbeat, одно событие = 30 с (AN-01, AN-02)
 | 
5
 | `lifecycle_state`: в BE-02 два значения, в AN-03 четыре, переход new → active не определён
 | `active / churned / deleted`; база churn rate — `active` на начало периода
 | 
6
 | Роль `content` в BE-02 против `content_manager` в S2-03
 | `content_manager`
 | 
7
 | `expires_at` и `created_by` ссылки есть в ТЗ (раздел 8, AS-03) и используются в BE-04, но отсутствовали в API ADM-03
 | Добавлены в ADM-03 и примеры
 | 
8
 | S2-05 вводил новую таблицу `referral_clicks`, хотя `referral_events` уже имеет `type = click`
 | Клики пишутся в `referral_events` с полем `ua_class`
 | 
9
 | S2-10 опирался на `review_logs`, которой не было в схеме
 | Таблица добавлена в BE-02, запись — в BE-09, данные копятся с MVP
 | 
10
 | Флаг `features.reminders` не имел источника
 | `settings.features`, отдаётся в `GET /me` (FE-11)
 | 
11
 | ADM-08 разрешал `wau_rolling` и `mau_rolling` при любой гранулярности, AN-05 — только `day`
 | Ограничение добавлено в ADM-08
 | 
12
 | Коды 410, 413, 503 использовались, но не были перечислены в BE-01; не было кода для запроса без токена
 | Список кодов в BE-01 дополнен, добавлен `UNAUTHORIZED`, правило 400 и 422, справочник ошибок в «Обзоре»
 | 
13
 | CNT-04 (этап 0) зависел от ADM-05 (MVP)
 | CNT-04 перенесён в MVP
 | 
14
 | Роль из `ADMIN_TELEGRAM_IDS`: в ADM-01 «при старте», в BE-03 «при каждом входе»
 | Единое правило BE-03
 | 
15
 | `app_sessions` создавались и в BE-03, и в AN-02
 | BE-03 создаёт запись, AN-02 только закрывает её
 | 
16
 | Таблицы `retention_cache` и `learning_quality_daily` нигде не создавались
 | Явно указано, что они создаются в AN-06 и S2-10
 | 
17
 | Экран `a2hs_prompt` (S2-08) не входил в фиксированный список экранов FE-12
 | Добавляется в список
 | 
18
 | Ссылки на несуществующие пункты ТЗ: FR-A5, FR-A6, FR-P6, US-A1…US-A3, раздел 17
 | Заменены на реальные пункты (AS-01…AS-05, FR-C7, FR-N2…FR-N4, FR-P4, US-10, разделы 7.4, 13, 15.5)
 | 
19
 | ADM-02 не имел пресета «Сегодня» из AS-01
 | Добавлен
 | 
20
 | Псевдоним в примерах «Сова-42» не соответствовал формату «Животное-NNNN»
 | Исправлен
 | 
### Что осталось открытым
Эти вопросы не решаются аналитиком и перенесены из раздела 14 ТЗ без изменений: языки аудитории, монетизация, рейтинг по уровням, хостинг (сервер за рубежом и требования 152-ФЗ о локализации), брендинг. Допущения, принятые в задачах (порог оттока 14 дней, пояс отчётов Europe/Moscow, first touch, клики только на этапе 2), меняются настройками или отдельными задачами без переделки схемы.
