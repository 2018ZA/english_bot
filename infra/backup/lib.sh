#!/bin/sh
# Общие функции бэкапа. Подключается через `. lib.sh`.
#
# Бакет задаётся переменными BACKUP_S3_* (отдельный бакет, не тот, где медиа). rclone
# настраивается через окружение, без файла конфигурации. Без BACKUP_S3_BUCKET дампы
# хранятся только локально в /backups (режим для dev и для первого запуска).

BACKUP_DIR=/backups/daily
REPORT_DIR=/backups/reports
METRICS=/backups/metrics/backup.prom
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
# Таблицы для контрольного запроса при проверке восстановления.
CHECK_TABLES="users xp_ledger"

export RCLONE_CONFIG_REMOTE_TYPE=s3
export RCLONE_CONFIG_REMOTE_PROVIDER="${BACKUP_S3_PROVIDER:-Other}"
export RCLONE_CONFIG_REMOTE_ENDPOINT="${BACKUP_S3_ENDPOINT:-}"
export RCLONE_CONFIG_REMOTE_REGION="${BACKUP_S3_REGION:-auto}"
export RCLONE_CONFIG_REMOTE_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY_ID:-}"
export RCLONE_CONFIG_REMOTE_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_ACCESS_KEY:-}"
# Шифрование на стороне сервера (SSE-S3). Пусто — если провайдер шифрует сам.
export RCLONE_CONFIG_REMOTE_SERVER_SIDE_ENCRYPTION="${BACKUP_S3_SSE-AES256}"
export RCLONE_CONFIG_REMOTE_NO_CHECK_BUCKET=true

mkdir -p "$BACKUP_DIR" "$REPORT_DIR" "$(dirname "$METRICS")"

log() {
  msg="$(printf '%s' "$2" | sed 's/\\/\\\\/g; s/"/\\"/g')"
  printf '{"level":"%s","time":"%s","job":"%s","msg":"%s"}\n' \
    "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${JOB:-backup}" "$msg"
}

remote_enabled() { [ -n "${BACKUP_S3_BUCKET:-}" ]; }
remote_path() { echo "remote:${BACKUP_S3_BUCKET}/$1"; }

# JSON-объект с числом строк контрольных таблиц: {"users":1,"xp_ledger":2}
row_counts() {
  db="$1"
  out=""
  for t in $CHECK_TABLES; do
    n="$(psql -d "$db" -Atc "SELECT count(*) FROM $t")" || return 1
    out="${out:+$out,}\"$t\":$n"
  done
  echo "{$out}"
}

# Заменяет в textfile метрики с префиксом $1 на строки из stdin (атомарно).
set_metrics() {
  prefix="$1"
  tmp="$METRICS.$$"
  if [ -f "$METRICS" ]; then grep -v "^\(# [A-Z]* \)\?$prefix" "$METRICS" > "$tmp" || true; else : > "$tmp"; fi
  cat >> "$tmp"
  mv "$tmp" "$METRICS"
}
