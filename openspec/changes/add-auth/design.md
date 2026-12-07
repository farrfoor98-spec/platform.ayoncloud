# Design

## Context

- Схема `core/db` уже содержит `users` (email `NOT NULL UNIQUE`, `password_hash NOT NULL` argon2id, `phone_encrypted`, `phone_hash`, `totp_secret_encrypted`, `role`), `accounts` (`kind: person | company`, `tax_id`, `legal_address`), `account_members` (`owner | member | billing`) и `audit_log`. Сессий и SMS-кодов нет.
- `core/sdk` уже передаёт `authorization: Bearer <token>`, если ему дать `token()`.
- В API нет модуля `auth` и проверки прав; `app.module.ts` прямо ссылается на будущее изменение `add-auth`.
- `lib/field-crypto` даёт шифрование AES-256-GCM и HMAC для слепого индекса; поля `*Encrypted`/`*Hash` доступны только через `core/repository`.
- Дизайн — канва «AYON cloud — клиентская платформа», страница «Финальный стиль — все экраны»: F-Login, F-Register, F-Profile, F-AdminClients. Экранов входа в админку, подтверждения телефона и подключения 2FA там нет.
- Требования: specs `phone-verification`, `client-onboarding`, `client-auth`, `staff-auth`, `auth-sessions`, `account-moderation`.

## Goals / Non-Goals

**Goals:**
- Один механизм паролей, TOTP и сессий для клиентов и сотрудников; различаются только обязательность TOTP и способ создания пользователя.
- SMS отправляется через порт и outbox, как остальные медленные внешние вызовы; смена SMS-оператора — новый провайдер и строка в корне композиции.
- Тестовый код `000000` облегчает разработку, но физически не может заработать в production.
- Ни код из SMS, ни токен сессии, ни пароль, ни паспорт не лежат открытым текстом.

**Non-Goals:**
- Redis для кодов и лимитов: всё в PostgreSQL (нагрузка на вход маленькая, меньше движущихся частей).
- JWT и refresh-токены.

## Decisions

1. **Сессии — непрозрачный токен с хешем в базе** (`core/db`, `core/repository`). Таблица `sessions`: `id`, `user_id`, `kind` (`client | staff | mfa_pending`), `token_hash` (SHA-256 от 32 случайных байт), `remember`, `created_at`, `last_seen_at`, `expires_at`, `revoked_at`, `ip`, `user_agent`. Продление `last_seen_at` не чаще раза в 5 минут. «Запомнить это устройство» = cookie с `Max-Age` и скользящий срок 30/90 дней; без отметки — cookie без `Max-Age` и жёсткий срок 12 часов.
   *Альтернатива:* JWT — отвергнут: мгновенный отзыв при блокировке и смене пароля всё равно требует обращения к базе.

2. **Токен в браузере — cookie `HttpOnly; Secure; SameSite=Lax`**, отдельные имена для кабинета и админки (`ayon_sid`, `ayon_staff_sid`). API ставит cookie сам; Next.js на сервере передаёт значение cookie в `@ayon/sdk` как Bearer. API принимает и cookie, и `Authorization`. Для изменяющих запросов с cookie API требует заголовок `X-Requested-With: ayon` (вместе с `SameSite` — защита от CSRF).
   *Альтернатива:* `localStorage` — отвергнут: токен доступен скриптам страницы.

3. **Вход в два шага при включённом TOTP.** `POST /v1/auth/login` проверяет пароль; если у пользователя `totp_enabled_at` не пуст (у сотрудников — всегда), возвращает `mfaToken` (сессия `mfa_pending`, 5 минут), и сессия открывается только после `…/login/totp`. Счётчик неудач (`failed_login_count`, `locked_until`) общий для пароля и кода. Неизвестный логин проверяется против фиктивного хеша argon2, чтобы время ответа не выдавало существование пользователя.

4. **Логин — телефон или email.** Если строка после нормализации — номер +992, поиск по `users.phone_hash` (слепой индекс); иначе — по `lower(email)`. Email храним в нижнем регистре.

5. **SMS-коды — таблица `otp_challenges`**: `id`, `purpose` (`register | reset`), `phone_hash`, `code_hash` (HMAC-SHA256 с ключом `AUTH_OTP_KEY`), `attempts`, `expires_at`, `verified_at`, `consumed_at`, `token_hash` (для `registrationToken`/`resetToken`), `ip`, `created_at`. Новый код гасит прежние незакрытые коды номера. Интервал 3 минуты на номер и 20 SMS в час на IP — запросы к этой же таблице. Правила (срок, попытки, интервал, нормализация номера) — чистые функции в `core/domain/auth.ts`.
   *Альтернатива:* Redis с TTL — отвергнут для этапа 1; при росте нагрузки меняется только репозиторий.

6. **Тестовый код `000000` — переменная `AUTH_DEV_OTP_CODE`.** Проверка кода в `core/domain` принимает либо совпадение HMAC, либо `AUTH_DEV_OTP_CODE`, если он задан. Защита в два слоя: (а) при старте API и диспетчеров `NODE_ENV=production` вместе с заданным `AUTH_DEV_OTP_CODE` — ошибка и выход; (б) `.env.example` и `infra/docker-compose.yml` задают его только для локальной разработки. SMS при этом всё равно уходит через `sms-dev` в лог, лимиты действуют как обычно.
   *Альтернатива:* «магический» код внутри `provider/sms-dev` — отвергнут: код проверяет не провайдер, а домен; провайдер только отправляет.

7. **Отправка SMS через outbox.** API в одной транзакции пишет `otp_challenges` и событие `sms-otp-requested` с `payload: { challengeId, phoneEncrypted, codeEncrypted, purpose, locale }` (шифрует `core/repository`). `app/notification-dispatcher`: если код уже истёк или погашен — завершает без отправки, иначе расшифровывает и вызывает `SmsGateway.send`. Успешное событие удаляется. Для восстановления пароля на незарегистрированный номер challenge и событие не создаются, а ответ API тот же.
   *Альтернатива:* прямой вызов SMS-шлюза из API — отвергнут правилом ARCHITECTURE.md; цена — задержка до ~2 с опроса диспетчера.

8. **Порт `SmsGateway`** (`core/domain/ports/sms-gateway.ts`): `{ id; send(phoneE164, text): Promise<void> }`. Реализация — `provider/sms-dev`: пишет `[sms-dev] +992******67: AYON: код 123456` в лог и бросает ошибку при `NODE_ENV=production`. Выбор по `SMS_PROVIDER` в `app/api/src/composition/providers.ts`.

9. **Регистрация — пользователь создаётся только в конце.** `otp/verify` с `purpose=register` для свободного номера возвращает `registrationToken` (30 минут). `POST /v1/auth/register` в одной транзакции блокирует challenge (`FOR UPDATE`), создаёт `users` (роль `client`, argon2id, `terms_accepted_at`), `accounts`, `account_members(owner)`, гасит challenge и открывает сессию. Уникальный индекс `users.phone_hash` не даёт создать второго пользователя; второй запрос получает 409 `phone_registered`, кабинет на 409 вызывает `GET /v1/auth/me` и, если сессия уже открыта, переходит дальше. После регистрации кабинет показывает шаг «Двухфакторная защита» с кнопками «Включить» и «Пропустить».

10. **Паспорт — в аккаунте.** Новая колонка `accounts.identity_document_encrypted` (JSON: серия и номер, кем выдан, дата выдачи, дата рождения), потому что сторона договора — аккаунт. ФИО — в `users.full_name` (для частного лица также `accounts.name`). Чтение паспорта — отдельный метод репозитория с проверкой роли и записью в аудит.

11. **TOTP для всех** (RFC 6238, 30 с, окно ±1 шаг, `otplib`). Новые поля `users`: `totp_enabled_at`, `must_change_password`, `failed_login_count`, `locked_until`, `blocked_at`, `terms_accepted_at`, `password_changed_at` (для строки «Изменён … назад» в F-Profile). Для сотрудника вход без `totp_enabled_at` ведёт на подключение; для клиента — сразу открывает сессию.

12. **Проверка прав в API** (`app/api/src/modules/auth`): глобальный guard читает сессию; декораторы `@Public()`, `@Client()`, `@Staff('accountant', 'admin')`. Аккаунт клиента — из заголовка `X-Account-Id`, если нет и аккаунт один — он; нет членства → 404. Правила ролей — константы в `core/domain`.

13. **Блокировка пользователя** — `users.blocked_at`; `accounts.is_blocked` остаётся про финансы и вход не запрещает.

14. **Статус проверки — в аккаунте, а не в пользователе**, потому что проверяются данные стороны договора. Новые колонки `accounts`: `review_status` (`pending | returned | approved`, по умолчанию `pending`), `review_comment`, `submitted_at`, `reviewed_at`, `reviewed_by` (→ `users.id`). Переходы — чистая функция в `core/domain`: `pending → approved`, `pending → returned` (комментарий 10–1000 символов), `returned → pending` (повторная отправка); любой другой переход — 409. Решение модератора — `UPDATE … WHERE review_status = 'pending'`: если строка не изменилась, второй модератор получает 409 `review_already_decided`.
    *Альтернатива:* отдельная таблица заявок на проверку с историей — я её не выбрал: историю даёт `audit_log`, а очередь — индекс по `(review_status, submitted_at)`.

15. **Запрет заказа — правило домена `canOrder(account)`** (`review_status = 'approved'`) и декоратор `@ApprovedAccount()` в модуле `auth`, который отвечает 403 `account_not_approved`. Маршрутов заказа и оплаты в API ещё нет; `add-phase1-order-flow` вешает декоратор на них. Вход и `GET /v1/auth/me` статус не проверяют, `me` возвращает `reviewStatus` и `reviewComment` для текущего аккаунта.

16. **Роль `moderator`** добавляется в `StaffRole`. Доступ: `moderator` и `admin` — очередь, карточка аккаунта с паспортом (через существующий метод чтения паспорта с аудитом), решения; `moderator` не видит «Сотрудники». Для «Клиенты» модератор получает те же права, что инженер и бухгалтер.

17. **SMS при возврате — через outbox**, как коды: событие `account-review-returned` `{ accountId, phoneEncrypted, locale }` пишется в одной транзакции с решением; `notification-dispatcher` отправляет текст из `core/dictionary` через `SmsGateway`. Номер — подтверждённый номер владельца аккаунта. Комментарий в SMS не попадает: он может быть длинным и содержать персональные данные.

18. **Исправление данных** — `PUT /v1/accounts/current/profile`: те же схемы полей, что `register` (без телефона, пароля и вида аккаунта), разрешено только в статусе `returned`; иначе 409 `profile_locked`. Отправка на проверку — отдельный `POST /v1/accounts/current/submit`, чтобы клиент мог сохранить исправления и проверить их до отправки. Форма получает текущие данные из `GET /v1/accounts/current/profile`. Email проверяется на уникальность так же, как при регистрации.

### Слои нового кода

| Код | Слой |
|---|---|
| `SessionKind`, `OtpPurpose`, `AccountReviewStatus`, роль `moderator`, `OutboxEventKind` `sms-otp-requested` и `account-review-returned`, коды ошибок | `core/types` |
| Тексты экранов и ошибок ru/tg/en | `core/dictionary` |
| Схемы запросов/ответов и `ApiSchemas` | `core/schema` |
| Таблицы `sessions`, `otp_challenges`, новые колонки (включая `accounts.review_*`) | `core/db` + миграция |
| `UsersRepository`, `SessionsRepository`, `OtpRepository`, `ModerationRepository` | `core/repository` |
| Правила кода, тестового кода, интервалов, паролей, сроков сессий, ролей, переходов статуса проверки, `canOrder`; порт `SmsGateway` | `core/domain` |
| `sms-dev` | `provider/sms-dev` |
| Модуль `auth`, guard, контроллеры, проверка `AUTH_DEV_OTP_CODE` при старте | `app/api` |
| Обработчики `sms-otp-requested` и `account-review-returned` | `app/notification-dispatcher` |
| Экраны входа, регистрации, восстановления, «Безопасность»; статус проверки и исправление данных | `app/web` |
| Вход, подключение TOTP, «Сотрудники», «Проверка клиентов» | `app/admin` |
| Первый администратор | `task/seed` |

## API

| Маршрут | Доступ | Ответ / ошибки |
|---|---|---|
| `POST /v1/auth/otp/request` `{ phone, purpose }` | публичный | 202 для корректного номера (для `reset` — и для неизвестного, без отправки); 400 `phone_invalid`; 429 `otp_resend_wait` (`retryAfter`, с); 429 `otp_rate_limited` |
| `POST /v1/auth/otp/verify` `{ phone, purpose, code }` | публичный | 200 `{ registrationToken }` или `{ resetToken }`; 400 `otp_invalid`; 410 `otp_expired`; 409 `phone_registered` (для `register`) |
| `POST /v1/auth/register` `{ registrationToken, kind, fullName, email, password, acceptTerms, person?, company? }` | публичный | 201 + cookie; 400 ошибки полей, `terms_required`, `password_too_short`; 409 `email_taken`, `phone_registered`; 410 `registration_expired` |
| `POST /v1/auth/login` `{ login, password, remember }` | публичный | 200 `{ status: 'logged_in' }` + cookie или `{ status: 'totp', mfaToken }`; 401 `invalid_credentials`; 423 `login_locked`; 403 `user_blocked` |
| `POST /v1/auth/login/totp` `{ mfaToken, code }` | `mfaToken` | 200 + cookie; 401 `totp_invalid`; 423 `login_locked` |
| `POST /v1/auth/password/reset` `{ resetToken, newPassword }` | публичный | 204, все сессии закрыты; 400 `password_too_short`; 410 `reset_expired` |
| `POST /v1/auth/password/change` `{ currentPassword, newPassword }` | клиент | 204, прочие сессии закрыты; 400 `password_wrong`, `password_too_short` |
| `POST /v1/auth/totp/setup` | клиент | 200 `{ otpauthUrl, secret }` (QR рисует кабинет) |
| `POST /v1/auth/totp/confirm` `{ code }` | клиент | 204; 400 `totp_invalid` |
| `POST /v1/auth/totp/disable` `{ code }` | клиент | 204; 400 `totp_invalid` |
| `POST /v1/auth/logout` | любая сессия | 204 |
| `GET /v1/auth/me` | любая сессия | 200 пользователь, роль, аккаунты (с `reviewStatus`, `reviewComment`), `totpEnabled`, `passwordChangedAt`; 401 |
| `GET /v1/accounts/current/profile` | клиент-владелец | 200 данные аккаунта для формы исправления (показ паспорта — в аудит); 404 |
| `PUT /v1/accounts/current/profile` `{ fullName, email, person?, company? }` | клиент | 204; 400 ошибки полей; 409 `email_taken`, `profile_locked` |
| `POST /v1/accounts/current/submit` | клиент | 204, статус `pending`; 409 `profile_locked` |
| `POST /v1/admin/auth/login` `{ email, password }` | публичный | 200 `{ next: 'totp' \| 'enroll' \| 'change_password', mfaToken }`; 401; 423; 403 |
| `POST /v1/admin/auth/password` `{ mfaToken, newPassword }` | `mfaToken` | 200 `{ next }`; 400 `password_too_short`, `password_same` |
| `POST /v1/admin/auth/totp/enroll` `{ mfaToken }` | `mfaToken` | 200 `{ otpauthUrl, secret }` |
| `POST /v1/admin/auth/totp` `{ mfaToken, code }` | `mfaToken` | 200 + cookie; 401 `totp_invalid`; 423 |
| `GET/POST /v1/admin/staff` | `admin` | 200 / 201; 400; 409 `email_taken` |
| `POST /v1/admin/users/:id/reset-password` · `reset-totp` · `block` · `unblock` | `admin` | 204; 404; 409 `last_admin` (сотрудники и клиенты) |
| `GET /v1/admin/clients?q=` | `admin`, `moderator`, `accountant`, `engineer` | 200 (телефон — по слепому индексу); паспорт только для `admin` и `moderator` |
| `GET /v1/admin/reviews` | `admin`, `moderator` | 200 очередь `pending` по `submitted_at` |
| `GET /v1/admin/reviews/:id` | `admin`, `moderator` | 200 данные аккаунта с паспортом (аудит просмотра); 404 |
| `POST /v1/admin/reviews/:id/approve` | `admin`, `moderator` | 204; 404; 409 `review_already_decided` |
| `POST /v1/admin/reviews/:id/return` `{ comment }` | `admin`, `moderator` | 204; 400 `review_comment_required`; 404; 409 `review_already_decided` |

Заказ и оплата для неодобренного аккаунта (в `add-phase1-order-flow`) — 403 `account_not_approved` («Заказ доступен после проверки данных»). Без сессии — 401 `unauthenticated`; без роли — 403 `forbidden` («Недостаточно прав»); чужой аккаунт — 404 `not_found` («Не найдено»).

## Экраны

Все экраны входа и регистрации — в раскладке F-Login/F-Register: слева форма (логотип, заголовок, поля, переключатель языка ru/tg/en), справа карта регионов (`RegionMap`) и подпись.

| Экран | Артборд | Компоненты `@ayon/ui` | Состояния и тексты |
|---|---|---|---|
| Кабинет: «Вход в кабинет» | F-Login | `Field`, `Input`, `Checkbox`, `Button`, `Callout`, `RegionMap` | поле «Электронная почта или телефон», «Пароль», «Забыли пароль?», «Запомнить это устройство», «Войти»; кнопка «Получить код в Telegram» скрыта; загрузка: «Входим…»; ошибки: «Неверный телефон, email или пароль», «Слишком много попыток. Попробуйте через 15 минут», «Вход заблокирован. Обратитесь в поддержку» |
| Кабинет: «Код из приложения» | по образцу F-Login | `Field`, `Input`, `Button` | «Неверный код из приложения» |
| Кабинет: «Создайте аккаунт» — шаг 1, телефон и код | по образцу F-Register | `Field`, `Input`, `Button`, `Callout` | «Получить код», таймер «Отправить код повторно можно через 2:59»; ошибки из spec `phone-verification`; «Этот номер уже зарегистрирован. Войдите или восстановите пароль» |
| Кабинет: «Создайте аккаунт» — шаг 2, данные | F-Register | `SegmentedControl` («Частное лицо» / «Компания»), `Field`, `Input`, `Checkbox`, `Button` | поля F-Register (имя и фамилия, email, телефон — только чтение, пароль, оферта) + для частного лица паспорт и дата рождения, для компании название, ИНН, юридический адрес; «Создать аккаунт»; ошибки полей из spec `client-onboarding`; «Время на регистрацию истекло. Подтвердите номер ещё раз» |
| Кабинет: «Двухфакторная защита» — шаг 3 | по образцу F-Register | `Panel`, `CodeLine` (ключ для ручного ввода), `Input`, `Button` | QR-код, «Включить», «Пропустить»; «Неверный код из приложения» |
| Кабинет: «Восстановление пароля» | по образцу F-Login | `Field`, `Input`, `Button` | телефон → код → новый пароль; «Пароль изменён. Войдите с новым паролем» |
| Кабинет: «Профиль и компания» → «Безопасность» | F-Profile | `Section`, `DataRow`, `StatusPill`, `Dialog`, `Button` | «Двухфакторная защита»: «Включена»/«Выключена», «Настроить»; «Пароль»: «Изменён N назад», «Сменить»; ошибки «Неверный текущий пароль», «Введите код из приложения» |
| Админка: «Вход», «Задайте новый пароль», «Подключите приложение-аутентификатор», «Код из приложения» | нет — по образцу F-Login без карты регионов | `Panel`, `Field`, `Input`, `CodeLine`, `Button`, `Callout` | «Неверный email или пароль», «Слишком много попыток. Попробуйте через 15 минут», «Вход заблокирован. Обратитесь к администратору», «Пароль должен быть не короче 12 символов», «Неверный код из приложения» |
| Админка: «Клиенты» — поиск по телефону, сброс 2FA и блокировка клиента | F-AdminClients | `Table`, `Input`, `StatusPill`, `Dialog`, `Button` | пусто: «Клиенты не найдены»; «Недостаточно прав» |
| Админка: «Сотрудники» | нет — по образцу F-AdminClients | `PageHeader`, `Table`, `StatusPill`, `Dialog`, `Select`, `Button` | пусто: «Сотрудников пока нет»; «Нельзя заблокировать последнего администратора» |
| Кабинет: статус проверки на «Обзоре» | нет — `Callout` над разделами F-Dashboard | `Callout`, `Button` | «На проверке»: «Данные на проверке. Заказ услуг станет доступен после проверки»; «Нужно исправить»: комментарий модератора и кнопка «Исправить данные»; «Проверен» — без плашки |
| Кабинет: «Профиль и компания» → исправление данных | F-Profile | `Section`, `Field`, `Input`, `Button`, `Callout` | поля шага 2 регистрации без телефона и вида аккаунта; «Сохранить», «Отправить на проверку»; ошибки полей из spec `client-onboarding`; «Данные сейчас на проверке, изменить их нельзя» |
| Админка: «Проверка клиентов» — очередь и карточка | нет — по образцу F-AdminClients | `PageHeader`, `Table`, `DataRow`, `Dialog`, `Button`, `Callout` | пусто: «Новых клиентов на проверке нет»; «Одобрить», «Вернуть на исправление» с полем комментария; «Напишите клиенту, что исправить (не короче 10 символов)»; «Решение по этому клиенту уже принято» |

Отличия от артбордов, которые я выбрал сознательно: в F-Register телефон вводится в форме — у нас он подтверждается SMS до формы и в форме только показывается; паспорт, дата рождения и реквизиты компании добавлены в F-Register, их нет на артборде; кнопка Telegram в F-Login скрыта.

## Risks / Trade-offs

- [SMS-оператор не выбран — в production регистрация и восстановление пароля не работают] → `sms-dev` намеренно падает в production; подключение оператора — отдельное изменение до запуска.
- [`AUTH_DEV_OTP_CODE` случайно попадёт в production] → API и диспетчеры не запускаются с ним при `NODE_ENV=production`; тест на это в задачах.
- [Злоумышленник тратит деньги на SMS] → 1 SMS в 3 минуты на номер и 20 в час на IP; позже при необходимости — капча.
- [Утечка `AUTH_OTP_KEY` позволит перебрать 6-значные коды по хешам] → коды живут 5 минут; ключ в менеджере секретов, как `FIELD_*`.
- [Потеря `FIELD_INDEX_KEY` ломает вход по телефону] → вход по email продолжает работать; ключи хранятся по правилам ARCHITECTURE.md.
- [Отсканированный QR перестаёт подходить после повторного открытия экрана подключения] → пока подключение не подтверждено, я отдаю тот же ключ; новый ключ появляется только после сброса или выключения 2FA.
- [Модераторов мало — клиенты ждут одобрения часами и не могут заказать] → очередь показывает время ожидания; сроки проверки — открытый вопрос ниже.
- [Клиент потерял аутентификатор] → сброс администратором после проверки личности поддержкой. Я закрываю при сбросе все сессии пользователя: потерянный телефон мог остаться с открытым кабинетом.

## Migration Plan

1. `pnpm db:generate`: новые колонки `users` (`totp_enabled_at`, `must_change_password`, `failed_login_count`, `locked_until`, `blocked_at`, `terms_accepted_at`, `password_changed_at`), частичный уникальный индекс `users_phone_hash_uq` (`WHERE phone_hash IS NOT NULL`), `accounts.identity_document_encrypted`, `accounts.review_status` (по умолчанию `pending`), `review_comment`, `submitted_at`, `reviewed_at`, `reviewed_by`, индекс `(review_status, submitted_at)`, таблицы `sessions`, `otp_challenges`; значение `moderator` в перечислении ролей. Производственных пользователей ещё нет — перенос данных не нужен; аккаунты в базах разработки после миграции окажутся «На проверке».
2. `pnpm db:migrate`, затем `pnpm db:seed` с `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` — первый администратор с `must_change_password = true`.
3. Откат — релиз целиком; миграция только добавляет колонки и таблицы.

## Open Questions

- **SMS-оператор** (Babilon-M, Tcell, OsonSMS или другой) и имя отправителя. Сейчас: `provider/sms-dev`, в production не запускается.
- **Только номера +992?** Я выбрал только +992; иностранные клиенты пока регистрируются через поддержку.
- **Текст SMS** на ru/tg/en. Сейчас: «AYON: код 123456. Никому его не сообщайте.» на языке интерфейса.
- **Сроки и лимиты**, кроме интервала 3 минуты (код 5 мин, 5 попыток, 20 SMS в час на IP, блокировка входа 15 мин после 5 неудач, сессия клиента 30/90 дней или 12 часов без «Запомнить», сотрудника 1/12 часов) — мои значения по умолчанию, никем не подтверждены.
- **Состав паспортных данных** и нужен ли адрес прописки. Сейчас: без адреса.
- **Ссылки на договор оферты и политику конфиденциальности** — текстов пока нет; сейчас ссылки ведут на заглушки.
- **SMS при возврате на исправление** — текст и нужен ли он на tg/en. Сейчас: «AYON: проверьте данные в личном кабинете.» на языке интерфейса.
- **SMS при одобрении.** Я его не отправляю: клиент узнаёт об одобрении при входе в кабинет.
- **Срок проверки**, который мы обещаем клиенту, и что делать, если он истёк. Сейчас: срока нет, плашка только говорит «на проверке».
- **Изменение данных после одобрения** (новый директор, новый адрес) и нужна ли тогда повторная проверка. Сейчас: после одобрения данные из кабинета не меняются, только через поддержку.
- **Смена вида аккаунта** (частное лицо ↔ компания) при исправлении. Сейчас: нельзя, только новая регистрация.
- **Отклонение навсегда** (например, мошенник). Сейчас: такого статуса нет; модератор возвращает на исправление, администратор может заблокировать клиента.
- **Артборды** шагов регистрации 1 и 3, «Код из приложения», «Восстановление пароля», входа в админку, «Сотрудники», «Проверка клиентов» и плашки статуса проверки — в канве их нет; до появления собираются по образцу F-Login/F-Register/F-AdminClients.
