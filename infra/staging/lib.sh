# shellcheck shell=bash
# Общее для deploy.sh и backup.sh. Подключается через source.
AYON_ROOT=${AYON_ROOT:-/srv/ayon}
STAGING_ENV=${STAGING_ENV:-/etc/ayon/staging.env}
export STAGING_ENV

# Значение переменной из staging.env без source: в секретах бывают символы, которые ломают оболочку.
env_value() { sed -n "s/^$1=//p" "$STAGING_ENV" | tail -n1; }

# Сообщение в терминал и, если настроен бот, в Telegram-канал команды.
notify() {
  echo "$1"
  local token chat
  token=$(env_value TELEGRAM_BOT_TOKEN)
  chat=$(env_value TELEGRAM_DEPLOY_CHAT_ID)
  if [ -n "$token" ] && [ -n "$chat" ]; then
    curl -fsS -m 10 "https://api.telegram.org/bot${token}/sendMessage" \
      --data-urlencode "chat_id=${chat}" --data-urlencode "text=$1" >/dev/null || echo "(Telegram недоступен)"
  fi
}
