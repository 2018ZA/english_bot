#!/bin/sh
# Ежедневный бэкап (INF-05): pg_dump -Fc → проверка оглавления → выгрузка в бакет с SSE.
# Рядом с дампом — backup-YYYY-MM-DD.json с числом строк контрольных таблиц для проверки
# восстановления. Локальные копии старше BACKUP_KEEP_DAYS удаляются; в бакете хранение
# ограничивает правило жизненного цикла (README, «Бэкапы»).
set -eu
JOB=backup
. /usr/local/bin/lib.sh

DAY="$(date +%Y-%m-%d)"
NAME="backup-${DAY}.dump"
FILE="$BACKUP_DIR/$NAME"
META="$BACKUP_DIR/backup-${DAY}.json"

fail() {
  rm -f "$FILE.partial"
  log error "$1"
  set_metrics backup_last_run_success <<M
# HELP backup_last_run_success 1 — последний запуск бэкапа успешен.
# TYPE backup_last_run_success gauge
backup_last_run_success 0
M
  exit 1
}

# Число строк до дампа: для контроля при восстановлении (допуск — строки, добавленные за время дампа).
COUNTS="$(row_counts "$PGDATABASE")" || fail "контрольный запрос не выполнен"
pg_dump -Fc --no-owner --file "$FILE.partial" || fail "pg_dump завершился с ошибкой"
pg_restore --list "$FILE.partial" > /dev/null || fail "дамп не читается pg_restore"
mv "$FILE.partial" "$FILE"
SIZE="$(wc -c < "$FILE" | tr -d ' ')"
printf '{"backup_file":"%s","size_bytes":%s,"row_counts":%s,"created_at":"%s"}\n' \
  "$NAME" "$SIZE" "$COUNTS" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$META"

if remote_enabled; then
  rclone copyto "$FILE" "$(remote_path "$NAME")" || fail "выгрузка дампа в бакет не удалась"
  rclone copyto "$META" "$(remote_path "backup-${DAY}.json")" || fail "выгрузка метаданных не удалась"
fi

find "$BACKUP_DIR" -type f \( -name 'backup-*.dump' -o -name 'backup-*.json' \) \
  -mtime +"$((KEEP_DAYS - 1))" ! -name "$NAME" ! -name "backup-${DAY}.json" -delete

set_metrics backup_last <<M
# HELP backup_last_success_timestamp Время последнего успешного бэкапа БД (unix).
# TYPE backup_last_success_timestamp gauge
backup_last_success_timestamp $(date +%s)
# HELP backup_last_size_bytes Размер последнего дампа.
# TYPE backup_last_size_bytes gauge
backup_last_size_bytes $SIZE
# HELP backup_last_run_success 1 — последний запуск бэкапа успешен.
# TYPE backup_last_run_success gauge
backup_last_run_success 1
M
log info "$NAME: $SIZE байт, строки $COUNTS$(remote_enabled && echo ', выгружен в бакет' || true)"
