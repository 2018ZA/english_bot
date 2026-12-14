#!/bin/sh
# Проверка восстановления (INF-05), 1-го числа месяца: последний дамп (из бакета, иначе
# локальный) разворачивается во временную БД, число строк users и xp_ledger сравнивается
# с записанным при бэкапе, временная БД удаляется. Отчёт — /backups/reports/*.json.
set -eu
JOB=restore-check
. /usr/local/bin/lib.sh

CHECK_DB="restore_check_$(date +%Y%m%d%H%M%S)"
WORK="$(mktemp -d)"
cleanup() {
  dropdb --if-exists "$CHECK_DB" > /dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

finish() {
  ok="$1"; file="$2"; restored_counts="$3"; expected="$4"; started="$5"
  duration=$(( $(date +%s) - started ))
  report="$REPORT_DIR/restore-check-$(date +%Y-%m-%d).json"
  printf '{"backup_file":"%s","restored":%s,"duration_s":%s,"row_counts":%s,"expected_row_counts":%s,"checked_at":"%s"}\n' \
    "$file" "$ok" "$duration" "${restored_counts:-null}" "${expected:-null}" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$report"
  set_metrics backup_restore_check <<M
# HELP backup_restore_check_success 1 — последняя проверка восстановления прошла.
# TYPE backup_restore_check_success gauge
backup_restore_check_success $([ "$ok" = true ] && echo 1 || echo 0)
# HELP backup_restore_check_timestamp Время последней проверки восстановления (unix).
# TYPE backup_restore_check_timestamp gauge
backup_restore_check_timestamp $(date +%s)
M
  cat "$report"
  [ "$ok" = true ]
}

STARTED="$(date +%s)"
if remote_enabled; then
  NAME="$(rclone lsf --include 'backup-*.dump' "$(remote_path '')" | sort | tail -n 1)"
  [ -n "$NAME" ] || { log error "в бакете нет дампов"; finish false "" "" "" "$STARTED"; exit 1; }
  rclone copyto "$(remote_path "$NAME")" "$WORK/$NAME"
  rclone copyto "$(remote_path "${NAME%.dump}.json")" "$WORK/${NAME%.dump}.json" || true
  DIR="$WORK"
else
  NAME="$(ls -1 "$BACKUP_DIR" 2>/dev/null | grep '^backup-.*\.dump$' | sort | tail -n 1 || true)"
  [ -n "$NAME" ] || { log error "нет локальных дампов"; finish false "" "" "" "$STARTED"; exit 1; }
  DIR="$BACKUP_DIR"
fi

EXPECTED=""
if [ -f "$DIR/${NAME%.dump}.json" ]; then
  EXPECTED="$(sed -n 's/.*"row_counts":\({[^}]*}\).*/\1/p' "$DIR/${NAME%.dump}.json")"
fi

if ! createdb "$CHECK_DB" || ! pg_restore --no-owner --exit-on-error -d "$CHECK_DB" "$DIR/$NAME"; then
  log error "pg_restore $NAME не удался"
  finish false "$NAME" "" "$EXPECTED" "$STARTED"
  exit 1
fi
RESTORED="$(row_counts "$CHECK_DB")"

# Восстановленных строк не меньше, чем было до начала дампа (дамп — более поздний снимок).
OK=true
for t in $CHECK_TABLES; do
  got="$(echo "$RESTORED" | sed -n "s/.*\"$t\":\([0-9]*\).*/\1/p")"
  want="$(echo "$EXPECTED" | sed -n "s/.*\"$t\":\([0-9]*\).*/\1/p")"
  if [ -n "$want" ] && [ "${got:-0}" -lt "$want" ]; then
    log error "$t: восстановлено $got строк, при бэкапе было $want"
    OK=false
  fi
done
finish "$OK" "$NAME" "$RESTORED" "$EXPECTED" "$STARTED"
