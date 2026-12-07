# AGENTS.md

## Mission

- Делать минимальные, точечные изменения с быстрой проверкой.
- Следовать существующей архитектуре и именам, а не вводить новые абстракции.
- Новая функциональность — только через OpenSpec-изменение (см. «Работа по спецификациям»).
- Этап 1 и этап 2 различаются только провайдерами: никакой логики «если ручная выдача» вне `packages/provider/*`.

## Read First

- `README.md` — обзор и быстрый старт.
- `ARCHITECTURE.md` — слои, процессы, сценарии изменений.
- `openspec/specs/**` — как система ведёт себя сейчас (источник истины).
- `openspec/changes/<name>/` — изменение, над которым идёт работа: proposal, specs, design, tasks.

## Работа по спецификациям (OpenSpec)

1. **Предложить:** `/openspec-propose "<что сделать>"` → `openspec/changes/<name>/` с proposal.md, specs/, design.md, tasks.md. Код в этот момент не пишем.
2. **Согласовать:** человек читает proposal и specs, правки — в файлах изменения. Проверка: `openspec validate <name> --strict`.
3. **Реализовать:** `/openspec-apply-change <name>` — идём по tasks.md сверху вниз, отмечаем `[x]` сразу после задачи.
4. **Архивировать:** после слияния — `/openspec-archive-change <name>`: дельты попадают в `openspec/specs/`, папка уходит в `changes/archive/`.

Правила:
- Решения о продукте (цены, сроки, тексты для клиентов), которые никто не подтвердил, записываются в design.md → «Open Questions» вместе с тем, что код делает сейчас.
- Мелкие правки (опечатка, стиль, рефакторинг без смены поведения) — без OpenSpec, но с `pnpm check`.
- Решения автора записывать от первого лица («я выбрал»), не приписывать их заказчику или команде.

## High-Value Directory Map

- Приложения (`packages/app/*`):
  - API: `packages/app/api/src/modules/**`, корень композиции провайдеров `src/composition/providers.ts`
  - Диспетчер выдачи: `packages/app/provisioning-dispatcher/src/index.ts`
  - Диспетчер уведомлений: `packages/app/notification-dispatcher/src/index.ts`
  - Кабинет клиента: `packages/app/web/app/**`
  - Админка: `packages/app/admin/app/**`
- Домен (`packages/core/*`):
  - Типы и перечисления: `core/types/src/<область>/*.types.ts`, коды ошибок — `*.errors.ts`
  - Схемы API: `core/schema/src/<область>/<область>.schemas.ts`, маршруты — `<область>.routes.ts`, карта `ApiSchemas` собирается в `core/schema/src/index.ts`
  - Схема базы: `core/db/src/schema/*.ts`
  - Доступ к данным (шифрование внутри): `core/repository/src/**`
  - Правила (переходы статусов, цена) и порты провайдеров: `core/domain/src/<область>/*.rules.ts`, `core/domain/src/ports/*`
  - Подписи ru/tg/en: `core/dictionary/src/<область>/*.labels.ts`, `*.texts.ts`, `*.errors.ts`
  - Клиент API: `core/sdk/src/client/`, разбор ошибок — `core/sdk/src/errors/`
  - UI-кит: токены `core/ui/src/styles/tokens.css`, компоненты `core/ui/src/components/*`, витрина `app/web/app/ui-kit` (`/ui-kit`)
- Провайдеры (`packages/provider/*`): `provisioner-*`, `registrar-*`, `payment-*`
- Техническая основа (`packages/lib/*`): `errors`, `fetcher`, `field-crypto`, `logger`
- Задачи (`packages/task/*`): `migrator` (миграции в `migrations/`), `seed`
- Инфраструктура: `infra/docker-compose.yml`
- Раскладка кода внутри пакета: `src/<область>/<тема>.<вид>.ts` + `index.ts`, общее — `src/shared/`. Полное правило — `openspec/config.yaml` → context.

## Generated / Do Not Edit

- `**/dist/**`, `**/.next/**`, `**/node_modules/**`, `.turbo/`
- `packages/task/migrator/migrations/**` — только через `pnpm db:generate`
- `.claude/skills/openspec-*`, `.agents/skills/**` — обновляются через `openspec update`

## Practical Command Reference

- Установка: `pnpm i`
- База и Redis: `pnpm docker`
- Сборка всех пакетов: `pnpm build`
- Полная проверка: `pnpm check` (границы слоёв, пути, типы, OpenSpec)
- Миграция после изменения схемы: `pnpm db:generate`, затем `pnpm db:migrate`
- Начальные данные: `pnpm db:seed`
- OpenSpec: `openspec list`, `openspec show <name>`, `openspec validate --all --strict`

## Change Impact Checklist

Меняете поле или статус домена — проверьте все слои:
- `core/types` (перечисления) → `core/dictionary` (подписи на 3 языках)
- `core/schema` (API) → `core/db` (+ миграция) → `core/repository`
- `core/domain` (переходы, цена) → `app/api` → `app/web`, `app/admin`

Персональные данные и секреты (пароли серверов, 2FA, телефоны, реквизиты, данные владельца домена):
- Колонка `*Encrypted` в схеме, при поиске — `*Hash` (слепой индекс).
- Читать и писать только через `core/repository`; прямой доступ ловит `pnpm check:boundaries`.
- По зашифрованным полям нельзя сортировать и искать по подстроке.

## Minimum Validation Before Hand-off

- Всегда: `pnpm check`.
- Изменили `core/*` или `lib/*`: пересобрать зависимые пакеты (`pnpm build`).
- Изменили схему базы: `pnpm db:generate` и миграция закоммичена.
- Изменение по OpenSpec: все задачи в tasks.md отмечены, сценарии из specs проверены.
- Если полная проверка слишком дорогая — запустить ближайшее подмножество и написать, что не запускалось.
