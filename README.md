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

Нужны Node.js 20.19+, pnpm 9 и OpenSpec CLI: `npm i -g @fission-ai/openspec`.
