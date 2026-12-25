# Staging на Ubuntu — подготовка сервера

Один раз, выполняет владелец сервера (задача 4.1 в `openspec/changes/add-ci-deploy/tasks.md`).

```bash
# Docker с плагином compose, git, age (шифрование копий), curl
sudo apt-get update && sudo apt-get install -y git age curl
curl -fsSL https://get.docker.com | sudo sh

# Пользователь выкладки
sudo useradd -m -s /bin/bash deploy && sudo usermod -aG docker deploy
sudo mkdir -p /srv/ayon/src /srv/ayon/backups /etc/ayon && sudo chown -R deploy:deploy /srv/ayon

# Доступ сервера к GitHub: ключ deploy → GitHub → Settings → Deploy keys (без права записи)
sudo -u deploy ssh-keygen -t ed25519 -f /home/deploy/.ssh/github_ayon -N "" -C "ayon-staging"
sudo -u deploy cat /home/deploy/.ssh/github_ayon.pub
printf 'Host github.com\n  IdentityFile /home/deploy/.ssh/github_ayon\n  IdentitiesOnly yes\n' | sudo -u deploy tee /home/deploy/.ssh/config >/dev/null
sudo chmod 600 /home/deploy/.ssh/config
sudo -u deploy ssh -o StrictHostKeyChecking=accept-new -T git@github.com   # «successfully authenticated»

# Клон репозитория
sudo -u deploy git clone git@github.com:farrfoor98-spec/platform.ayoncloud.git /srv/ayon/repo

# Секреты: по образцу infra/staging/staging.env.example
sudo install -o deploy -g deploy -m 600 /dev/null /etc/ayon/staging.env
sudo -u deploy nano /etc/ayon/staging.env

# Ключ для копий: публичный — в BACKUP_AGE_RECIPIENT, закрытый остаётся в файле
# (/etc/ayon принадлежит root — создаём через sudo и отдаём deploy)
sudo age-keygen -o /etc/ayon/backup-age.key
sudo chown deploy:deploy /etc/ayon/backup-age.key && sudo chmod 600 /etc/ayon/backup-age.key
sudo age-keygen -y /etc/ayon/backup-age.key   # → BACKUP_AGE_RECIPIENT в staging.env
```

## SSH-ключи разработчиков

Каждый разработчик создаёт ключ на Windows (`ssh-keygen -t ed25519 -f $HOME\.ssh\ayon_deploy`) и присылает `.pub`.
В `~deploy/.ssh/authorized_keys` ключ добавляется с ограничением — по нему выполняется только выкладка:

```
command="/srv/ayon/repo/infra/staging/deploy.sh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA... имя
```

Для обычного входа на сервер — отдельный ключ без `command=`.

## Резервные копии (cron пользователя deploy)

```
30 3 * * *  /srv/ayon/repo/infra/staging/backup.sh
0  5 1 * *  /srv/ayon/repo/infra/staging/backup.sh --verify
```

## Первая выкладка

С Windows: `pnpm deploy:staging` (коммит `main` с зелёным `ci/local`). Или на сервере:
`/srv/ayon/repo/infra/staging/deploy.sh <полный sha>`.

После первой выкладки — начальные данные и первый администратор (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` из staging.env;
при первом входе он меняет пароль и подключает аутентификатор). Повторный запуск безопасен:

```bash
sudo -u deploy /srv/ayon/repo/infra/staging/seed.sh
```

Текущая версия — `/srv/ayon/current`; рабочие копии последних 5 версий — `/srv/ayon/src/<sha>`.

## Проверка сценариев на staging

После подготовки сервера — [RUNBOOK.md](RUNBOOK.md): настройка бота, почты и webhook, маршруты проверки и полный список сценариев спек (ITFORCE-477).
