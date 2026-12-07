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
