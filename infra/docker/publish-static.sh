#!/bin/sh
# Публикация статики Mini App и админки в общий том (/static), который раздаёт Caddy.
#   /static/releases/<RELEASE>/{miniapp,admin}  — HTML и прочие файлы версии
#   /static/current -> releases/<RELEASE>        — атомарная замена симлинка, без простоя
#   /static/assets/{miniapp,admin}/assets/*      — общий пул ассетов с хешем в имени:
#       ассеты прошлых версий доступны ASSETS_KEEP_DAYS дней, чтобы открытые клиенты
#       могли догрузить ленивые чанки после выкатки.
set -eu

RELEASE="${RELEASE:?Не задан RELEASE}"
ROOT=/static
KEEP_RELEASES="${KEEP_RELEASES:-3}"
ASSETS_KEEP_DAYS="${ASSETS_KEEP_DAYS:-14}"

mkdir -p "$ROOT/releases"
for app in miniapp admin; do
  mkdir -p "$ROOT/assets/$app/assets"
  # Без -p: у ассетов текущей версии mtime = сейчас, срок хранения отсчитывается от выкатки.
  cp -R "/srv/$app/assets/." "$ROOT/assets/$app/assets/"
done

rm -rf "$ROOT/releases/$RELEASE.tmp"
cp -a /srv "$ROOT/releases/$RELEASE.tmp"
rm -rf "$ROOT/releases/$RELEASE"
mv "$ROOT/releases/$RELEASE.tmp" "$ROOT/releases/$RELEASE"
ln -sfn "releases/$RELEASE" "$ROOT/current.tmp"
mv -T "$ROOT/current.tmp" "$ROOT/current"

# Старые версии: оставляем KEEP_RELEASES последних (для отката), текущую не трогаем никогда.
ls -1t "$ROOT/releases" | grep -vx "$RELEASE" | tail -n +"$KEEP_RELEASES" | while read -r old; do
  rm -rf "${ROOT:?}/releases/$old"
done
find "$ROOT/assets" -type f -mtime +"$ASSETS_KEEP_DAYS" -delete

echo "static: опубликована версия $RELEASE"
