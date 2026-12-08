#!/usr/bin/env bash
# Резервные копии Postgres staging (spec delivery «Database backups»). Redis не копируется — в нём только кэш.
# cron пользователя deploy:
#   30 3 * * *  /srv/ayon/repo/infra/staging/backup.sh            # ежедневно, хранение 14 дней
#   0  5 1 * *  /srv/ayon/repo/infra/staging/backup.sh --verify   # первого числа — проверка восстановления
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
source "$HERE/lib.sh"
DIR=$AYON_ROOT/backups
mkdir -p "$DIR"

PG=$(docker ps -q -f label=com.docker.compose.project=ayon-staging -f label=com.docker.compose.service=postgres)
[ -n "$PG" ] || { notify "копия: Postgres staging не запущен"; exit 1; }

if [ "${1:-}" != --verify ]; then
  recipient=$(env_value BACKUP_AGE_RECIPIENT)
  [ -n "$recipient" ] || { notify "копия: не задан BACKUP_AGE_RECIPIENT"; exit 1; }
  file="$DIR/ayon-$(date +%F).dump.age"
  docker exec "$PG" pg_dump -U ayon -Fc ayon | age -r "$recipient" >"$file.tmp"
  mv "$file.tmp" "$file"
  find "$DIR" -name 'ayon-*.dump.age' -mtime +13 -delete
  echo "копия: $file"
  exit 0
fi

# Проверка: последняя копия → временная база → миграции текущей версии → тестовый запрос.
latest=$(ls -1t "$DIR"/ayon-*.dump.age 2>/dev/null | head -n1 || true)
[ -n "$latest" ] || { notify "копия: файлов нет в $DIR"; exit 1; }
day=$(basename "$latest" .dump.age); day=${day#ayon-}
identity=$(env_value BACKUP_AGE_IDENTITY)
current=$(cat "$AYON_ROOT/current")
password=$(env_value POSTGRES_PASSWORD)
check_db=ayon_restore_check
network=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}' "$PG")

fail() { docker exec "$PG" dropdb -U ayon --if-exists "$check_db" || true; notify "копия от $day: $1"; exit 1; }

docker exec "$PG" dropdb -U ayon --if-exists "$check_db"
docker exec "$PG" createdb -U ayon "$check_db"
age -d -i "${identity:-/etc/ayon/backup-age.key}" "$latest" | docker exec -i "$PG" pg_restore -U ayon -d "$check_db" --no-owner \
  || fail "не восстановилась"
docker run --rm --network "$network" -e "DATABASE_URL=postgres://ayon:${password}@postgres:5432/${check_db}" \
  "ayon-migrator:$current" node packages/task/migrator/dist/index.js >/dev/null 2>&1 \
  || fail "восстановлена, миграции не прошли"
n=$(docker exec "$PG" psql -U ayon -d "$check_db" -tAc 'SELECT count(*) FROM drizzle.__drizzle_migrations') \
  || fail "восстановлена, тестовый запрос не прошёл"
docker exec "$PG" dropdb -U ayon "$check_db"
notify "копия от $day: восстановлена, миграции ок ($n миграций)"
