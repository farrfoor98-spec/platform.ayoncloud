# Design

## Context

Что уже есть (add-auth, spec `client-auth`, `staff-auth`):

- Секрет приложения — `users.totp_secret_encrypted`, включение — `users.totp_enabled_at`. Проверка — `UsersRepository.verifyTotp` (otplib `authenticator.check`, окно по умолчанию).
- Шаг «Код» — сессия вида `mfa_pending` на 5 минут (`SESSION.mfaPendingMs`); `POST /v1/auth/login` отвечает `{ status: 'totp', mfaToken }`, сессия кабинета создаётся только в `POST /v1/auth/login/totp`. У сотрудников то же через `/v1/admin/auth/totp`, а без подключённого приложения сессия не создаётся вовсе (`enroll` при первом входе) — требование «обязательно для сотрудников» уже выполнено, в том числе для модератора.
- Подбор: `failedLoginCount` / `lockedUntil` у пользователя, 5 ошибок → 15 минут (`registerLoginFailure`).
- Сброс администратором — `POST /v1/admin/users/:id/reset-totp`: обнуляет секрет, закрывает сессии, пишет `user.totp.reset`.
- Telegram — только `StaffChatGateway` (сообщения в группу сотрудников, `provider/staff-chat-telegram`, `TELEGRAM_BOT_TOKEN`). Бот `@cloudayon_bot` один; webhook и личных сообщений клиентам нет.
- API создаётся с `rawBody: true`, входящих webhook пока нет, кроме платёжного шлюза этапа 2.

## Goals / Non-Goals

**Goals:**
- Потеря телефона не запирает пользователя навсегда (резервные коды), а сброс через администратора виден владельцу и в журнале.
- Перехваченный код из приложения нельзя использовать второй раз.
- Вход через Telegram не ослабляет защиту: он заменяет пароль, но не код из приложения.

**Non-Goals:**
- Вход через Telegram для сотрудников; уведомления клиентам в Telegram (счета, услуги) — только коды входа.
- Перенос шага «Код» с сессий `mfa_pending` на отдельную таблицу `login_challenges` из черновика в Linear: текущий механизм уже даёт 5 минут и одноразовость.

## Decisions

1. **Шаг «Код» остаётся на `mfa_pending`.** Черновик спеки в Linear предлагал таблицу `login_challenges`; я выбрал не вводить её: сессия `mfa_pending` уже хранит хеш токена, срок 5 минут и отзывается после шага. Код из Telegram — отдельная таблица (решение 4), потому что ему нужны счётчик попыток и хеш самого кода. Истёкший `mfaToken` сейчас отвечает 401 `unauthenticated`; меняю на 401 `challenge_expired` с текстом «Время на ввод кода вышло. Войдите снова».

2. **Повтор кода TOTP.** Колонка `users.totp_last_step bigint`. Проверка (`core/domain/src/auth/totp.rules.ts`, `acceptTotpStep`) вычисляет номер 30-секундного шага, совпавшего в окне ±1, и принимает код, только если шаг больше `totp_last_step`; запись — `UPDATE … SET totp_last_step = $step WHERE id = $id AND (totp_last_step IS NULL OR totp_last_step < $step)` — гонка двух одинаковых запросов даёт одну удачу. Библиотека остаётся otplib (`authenticator` уже в `core/repository`); `otpauth` из черновика не нужен. Тексты: `totp_invalid` меняю на «Код не подошёл. Проверьте время на телефоне и введите новый код» — как в спеке.

3. **Резервные коды.** 10 кодов по 10 символов из алфавита без похожих знаков (`23456789abcdefghjkmnpqrstuvwxyz`), вид `xxxxx-xxxxx`; ввод нечувствителен к регистру, пробелам и дефису. Хранение — `backup_codes (id, user_id, code_hash, used_at, created_at)`, `code_hash` — HMAC-SHA256 ключом `FIELD_INDEX_KEY` (`crypto.blindIndex`), уникальный индекс `(user_id, code_hash)`. Я выбрал HMAC, а не argon2 из черновика: у кода ~50 бит случайности, перебор упирается в блокировку входа, а поиск по хешу — один индексный запрос вместо 10 вызовов argon2. Использование — `UPDATE … SET used_at = now() WHERE user_id = $u AND code_hash = $h AND used_at IS NULL RETURNING id`; если строка есть, но уже использована — `backup_code_used`. Новый набор — удаление старых строк и вставка в одной транзакции. Коды выдаются: при `POST /v1/auth/totp/confirm` (клиент; ответ меняется с 204 на `{ backupCodes }`), при `POST /v1/admin/auth/totp` после первого подключения (сотрудник; в ответе `backupCodes`, если набора ещё нет), по `POST /v1/auth/backup-codes { code }` и `POST /v1/admin/auth/backup-codes { code }` (перевыпуск с кодом из приложения).

4. **Вход по коду из Telegram.** Таблица `telegram_login_codes (id, user_id, code_hash, attempts, expires_at, consumed_at, created_at)`; код 6 цифр, хеш — `crypto.blindIndex`. `POST /v1/auth/telegram/request { login }` → `{ challengeId }`: для неизвестного логина, сотрудника, заблокированного или без привязки — 400 `telegram_not_linked` после той же работы (время ответа не выдаёт причину); чаще раза в минуту — 429 `telegram_code_too_soon`. Код отправляется боту сразу из API через порт `ClientChatGateway`, без outbox: я сохранил решение из черновика — код живёт 5 минут, а повтор из очереди после сбоя пришёл бы уже бесполезным; при ошибке Bot API запрос отвечает 503 `telegram_unavailable` и код не сохраняется. `POST /v1/auth/telegram/verify { challengeId, code }`: неверный — `attempts + 1` и `registerLoginFailure` пользователю, 401 `telegram_code_invalid` «Код не подошёл»; после пятой ошибки — 401 `telegram_code_attempts` «Слишком много попыток. Запросите новый код»; срок вышел — 401 `telegram_code_expired` «Код устарел. Запросите новый код». Верный → `consumed_at`, затем как после пароля: с включённым приложением — `{ status: 'totp', mfaToken }`, иначе сессия кабинета (`remember` из тела). Правила срока и попыток — `core/domain/src/auth/telegram-login.rules.ts`.

5. **Привязка Telegram.** `telegram_links (user_id PK, chat_id_encrypted, chat_id_hash UNIQUE, linked_at)` и `telegram_link_tokens (token_hash PK, user_id, expires_at)` — токен 32 байта base64url, хеш SHA-256, 15 минут. `POST /v1/auth/telegram/link` → `{ url: https://t.me/<TELEGRAM_BOT_USERNAME>?start=<token> }`; `DELETE /v1/auth/telegram/link` — отвязать; `GET /v1/auth/me` получает `telegramLinked: boolean`. Бот: `POST /v1/telegram/webhook` (`@Public()`), заголовок `X-Telegram-Bot-Api-Secret-Token` сравнивается с `TELEGRAM_WEBHOOK_SECRET` за постоянное время, иначе 401. Обрабатывается только сообщение `/start <token>` в личном чате: токен найден и жив → upsert привязки (чат, привязанный к другому пользователю, переходит), токен удаляется, ответ «Telegram привязан…»; иначе — «Ссылка устарела…». Остальные обновления — 200 без действий. Webhook регистрируется один раз командой `pnpm --filter @ayon/api telegram:webhook` (вызов `setWebhook` с `secret_token`), не при старте.

6. **Порт и провайдеры.** `core/domain/src/ports/client-chat-gateway.ts`: `sendToChat({ chatId, text }) → { messageId }`. Провайдеры `provider/client-chat-dev` (пишет код в лог — локальная разработка и e2e) и `provider/client-chat-telegram` (Bot API `sendMessage`, тот же `TELEGRAM_BOT_TOKEN`). Выбор — `CLIENT_CHAT_PROVIDER` в `app/api/src/composition/providers.ts`. Это не ветвление этапов, а выбор канала, как у `STAFF_CHAT_PROVIDER`.

7. **Сброс администратором.** `POST /v1/admin/users/:id/reset-totp { reason }`: причина — правило `restrictReason` из `core/domain/src/clients` (3–300 символов, иначе 400 `restrict_reason_length`, текст «Укажите причину») — переиспользую, а не завожу второе такое же. В одной транзакции: обнулить секрет и `totp_last_step`, удалить резервные коды, закрыть сессии, аудит `user.totp.reset` с `meta.reason`, событие outbox `two-factor-reset { userId }`. `notification-dispatcher` → письмо `two-factor-reset` на почту пользователя (шаблон `two-factor.template.ts`, обработчик `two-factor-reset.handler.ts`). Привязка Telegram при сбросе не снимается: она не второй фактор.

8. **Слои.** Правила шага TOTP, резервных кодов и кода Telegram — `core/domain/src/auth/*.rules.ts`; порт — `core/domain/src/ports`; таблицы — `core/db/src/schema/auth.ts`; хранение и хеши — `core/repository/src/two-factor/two-factor.repository.ts` (новая область) и правки `users.repository.ts`; маршруты — `app/api/src/modules/auth` и новый `app/api/src/modules/telegram` (webhook); экраны — `app/web`, `app/admin`.

## API

| Маршрут | Доступ | Назначение | Ошибки |
| -- | -- | -- | -- |
| `POST /v1/auth/totp/confirm { code }` → `{ backupCodes[] }` | клиент | включить защиту (было 204) | 400 `totp_invalid` |
| `POST /v1/auth/backup-codes { code }` → `{ backupCodes[] }` | клиент | новый набор | 400 `totp_invalid`, 409 `totp_not_enabled` |
| `POST /v1/auth/login/totp { mfaToken, code }` | все | код из приложения или резервный | 401 `totp_invalid`, 401 `backup_code_used`, 401 `challenge_expired`, 423 `login_locked` |
| `POST /v1/auth/telegram/link` → `{ url }` | клиент | ссылка на бота | — |
| `DELETE /v1/auth/telegram/link` | клиент | отвязать | — |
| `POST /v1/auth/telegram/request { login }` → `{ challengeId }` | все | отправить код | 400 `telegram_not_linked`, 429 `telegram_code_too_soon`, 503 `telegram_unavailable`, 423 `login_locked` |
| `POST /v1/auth/telegram/verify { challengeId, code, remember }` | все | войти | 401 `telegram_code_invalid`, 401 `telegram_code_attempts`, 401 `telegram_code_expired`, 423 `login_locked` |
| `POST /v1/telegram/webhook` | бот (секрет) | обновления бота | 401 без секрета |
| `POST /v1/admin/auth/totp { mfaToken, code }` | все | код или резервный; при первом подключении — `backupCodes` | как у клиента |
| `POST /v1/admin/auth/backup-codes { code }` → `{ backupCodes[] }` | сотрудник | новый набор | 400 `totp_invalid` |
| `POST /v1/admin/users/:id/reset-totp { reason }` | admin | сброс с причиной | 400 `restrict_reason_length` |

`GET /v1/auth/me` и `GET /v1/admin/auth/me`: `backupCodesLeft: number | null`, у клиента ещё `telegramLinked: boolean`.

## Экраны

| Экран | Артборд | Компоненты `@ayon/ui` | Состояния |
| -- | -- | -- | -- |
| Вход → шаг «Код» (кабинет, админка) | артборда нет — раскладка `F-Login` | `Input inputMode="numeric"`, кнопка-ссылка «Использовать резервный код» (меняет поле на текстовое, `autoComplete="one-time-code"` убирается) | ошибка у поля: «Код не подошёл. Проверьте время на телефоне и введите новый код», «Этот код уже использован»; срок вышел — `Callout warn` «Время на ввод кода вышло. Войдите снова» и возврат к логину |
| Вход → «Получить код в Telegram» | `F-Login` | `Button variant="secondary"` под паролем; второй шаг — `Input` 6 цифр, «Отправить код ещё раз» через 60 с | не привязан — `Callout info` «Telegram не привязан. Войдите по паролю и привяжите его в профиле»; 5 ошибок — «Слишком много попыток. Запросите новый код»; бот недоступен — `Callout bad` «Telegram сейчас недоступен. Войдите по паролю» |
| Профиль → «Безопасность» | `F-Profile` | `DataRow` «Двухфакторная защита: Включена / Выключена», «Осталось резервных кодов: N», `Button` «Новые резервные коды»; `DataRow` «Telegram: Привязан / Не привязан», `Button` «Привязать Telegram» / «Отвязать» | после «Привязать» — `Callout info` «Откройте бота и нажмите «Старт». Ссылка действует 15 минут», статус обновляется при возврате на вкладку |
| Резервные коды | артборда нет — `Dialog` после включения и перевыпуска | `CodeLine` списком в 2 колонки, `Button` «Скачать коды» (файл `ayon-backup-codes.txt`), `Button` «Я сохранил коды» | — |
| Админка: сброс защиты | артборда нет — `Dialog` | `Textarea` «Причина», `Button variant="danger"` «Сбросить защиту» | пустая причина — «Укажите причину» у поля |
| Админка: первый вход сотрудника | существующий экран подключения | после кода — тот же `Dialog` резервных кодов | — |

## Risks / Trade-offs

- [Расхождение времени на телефоне] → окно ±1 шаг (±30 с) и подсказка про время в тексте ошибки.
- [Telegram недоступен в сети клиента или упал Bot API] → вход по паролю есть всегда; 503 с понятным текстом, код не сохраняется.
- [Webhook требует публичный HTTPS-адрес] → локально и в e2e бот не нужен: `client-chat-dev` пишет код в лог, webhook вызывается тестом напрямую с секретом. На staging — регистрация командой после выкладки.
- [Утечка ссылки привязки] → токен одноразовый, 15 минут, хранится только хеш; привязка видна в профиле и отвязывается.
- [Смена ответа `totp/confirm` с 204 на JSON] → кабинет и админка обновляются в том же изменении; внешних клиентов API нет.

## Migration Plan

1. Миграция: `users.totp_last_step`, таблицы `backup_codes`, `telegram_links`, `telegram_link_tokens`, `telegram_login_codes` — только добавление.
2. Пользователи с уже включённой защитой получают резервные коды только по «Новые резервные коды»; до этого в «Безопасности» — «Резервных кодов нет. Создайте их, чтобы не потерять доступ».
3. Staging: `CLIENT_CHAT_PROVIDER=telegram`, `TELEGRAM_BOT_USERNAME=cloudayon_bot`, `TELEGRAM_WEBHOOK_SECRET`, затем `telegram:webhook`.
4. Откат: снять `CLIENT_CHAT_PROVIDER` (вернётся `dev`, вход через Telegram перестанет доставлять коды); таблицы не мешают старому коду.

## Open Questions

- Тексты бота и письма о сбросе на tg и en — черновые, вычитать носителю; код использует их как есть.
- Нужен ли вход через Telegram сотрудникам — сейчас нет (Non-Goals).
