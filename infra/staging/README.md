# Staging на Ubuntu — подготовка сервера

Один раз, выполняет владелец сервера (задача 4.1 в `openspec/changes/add-ci-deploy/tasks.md`).

```bash
# Docker с плагином compose, git, age (шифрование копий), curl
sudo apt-get update && sudo apt-get install -y git age curl
curl -fsSL https://get.docker.com | sudo sh

# Пользователь выкладки
sudo useradd -m -s /bin/bash deploy && sudo usermod -aG docker deploy
sudo mkdir -p /srv/ayon/src /srv/ayon/backups /etc/ayon && sudo chown -R deploy:deploy /srv/ayon

# Клон репозитория (доступ на чтение: deploy key в GitHub → Settings → Deploy keys)
sudo -u deploy git clone git@github.com:farrfoor98-spec/platform.ayoncloud.git /srv/ayon/repo

# Секреты: по образцу infra/staging/staging.env.example
sudo install -o deploy -g deploy -m 600 /dev/null /etc/ayon/staging.env
sudo -u deploy nano /etc/ayon/staging.env

# Ключ для копий: публичный — в BACKUP_AGE_RECIPIENT, закрытый остаётся в файле
sudo -u deploy age-keygen -o /etc/ayon/backup-age.key && sudo chmod 600 /etc/ayon/backup-age.key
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

Текущая версия — `/srv/ayon/current`; рабочие копии последних 5 версий — `/srv/ayon/src/<sha>`.
