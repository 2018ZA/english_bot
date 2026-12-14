# syntax=docker/dockerfile:1.7
# Статика Mini App и админки. Образ не раздаёт файлы сам: одноразовый контейнер публикует
# версию в общий том, а Caddy (сервис proxy) раздаёт её — выкатка без перезапуска прокси.
# Сборка из корня репозитория: docker build -f infra/docker/web.Dockerfile .

ARG NODE_IMAGE=node:22-alpine
ARG RUNTIME_IMAGE=busybox:1.37

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --offline \
      --filter "@english-bot/miniapp..." --filter "@english-bot/admin..."
# VITE_* подставляются при сборке: это публичные значения, не секреты.
ARG VITE_BOT_USERNAME=english_bot
ARG VITE_SENTRY_DSN=
ARG VITE_APP_VERSION=dev
ENV VITE_BOT_USERNAME=$VITE_BOT_USERNAME VITE_SENTRY_DSN=$VITE_SENTRY_DSN \
    VITE_APP_VERSION=$VITE_APP_VERSION
RUN pnpm --filter "@english-bot/miniapp..." --filter "@english-bot/admin..." build
# Карты исходников (sourcemap: 'hidden') нужны Sentry, но не публикуются.
RUN find apps/miniapp/dist apps/admin/dist -name '*.map' -delete

FROM ${RUNTIME_IMAGE}
COPY --from=build /repo/apps/miniapp/dist /srv/miniapp
COPY --from=build /repo/apps/admin/dist /srv/admin
COPY --chmod=755 infra/docker/publish-static.sh /usr/local/bin/publish-static
CMD ["publish-static"]
