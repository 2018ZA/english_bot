# Резервное копирование PostgreSQL (INF-05): busybox crond, pg_dump той же мажорной версии,
# что и БД, и rclone (статический бинарник) для выгрузки в S3-совместимый бакет.
ARG RCLONE_IMAGE=rclone/rclone:1.71
FROM ${RCLONE_IMAGE} AS rclone

FROM postgres:16-alpine
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
COPY lib.sh backup.sh restore-check.sh entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/*.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
