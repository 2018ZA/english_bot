#!/usr/bin/env bash
# Выкатка версии на сервере (INF-02). Запускается из каталога окружения (там .env и compose.yaml):
#   REGISTRY=ghcr.io/org/english-bot ./deploy.sh <tag> <staging|production>
# Порядок: pull → миграции → api без простоя → статика → прокси (reload) → worker, backup
# → проверка /health.
# Ошибка миграции останавливает выкатку до замены api: работающая версия продолжает работать.
# Если новая версия не прошла проверку, возвращается предыдущий тег (.deployed-tag).
set -euo pipefail

TAG="${1:?Укажите тег образа}"
ENVIRONMENT="${2:?Укажите окружение: staging или production}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-60}"
export IMAGE_TAG="$TAG" WEB_IMAGE_TAG="$TAG-$ENVIRONMENT"
PREV_TAG="$(cat .deployed-tag 2>/dev/null || true)"

compose() { docker compose -f compose.yaml "$@"; }
log() { printf '[deploy %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }
health_url() { echo "${HEALTH_URL:-https://$(grep -E '^DOMAIN=' .env | cut -d= -f2-)/api/v1/health}"; }

wait_healthy() {
  local id="$1" deadline=$((SECONDS + HEALTH_TIMEOUT)) status
  while ((SECONDS < deadline)); do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || echo missing)"
    [[ "$status" == healthy ]] && return 0
    [[ "$status" == unhealthy || "$status" == missing ]] && return 1
    sleep 2
  done
  return 1
}

rollback() {
  if [[ -n "$PREV_TAG" && "$PREV_TAG" != "$TAG" && -z "${ROLLING_BACK:-}" ]]; then
    log "откат на $PREV_TAG"
    ROLLING_BACK=1 SKIP_MIGRATIONS=1 "$0" "$PREV_TAG" "$ENVIRONMENT" || log "откат не удался"
  fi
  exit 1
}

log "версия $TAG ($ENVIRONMENT), сейчас работает ${PREV_TAG:-ничего}"
[[ -n "${SKIP_PULL:-}" ]] || compose pull --quiet migrate api worker web proxy backup
compose up -d --wait postgres redis

if [[ -z "${SKIP_MIGRATIONS:-}" ]]; then
  log "миграции"
  compose run --rm --no-deps migrate || { log "миграции не применились, выкатка остановлена"; exit 1; }
fi

# api без простоя: второй контейнер новой версии рядом со старым; Caddy ходит в оба,
# пропуская неживые (health_uri). Старый гасится после того, как новый стал healthy.
OLD_API="$(compose ps -q api || true)"
compose up -d --no-deps --no-recreate --scale api=$(( $(wc -w <<<"$OLD_API") + 1 )) api
NEW_API="$(comm -13 <(tr ' ' '\n' <<<"$OLD_API" | sort) <(compose ps -q api | sort))"
if [[ -z "$NEW_API" ]] || ! wait_healthy "$NEW_API"; then
  log "новый api не стал healthy за ${HEALTH_TIMEOUT} с"
  [[ -n "$NEW_API" ]] && docker rm -f "$NEW_API" >/dev/null
  exit 1
fi
if [[ -n "$OLD_API" ]]; then
  log "останавливаю старый api"
  # shellcheck disable=SC2086
  docker stop --time 30 $OLD_API >/dev/null && docker rm $OLD_API >/dev/null
fi
compose up -d --no-deps --no-recreate --scale api=1 api

# Статика: новая версия публикуется в том, Caddy начинает отдавать её со следующего запроса.
log "статика"
compose run --rm --no-deps web
# Прокси не перезапускается: новая конфигурация применяется через reload без разрыва соединений.
if [[ -n "$(compose ps -q proxy)" ]]; then
  compose exec -T proxy caddy reload --config /etc/caddy/Caddyfile
fi
compose up -d --no-deps proxy

# worker завершает текущие задачи по SIGTERM (graceful shutdown BullMQ).
compose up -d --no-deps worker backup

log "проверка $(health_url)"
deadline=$((SECONDS + HEALTH_TIMEOUT))
until curl -fsS --max-time 5 "$(health_url)" >/dev/null; do
  if ((SECONDS >= deadline)); then
    log "/health не ответил 200 за ${HEALTH_TIMEOUT} с"
    rollback
  fi
  sleep 3
done

echo "$TAG" > .deployed-tag
docker image prune -f --filter "until=168h" >/dev/null || true
log "готово: $TAG"
