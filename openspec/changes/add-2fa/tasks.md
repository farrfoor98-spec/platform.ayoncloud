# Tasks

## 1. Данные и правила

- [ ] 1.1 `core/db/src/schema/accounts.ts` — `users.totp_last_step`; `core/db/src/schema/auth.ts` — `backup_codes`, `telegram_links`, `telegram_link_tokens`, `telegram_login_codes`; `pnpm db:generate`, миграция закоммичена, `EXPECTED_SCHEMA_VERSION` поднят. Проверка: `pnpm db:migrate` на локальной базе, колонки и индексы на месте.
- [ ] 1.2 `core/types/src/auth`: коды ошибок `challenge_expired`, `backup_code_used`, `totp_not_enabled`, `telegram_not_linked`, `telegram_code_too_soon`, `telegram_code_invalid`, `telegram_code_attempts`, `telegram_code_expired`, `telegram_unavailable`; константы (10 кодов, 5 минут, 5 попыток, 60 с, 15 минут); вид outbox `two-factor-reset`. `core/dictionary`: тексты ошибок, экранов, бота и письма на ru/tg/en, новый текст `totp_invalid`. Проверка: `pnpm --filter @ayon/dictionary build`.
- [ ] 1.3 `core/domain/src/auth/totp.rules.ts` (`acceptTotpStep` — шаг в окне ±1 и больше последнего), `backup-codes.rules.ts` (генерация, нормализация ввода), `telegram-login.rules.ts` (срок, попытки, частота); порт `core/domain/src/ports/client-chat-gateway.ts`. Unit-тесты в `core/domain/test/two-factor.test.js` на векторах RFC 6238 (SHA-1, секрет `12345678901234567890`). Проверка: `pnpm --filter @ayon/domain test`.
- [ ] 1.4 `core/repository/src/two-factor/two-factor.repository.ts`: резервные коды (выдать, перевыпустить, использовать, остаток), коды Telegram, привязки и токены привязки (хеш чата — `blindIndex`, чат — `encrypt`). `users.repository.ts`: `verifyTotp` с защитой от повтора, `confirmTotp` возвращает коды, `adminResetTotp(userId, reason, actorId)` с аудитом, outbox и удалением кодов. Тесты в `core/repository/test/two-factor.db.test.js`: повтор кода, использованный резервный код, гонка двух использований, чат переходит к новому пользователю. Проверка: `pnpm --filter @ayon/repository test:db`.
- [ ] 1.5 `provider/client-chat-dev` и `provider/client-chat-telegram` (Bot API `sendMessage`, ошибки — `ChannelError`); выбор `CLIENT_CHAT_PROVIDER` в `app/api/src/composition/providers.ts`; переменные в `.env.example`. Проверка: `pnpm check:boundaries`, сборка провайдеров.

## 2. API

- [ ] 2.1 `core/schema/src/auth`: тела и ответы новых маршрутов, `backupCodes` в ответах `totp/confirm` и `admin/auth/totp`, `ResetTotpBody { reason }`, `backupCodesLeft` и `telegramLinked` в `MeDto`; записи `ApiSchemas`. Проверка: сборка `@ayon/schema` и `@ayon/sdk`.
- [ ] 2.2 `app/api/src/modules/auth`: резервный код на шаге «Код» (кабинет и админка), `challenge_expired` для истёкшего шага, перевыпуск кодов, коды при первом подключении сотрудника. Проверка: e2e из 2.6.
- [ ] 2.3 `app/api/src/modules/auth`: `telegram/link`, `telegram/request`, `telegram/verify`; после кода Telegram с включённым приложением — шаг «Код». Проверка: e2e из 2.6.
- [ ] 2.4 `app/api/src/modules/telegram/telegram.controller.ts` — webhook с секретным заголовком, `/start <token>`; скрипт `telegram:webhook` (`setWebhook` с `secret_token`). Проверка: e2e из 2.6.
- [ ] 2.5 Сброс с причиной `POST /v1/admin/users/:id/reset-totp { reason }`; `app/notification-dispatcher/src/handlers/two-factor-reset.handler.ts` и `templates/two-factor.template.ts`. Проверка: тест диспетчера — событие даёт одно письмо с темой «Двухфакторная защита отключена администратором».
- [ ] 2.6 `app/api/test/two-factor.e2e.test.js`:
  - сессии нет до верного кода; тот же код второй раз — 401 `totp_invalid`;
  - резервный код открывает кабинет один раз, второй раз — `backup_code_used`; перевыпуск гасит старые;
  - шаг «Код» через 6 минут — `challenge_expired`;
  - Telegram: без привязки и с несуществующим логином — одинаковый `telegram_not_linked`; привязка через webhook; поддельный webhook — 401; код из лога dev-провайдера входит; 5 ошибок — `telegram_code_attempts`; с включённым приложением — шаг «Код»;
  - сброс без причины — 400; с причиной — сессии закрыты, аудит с причиной, событие `two-factor-reset`.

  Проверка: `pnpm --filter @ayon/api test:e2e`.

## 3. Экраны

- [ ] 3.1 Шаг «Код» с «Использовать резервный код» и `challenge_expired` — `app/web/app/login/page.tsx`, `app/admin/app/login/page.tsx`. Проверка: в браузере вход резервным кодом и истёкший шаг.
- [ ] 3.2 «Безопасность» в `app/web/app/_lib/two-factor.tsx`: диалог резервных кодов после включения, «Новые резервные коды», остаток; то же в админке после первого подключения. Проверка: в браузере, «Скачать коды» отдаёт файл с 10 кодами.
- [ ] 3.3 Telegram в кабинете: «Привязать Telegram» / «Отвязать» в «Безопасности», «Получить код в Telegram» на входе (`app/web/app/login/page.tsx`). Проверка: в браузере с `CLIENT_CHAT_PROVIDER=dev`, привязка — вызовом webhook из консоли; 360 px без горизонтальной прокрутки.
- [ ] 3.4 Админка: диалог сброса с причиной на «Сотрудниках» и в карточке клиента («Участники»). Проверка: `pnpm --filter @ayon/admin typecheck`, в браузере пустая причина — «Укажите причину».

## 4. Проверка

- [ ] 4.1 `pnpm check`, `pnpm build`, `openspec validate add-2fa --strict`, тесты `@ayon/domain`, `@ayon/repository` (`test:db`), `@ayon/api` (`test:e2e`).
- [ ] 4.2 Сценарии из `specs/two-factor` на staging с реальным приложением-аутентификатором и ботом `@cloudayon_bot`.

## Workflow follow-up

- После слияния — `/openspec-archive-change add-2fa` и сверка ARCHITECTURE.md (раздел «Регистрация и вход клиента»: резервные коды, Telegram, webhook).
