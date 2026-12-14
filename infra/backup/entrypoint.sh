#!/bin/sh
# Расписание в часовом поясе контейнера (TZ=Europe/Moscow):
#   03:00 ежедневно — дамп; 04:30 первого числа — проверка восстановления последнего дампа.
set -eu
mkdir -p /backups/daily /backups/reports /backups/metrics
# crond запускает задачи с пустым окружением: сохраняем переменные контейнера в файл,
# доступный только root, и подключаем его в каждой задаче.
(umask 077 && export -p > /etc/backup.env)
cat > /etc/crontabs/root <<'CRON'
0 3 * * * . /etc/backup.env && /usr/local/bin/backup.sh >> /proc/1/fd/1 2>&1
30 4 1 * * . /etc/backup.env && /usr/local/bin/restore-check.sh >> /proc/1/fd/1 2>&1
CRON
echo "backup: расписание установлено, TZ=${TZ:-UTC}"
exec crond -f -l 8
