## 1. Репозиторий

- [ ] 1.1 Защита `main` на GitHub: PR, 1 одобрение, обязательный статус `ci/local`, запрет прямой записи для всех (выполняет администратор репозитория)
- [x] 1.2 `.github/pull_request_template.md`: карточка Linear, задачи tasks.md, «сценарий → ок», итог `pnpm ci:local`
- [x] 1.3 `.dockerignore` в корне: `node_modules`, `dist`, `.next`, `.turbo`, `.env*`; `engines` с версией Node в `package.json`

## 2. Локальная проверка

- [x] 2.1 `scripts/ci-local.mjs` и `pnpm ci:local`: проверка чистой рабочей копии и отправленного `HEAD`, тайм-аут 15 минут
- [x] 2.2 Шаги: `pnpm i --frozen-lockfile`, `pnpm build`, `gitleaks git` по коммитам ветки, `pnpm check`
- [x] 2.3 `infra/ci/compose.yml` (Postgres 16, Redis 7, свои порты, без томов), миграции на пустую базу, e2e-тесты API, удаление контейнеров
- [x] 2.4 Статус коммита `ci/local` через `gh api` (pending → success/failure с названием упавшего шага)
- [x] 2.5 README: подготовка Windows (Docker Desktop, gitleaks, `gh auth login`, `%USERPROFILE%\.ayon\staging.json`)

## 3. Образы и здоровье

- [x] 3.1 `infra/docker/node-app.Dockerfile` для `api`, `provisioning-dispatcher`, `notification-dispatcher`, `migrator` (`pnpm deploy --prod`)
- [x] 3.2 `infra/docker/next-app.Dockerfile` для `web` и `admin` (Next standalone)
- [x] 3.3 Проверка версии схемы при старте: `core/db/src/schema-version.ts`
- [x] 3.4 `GET /healthz`: `app/api/src/modules/health/health.controller.ts`, то же в диспетчерах, `app/healthz/route.ts` в `web` и `admin`

## 4. Staging

- [ ] 4.1 Сервер Ubuntu: Docker, пользователь `deploy`, SSH-ключи разработчиков, клон репозитория в `/srv/ayon/repo`, `/etc/ayon/staging.env`, Caddy (выполняет владелец сервера)
- [x] 4.2 `infra/staging/compose.yml`: приложения с `TAG`, Postgres 16, Redis 7 с паролем без внешнего порта, Caddy
- [x] 4.3 `infra/staging/deploy.sh <sha>`: `flock`, сборка → миграции → перезапуск → `/healthz` до 2 минут → откат по `current`, очистка старых образов
- [x] 4.4 `scripts/deploy-staging.mjs` и `pnpm deploy:staging`: `sha` из `origin/main`, проверка статуса `ci/local`, запуск `deploy.sh` по SSH с выводом в терминал, сообщение в Telegram (если настроен)

## 5. Резервные копии

- [x] 5.1 `infra/staging/backup.sh`: `pg_dump -Fc`, `age`, хранение 14 дней; cron ежедневно
- [x] 5.2 `backup.sh --verify`: восстановление во временную базу, миграции, тестовый запрос, сообщение; cron первого числа

## 6. Проверка

- [x] 6.1 `pnpm check`
- [ ] 6.2 Сценарии из `specs/delivery`: падающий PR, PR без проверки, прямая запись, секрет в PR, успешная выкладка, выкладка непроверенного коммита, неудачная миграция, параллельная выкладка, откат, восстановление копии
