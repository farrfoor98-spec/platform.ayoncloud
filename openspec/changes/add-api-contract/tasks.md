# Tasks

## 1. NestJS 11

- [ ] 1.1 Обновить NestJS до `^11`:
  - в `app/api/package.json`: `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/cli`, а также `reflect-metadata`, если этого требует Nest;
  - в `app/notification-dispatcher/package.json` и `app/provisioning-dispatcher/package.json`: `@nestjs/common` и `@nestjs/core`;
  - выполнить `pnpm i`.
  
  Проверка: `pnpm build`, полные e2e API, тесты обоих диспетчеров. Отдельно убедиться, что работают `rawBody` у вебхука банка, cookie сессий и лимит 10 МБ у `POST /v1/attachments` (413 `attachment_too_large`).

## 2. Основа контракта (`app/api/src/contract/`)

- [ ] 2.1 Типы и декораторы маршрута:
  - `contract/route.types.ts`: `RouteKey`, `RouteIn<K>`, `RouteParams<K>`, `RouteQuery<K>`, `RouteBody<K>`, `RouteOut<K>`;
  - `contract/route.decorator.ts`: `@Route(key)` и `@ServiceRoute(method, path)`;
  - `contract/input.decorator.ts`: `@In()`.
  
  Проверка: неизвестный ключ в `@Route` не собирается (`tsc`).
- [ ] 2.2 `contract/input.parse.ts` — `parseInput`, перенос `parse` из `modules/auth/http.ts` с прежними кодами полей. `contract/contract.interceptor.ts` — проверка `params`, `query` и `body` до обработчика:
  - результат кладётся в `req.contractInput`;
  - при multipart тело не проверяется.
- [ ] 2.3 Проверка ответа в `ContractInterceptor`:
  - сверяется сериализованный ответ;
  - пропускаются `z.unknown()`, ответ через `@Res()` и служебные маршруты;
  - в журнал пишется `contract_response_mismatch` только с маршрутом, путями и кодами;
  - при `NODE_ENV=production` — только журнал, иначе 500 `internal`;
  - клиенту уходит исходное значение, лишние поля не вырезаются (design.md → Open Questions).
- [ ] 2.4 `contract/app-error.filter.ts` — `AppErrorFilter` (перенос `ApiErrorFilter`, плюс `name`, `message` и `stack` в журнал). `contract/contract.module.ts` регистрирует `APP_INTERCEPTOR` и `APP_FILTER`. Убрать регистрацию фильтра из `auth.module.ts`, а из `auth/http.ts` — `parse` и `ApiErrorFilter`. `contract/index.ts`.

## 3. Перевод маршрутов на `@Route`

Для каждого контроллера:
- `@Controller()` без префикса;
- `@Route('<ключ>')` вместо `@Get` и подобных;
- `@In()` вместо `@Body`, `@Param`, `@Query` и `parse()`.

Проверка каждой группы — e2e её модуля.

- [ ] 3.1 `modules/auth/auth.controller.ts` (33 маршрута).
- [ ] 3.2 Модули `accounts`, `moderation` и `clients`:
  - `accounts/accounts.controller.ts`, `accounts/profile.controller.ts`, `accounts/ssh-keys.controller.ts`;
  - `moderation/moderation.controller.ts`;
  - `clients/clients.controller.ts`.
- [ ] 3.3 Модули `catalog`, `regions`, `orders`, `billing` и `notifications`:
  - `catalog/catalog.controller.ts`, `regions/regions.controller.ts`, `orders/orders.controller.ts`;
  - `billing/billing.controller.ts`, включая PDF с `@Res()`;
  - `notifications/notifications.controller.ts`.
- [ ] 3.4 Модули `services`, `domains` и `support`, плюс служебные маршруты:
  - `services/services.controller.ts`;
  - `domains/domains.controller.ts`, `domains/dns.controller.ts`;
  - `support/tickets.controller.ts`, `support/admin-tickets.controller.ts`, `support/attachments.controller.ts`;
  - служебные: `health/health.controller.ts`, `telegram/telegram.controller.ts`, скачивание вложения — пометить `@ServiceRoute`.
  
  Проверка: в `src/modules` больше нет `parse(` и `@Body()`, кроме вебхука Telegram.
- [ ] 3.5 Исправить расхождения ответов со схемами, которые нашла проверка (2.3) на полном прогоне e2e. Где ошибка — там и чинить: в схеме `core/schema` или в обработчике. Список правок — в описании коммита.

## 4. Проверка

- [ ] 4.1 `test/contract.e2e.test.js`:
  - полнота: каждый маршрут — `@Route` или `@ServiceRoute`, каждый ключ `ApiSchemas` подключён ровно один раз;
  - сценарии spec `api-contract`: 400 с полями (`launchNote`, `password`, `id`), 401 раньше 400, `new Error('db password=…')` не в ответе, несовпадение ответа — 500 при `NODE_ENV=test` и исходный ответ при `production`, в журнале нет значений.
- [ ] 4.2 ARCHITECTURE.md:
  - «Контракт API» — `@Route`, `@In()`, проверка ответа;
  - «Change Playbooks → C) Добавить маршрут API»;
  - ловушка про `req.query` в Express 5.
- [ ] 4.3 Полная проверка: `pnpm build`, `pnpm check`, e2e API, тесты диспетчеров, `openspec validate add-api-contract --strict`. В браузере: вход, профиль и регионы в админке без ошибок в консоли.
