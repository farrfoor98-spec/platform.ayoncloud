#!/usr/bin/env bash
# Выкладка staging (spec delivery «Staging deploy», «Health check and rollback»).
# Запускается по SSH из pnpm deploy:staging: в authorized_keys пользователя deploy —
#   command="/srv/ayon/repo/infra/staging/deploy.sh" ...   (SSH-команда: "deploy <sha>")
# Вручную на сервере: /srv/ayon/repo/infra/staging/deploy.sh <sha>
set -euo pipefail

# Из SSH приходит "deploy <sha>"; другие команды по этому ключу не выполняются.
if [ $# -eq 0 ] && [ -n "${SSH_ORIGINAL_COMMAND:-}" ]; then
  read -r verb SHA _ <<<"$SSH_ORIGINAL_COMMAND"
  [ "$verb" = deploy ] || { echo "Разрешена только команда: deploy <sha>"; exit 2; }
else
  SHA=${1:-}
fi
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "Нужен полный sha коммита (40 символов)"; exit 2; }

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
source "$HERE/lib.sh"
REPO=$AYON_ROOT/repo
SRC=$AYON_ROOT/src/$SHA
SHORT=${SHA:0:7}

# Внешняя часть: блокировка и рабочая копия коммита, затем — deploy.sh из этого коммита.
if [ "${AYON_DEPLOY_INNER:-}" != 1 ]; then
  exec 9>"$AYON_ROOT/deploy.lock"
  flock -n 9 || { echo "Выкладка уже идёт — попробуйте позже"; exit 75; }
  git -C "$REPO" fetch --quiet origin
  git -C "$REPO" cat-file -e "${SHA}^{commit}" 2>/dev/null || { echo "Коммит $SHORT не найден в origin"; exit 2; }
  [ -d "$SRC" ] || git -C "$REPO" worktree add --quiet --detach "$SRC" "$SHA"
  AYON_DEPLOY_INNER=1 exec bash "$SRC/infra/staging/deploy.sh" "$SHA" # блокировка (fd 9) остаётся у процесса
fi

APPS=(api provisioning-dispatcher notification-dispatcher web admin caddy)
compose_for() { TAG=$1 docker compose -p ayon-staging --env-file "$STAGING_ENV" -f "$AYON_ROOT/src/$1/infra/staging/compose.yml" "${@:2}"; }
PREV=$(cat "$AYON_ROOT/current" 2>/dev/null || true)
started=$(date +%s)

echo "▶ Сборка образов $SHORT"
if ! compose_for "$SHA" --profile tools build; then
  notify "staging: сборка не прошла, $SHORT не выкачен"
  exit 1
fi

echo "▶ Миграции"
compose_for "$SHA" up -d --wait postgres redis
if ! out=$(compose_for "$SHA" --profile tools run --rm migrator 2>&1); then
  echo "$out"
  notify "staging: миграция не прошла, $SHORT не выкачен
$(echo "$out" | tail -n 5)"
  exit 1
fi

echo "▶ Перезапуск приложений и ожидание /healthz (до 2 минут)"
if ! compose_for "$SHA" up -d --no-build --wait --wait-timeout 120 "${APPS[@]}"; then
  compose_for "$SHA" ps
  if [ -n "$PREV" ] && [ "$PREV" != "$SHA" ]; then
    compose_for "$PREV" up -d --no-build --wait --wait-timeout 120 "${APPS[@]}" || true
    notify "staging: $SHORT не поднялся, возврат на ${PREV:0:7}"
  else
    notify "staging: $SHORT не поднялся, прошлой версии нет"
  fi
  exit 1
fi

echo "$SHA" >"$AYON_ROOT/current"
notify "staging: выкачен $SHORT ($(( $(date +%s) - started )) с)"

# Храним 5 последних версий: рабочие копии и образы остальных удаляем.
KEEP=5
mapfile -t old < <(ls -1t "$AYON_ROOT/src" | tail -n +$((KEEP + 1)))
for s in "${old[@]}"; do
  [ "$s" = "$SHA" ] || [ "$s" = "$PREV" ] && continue
  git -C "$REPO" worktree remove --force "$AYON_ROOT/src/$s" || true
  docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E "^ayon-[a-z-]+:$s$" | xargs -r docker image rm >/dev/null || true
done
git -C "$REPO" worktree prune
