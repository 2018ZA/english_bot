# syntax=docker/dockerfile:1.7
# Образ backend: один образ для api, worker и одноразовых задач (migrate, import-content).
# Сборка из корня репозитория: docker build -f infra/docker/api.Dockerfile .

ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo

FROM base AS build
# Сначала только манифесты: слой с зависимостями кешируется, пока не меняется lockfile.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --offline --filter "@english-bot/api..."
RUN pnpm --filter "@english-bot/api..." build
# Продакшен-зависимости api и собранные workspace-пакеты в один каталог.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @english-bot/api deploy --prod --legacy /out

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
# Раскладка повторяет репозиторий: import-content находит ../../../../content без параметров.
WORKDIR /srv/apps/api
COPY --from=build --chown=node:node /out ./
COPY --chown=node:node content /srv/content
# Контрольные SQL сверки аналитики (AN-09) для задачи analytics_reconcile.
COPY --chown=node:node docs/analytics/reconciliation /srv/docs/analytics/reconciliation
USER node
EXPOSE 3000 9100
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/v1/health" >/dev/null || exit 1
CMD ["node", "dist/main.js"]
