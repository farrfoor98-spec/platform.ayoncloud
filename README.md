# AYON cloud — клиентская платформа

Кабинет для заказа серверов и доменов `.tj`, оплаты и выдачи доступов.
Этап 1 — оплату и выдачу подтверждают люди; этап 2 — то же автоматически. Код этапа 1 при этом не переписывается.

- Архитектура и слои: [ARCHITECTURE.md](ARCHITECTURE.md)
- Как работать (людям и ИИ-агентам): [AGENTS.md](AGENTS.md)
- Спецификации и изменения: [openspec/](openspec/) — текущее изменение `add-phase1-order-flow`

## Быстрый старт

```bash
pnpm i
cp .env.example .env     # FIELD_ENCRYPTION_KEY и FIELD_INDEX_KEY: openssl rand -base64 32
pnpm docker              # PostgreSQL + Redis
pnpm build
pnpm db:migrate && pnpm db:seed
pnpm check               # границы слоёв, пути, типы, OpenSpec
```

### Переменные входа

| Переменная | Что это |
|---|---|
| `AUTH_OTP_KEY` | ключ HMAC для SMS-кодов, `openssl rand -base64 32` |
| `SMS_PROVIDER` | SMS-шлюз; `dev` пишет код в лог диспетчера уведомлений и не запускается в production |
| `AUTH_DEV_OTP_CODE` | только локально: `000000` подходит для любого номера при регистрации и сбросе пароля; при `NODE_ENV=production` API и диспетчеры не стартуют |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | первый администратор из `pnpm db:seed` (пароль от 12 символов); при первом входе он меняет пароль и подключает приложение-аутентификатор. Остальных сотрудников — инженеров, бухгалтеров, модераторов (проверяют данные новых клиентов) — он заводит в «Сотрудники» |
| `COOKIE_DOMAIN` | домен cookie сессий; пусто — домен API |
| `TRUST_PROXY` | число прокси перед API, чтобы лимиты считались по настоящему IP |

Нужны Node.js 20.19+, pnpm 9 и OpenSpec CLI: `npm i -g @fission-ai/openspec`.

## Проверка и выкладка на staging

Разработка — на Windows, staging — тестовый сервер Ubuntu. Подробности: `openspec/changes/add-ci-deploy`.

```bash
pnpm ci:local            # проверка отправленного коммита, статус ci/local в PR
pnpm deploy:staging      # выкладка последнего проверенного коммита main
```

`pnpm ci:local` проверяет только закоммиченный и отправленный (`git push`) коммит: установка по lock-файлу, сборка, поиск секретов, `pnpm check`, миграции и e2e-тесты API на чистых Postgres и Redis (проект Docker `ayon-ci`, порты 55432 и 56379 — ваша база не затрагивается). Без зелёного статуса `ci/local` PR в `main` не сливается. `--no-status` — проверка без записи статуса.

### Подготовка Windows (один раз)

```powershell
winget install Docker.DockerDesktop   # запустить перед проверкой
winget install Gitleaks.Gitleaks
winget install GitHub.cli
gh auth login                          # статусы ci/local пишутся от вашего имени
```

Для выкладки — файл `%USERPROFILE%\.ayon\staging.json` (вне репозитория):

```json
{ "host": "deploy@<IP или имя сервера>", "identityFile": "C:\\Users\\<вы>\\.ssh\\ayon_deploy" }
```

SSH-ключ добавляет владелец сервера в `~deploy/.ssh/authorized_keys` (см. `infra/staging/README.md`).
