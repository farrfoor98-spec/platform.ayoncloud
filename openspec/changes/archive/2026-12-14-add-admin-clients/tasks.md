# Tasks

## 1. Данные и правила

- [x] 1.1 Миграция в `core/db/src/schema/accounts.ts`:
  - custom-миграция `CREATE EXTENSION IF NOT EXISTS pg_trgm`;
  - колонки `accounts.blocked_at`, `blocked_reason`, `blocked_by`;
  - удаление `is_blocked`, перед этим проверить запросом, что `true` нет;
  - GIN `gin_trgm_ops` по `accounts.name` и `users.full_name`;
  - `schema-version` → 13.

  Проверка: `pnpm db:generate`, `pnpm db:migrate` на локальной базе, `\d accounts` показывает новые колонки и индекс.
- [x] 1.2 `core/types/src/clients/clients.types.ts` и `clients.errors.ts` (`account_blocked`, `restrict_reason_length`, `client_not_found`). `core/dictionary/src/clients/clients.texts.ts`, `clients.labels.ts` (подписи действий журнала), `clients.errors.ts` на ru/tg/en, подключить в общий словарь. Проверка: `pnpm --filter @ayon/dictionary build` — тип не пропускает пропущенный язык.
- [x] 1.3 `core/domain/src/clients/client-visibility.rules.ts` (`maskPhoneForStaff`, `canRevealContacts`, `canSeeBankDetails`, `canRestrictAccount`) и `account-restriction.rules.ts` (`assertAccountActive`, `restrictReason`) + unit-тесты в `core/domain/test/clients.test.js`. Проверка: `pnpm --filter @ayon/domain test`.
- [x] 1.4 `core/repository/src/clients/clients.repository.ts`:
  - `search(q)` — телефон, почта, ИНН, имя; агрегаты; лимит 50;
  - `card(id, role)`;
  - `audit(id)`;
  - `revealPhone` и `revealBank` с аудитом в одной транзакции;
  - `restrict` и `unrestrict` с аудитом;
  - `restriction(accountId)`.

  Тест `core/repository/test/clients.db.test.js` проверяет: поиск по `90 123 45 67`, ИНН, части названия; «Оплачено за год» с возвратом; журнал по услугам и счетам; повторное ограничение не дублирует аудит. Проверка: `pnpm --filter @ayon/repository test:db`.

## 2. API

- [x] 2.1 `core/schema/src/clients/clients.schemas.ts` и `clients.routes.ts` (6 маршрутов `/v1/admin/accounts/**`), запись в `ApiSchemas`; `MeDto.accounts[].blockedReason`; удалить `GET /v1/admin/clients` и `ClientDto`. Проверка: `pnpm --filter @ayon/schema build`, `pnpm --filter @ayon/sdk build`.
- [x] 2.2 `app/api/src/modules/clients/clients.controller.ts` и `clients.module.ts`: поиск, карточка, журнал, показ, ограничение с доступом по таблице API из design.md; удалить `AdminUsersController.clients` и `UsersRepository.searchClients`. Проверка: `pnpm --filter @ayon/api build`.
- [x] 2.3 `@ActiveAccount()` в `app/api/src/modules/auth/auth.guard.ts` и на `POST /v1/orders/vps|dedicated|domains`, `POST /v1/services/:id/credentials/reveal`; `blockedReason` в `/v1/auth/me`. Проверка: e2e из 2.4.
- [x] 2.4 `app/api/test/clients.e2e.test.js`:
  - ни один ответ инженеру и модератору (поиск, карточка) не содержит полного телефона;
  - показ инженером — 403 без записи в аудит;
  - показ бухгалтером — полный номер и запись в аудит;
  - ограничение без причины — 400;
  - ограниченный аккаунт: заказы и показ пароля — 403 `account_blocked`; обращение и оплата счёта проходят; вход работает;
  - другой аккаунт того же человека не затронут.

  Проверка: `pnpm --filter @ayon/api test:e2e`.

## 3. Экраны

- [x] 3.1 Админка «Клиенты» `app/admin/app/(panel)/clients/page.tsx` по `F-AdminClients`: поиск, колонки, метки «Долг» и «Ограничен», пустое состояние, переход в карточку. Проверка: `pnpm --filter @ayon/admin typecheck`, ручная проверка в браузере.
- [x] 3.2 Карточка `app/admin/app/(panel)/clients/[id]/page.tsx`:
  - вкладки «Обзор / Участники / Услуги / Счета / Обращения / Журнал»;
  - `SecretField` для телефона и реквизитов по роли;
  - на «Участниках» перенесены сброс второго фактора, блокировка входа и паспорт;
  - диалог «Ограничить» и «Снять ограничение» только для администратора.

  Проверка: в браузере под инженером и бухгалтером.
- [x] 3.3 Кабинет: баннер ограничения в `app/web/app/(cabinet)/layout.tsx`; недоступные кнопки заказа в `order/page.tsx`, мастерах VPS и dedicated, на «Доменах»; текст ошибки при «Показать пароль». Проверка: `pnpm --filter @ayon/web typecheck`, в браузере на 360 px нет горизонтальной прокрутки.

## 4. Проверка

- [x] 4.1 `pnpm check`, `pnpm build`, `openspec validate add-admin-clients --strict`, тесты `@ayon/domain`, `@ayon/repository` (`test:db`), `@ayon/api` (`test:e2e`).
- [ ] 4.2 Сценарии из `specs/admin-clients` на staging.

## Workflow follow-up

- После слияния — `/openspec-archive-change add-admin-clients` и сверка ARCHITECTURE.md (раздел «Клиенты», `@ActiveAccount`).
