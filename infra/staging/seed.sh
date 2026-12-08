#!/usr/bin/env bash
# Начальные данные staging: регионы, скидки за срок и первый администратор из SEED_ADMIN_* в staging.env.
# Повторный запуск безопасен. Запускать после успешной выкладки:
#   sudo -u deploy /srv/ayon/repo/infra/staging/seed.sh
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
source "$HERE/lib.sh"
SHA=$(cat "$AYON_ROOT/current" 2>/dev/null) || { echo "Нет $AYON_ROOT/current — сначала выкладка (deploy.sh)"; exit 1; }
TAG=$SHA docker compose -p ayon-staging --env-file "$STAGING_ENV" -f "$AYON_ROOT/src/$SHA/infra/staging/compose.yml" \
  --profile tools run --rm seed
