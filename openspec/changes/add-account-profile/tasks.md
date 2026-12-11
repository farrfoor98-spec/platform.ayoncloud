# Tasks

## 1. Данные и правила

- [ ] 1.1 Схема: таблица `email_changes` в `core/db/src/schema/auth.ts`, `ssh_keys.fingerprint` + уникальный индекс `(account_id, fingerprint)` в `accounts.ts`; `pnpm db:generate`, миграция закоммичена, `pnpm db:migrate` проходит на чистой базе
- [ ] 1.2 Коды ошибок `email_same`, `email_change_expired`, `ssh_key_private`, `ssh_key_invalid`, `ssh_key_weak`, `ssh_key_duplicate`, `ssh_key_limit` в `core/types/src/accounts/accounts.errors.ts`; тексты ru/tg/en в `core/dictionary/src/accounts/accounts.errors.ts`; разбор ошибок в SDK находит их — `pnpm check` проходит
- [ ] 1.3 `core/domain/src/accounts/ssh-key.rules.ts`: `parseSshPublicKey` на `sshpk` (+ зависимость в `core/domain/package.json`); unit-тесты: ed25519, ECDSA, RSA 2048 и 4096 — ок, RSA 1024 — `ssh_key_weak`, закрытый ключ — `ssh_key_private`, «hello world» — `ssh_key_invalid`, один ключ с разными комментариями — одинаковый отпечаток
- [ ] 1.4 `core/domain/src/accounts/accounts.rules.ts`: проверка банковских реквизитов и ФИО; `moderation.rules.ts`: `canEditProfile` для `approved`, `afterProfileEdit`; unit-тесты по сценариям «Approved account edits data», «Nothing changed», «Edit while pending»
- [ ] 1.5 `core/repository/src/accounts/accounts.repository.ts` + `accounts.types.ts`: список аккаунтов пользователя, создание компании (`pending`, владелец), чтение и изменение реквизитов с шифрованием банка; тест на реальной базе: в `bank_details_encrypted` нет открытого текста, чужой аккаунт не находится
- [ ] 1.6 `core/repository/src/accounts/ssh-keys.repository.ts`: список, добавление (лимит 50 и повтор в транзакции), удаление по аккаунту; тест на базе: повтор → `ssh_key_duplicate` с названием, 51-й → `ssh_key_limit`, чужой ключ не удаляется
- [ ] 1.7 `core/repository/src/accounts/email-changes.repository.ts`: запрос (отмена прежних, событие `email-change-requested`), подтверждение (`FOR UPDATE`, срок, занятость, событие `email-changed`); `NotificationsRepository.emailChange(id)` для диспетчера; тест на базе: просроченная, повторная и отменённая ссылки не срабатывают, занятый адрес → `email_taken`, токена нет в `outbox.payload`
- [ ] 1.8 `ModerationRepository.updateProfile`: для `approved` с изменениями — `pending`, `submitted_at`, пустой комментарий в той же транзакции; email убран из `AccountProfileBody`; тест на базе: аккаунт снова в `queue()`

## 2. API

- [ ] 2.1 `core/schema/src/accounts/accounts.schemas.ts`, `accounts.routes.ts` (профиль, почта, аккаунты, ключи) и записи в `ApiSchemas`; `pnpm check` проходит
- [ ] 2.2 `app/api/src/modules/accounts/`: `profile.controller.ts` — `GET/PATCH /v1/profile` (ФИО владельца аккаунта частного лица → проверка), `accounts.controller.ts` — `GET/POST /v1/accounts`, `GET/PATCH /v1/accounts/:id`, `accounts.service.ts`, `accounts.module.ts` в `app.module.ts`
- [ ] 2.3 Смена почты: `POST /v1/profile/email` (пароль, блокировка, `email_same`, `email_taken`) и публичный `POST /v1/profile/email/confirm`
- [ ] 2.4 `AuthService.changePassword`: `login_locked`, неудача считается, успех сбрасывает счётчик
- [ ] 2.5 `ssh-keys.controller.ts`: `GET/POST /v1/ssh-keys`, `DELETE /v1/ssh-keys/:id` по аккаунту из `X-Account-Id`
- [ ] 2.6 Уведомления: виды `email-change-requested`, `email-changed` в `core/types/src/outbox/outbox.types.ts` и подписи в `notifications.labels.ts`; `handlers/email-change.handler.ts` (получатели `user:<id>:new-email` и `user:<id>`), `templates/email-change.template.ts`, тексты ru/tg/en; тесты обработчика и шаблонов: ссылка только на `APP_URL`, новый адрес в письме на старый скрыт
- [ ] 2.7 e2e `packages/app/api/test/accounts.e2e.test.js`: чужой аккаунт и чужой ключ → 404; реквизиты в старом счёте не меняются после смены адреса; проверенная компания после смены ИНН → `pending` и заказ → 403; смена банка статус не меняет; смена почты от запроса до входа с новым адресом; пятый неверный пароль при смене → 429; новая компания в очереди модерации

## 3. Экраны

- [ ] 3.1 `Menu` в `core/ui/src/components/overlay.tsx` (Radix Dropdown Menu) и пример в витрине `/ui-kit`
- [ ] 3.2 Выбранный аккаунт: `app/web/app/_lib/account.tsx` (контекст, `localStorage` `ayon.account`), `accountId` в `createAyonClient`, `me.accounts[0]` заменён в `profile/page.tsx`, `(cabinet)/page.tsx`, `_lib/review.tsx`; переключатель с меню и «Добавить компанию» в `(cabinet)/layout.tsx`
- [ ] 3.3 «Профиль и компания» по `F-Profile`: «Личные данные» (ФИО, язык писем, телефон и почта только для чтения, ожидающая смена почты), «Компания» (название, ИНН, адрес, банк; диалог «Данные уйдут на проверку…»; «На проверке» — только чтение)
- [ ] 3.4 Диалог смены почты, страница `app/web/app/profile/email/confirm/page.tsx`; форма исправления данных — email без редактирования со ссылкой «Сменить почту»; текст блокировки в диалоге пароля
- [ ] 3.5 «SSH-ключи»: `DataRow` с «Управлять» в «Безопасности», диалог со списком, добавлением и подтверждением удаления
- [ ] 3.6 Тексты экранов ru/tg/en в `core/dictionary/src/accounts/accounts.texts.ts`

## 4. Проверка

- [ ] 4.1 `pnpm check`, `pnpm build`, тесты domain, repository (`test:db`), api (`test:e2e`), notification-dispatcher
- [ ] 4.2 Сценарии из `specs/account-profile`, `specs/account-moderation`, `specs/client-auth` локально в браузере, 360 px, таджикский язык писем (письма — в `mail-dev`)
- [ ] 4.3 Сценарии на staging

## Workflow follow-up

- После слияния — `/openspec-archive-change add-account-profile`.
- Когда в архиве будет `add-notifications`, дописать в требование `notifications` «No secrets in messages» исключение для ссылки подтверждения почты.
