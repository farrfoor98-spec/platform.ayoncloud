# Tasks

## 1. Основа и данные

- [x] 1.1 `core/types`: `SessionKind`, `OtpPurpose`, событие `sms-otp-requested` в `OutboxEventKind`, коды ошибок входа; проверка — `pnpm --filter @ayon/types build`
- [x] 1.2 `core/db`: таблицы `sessions`, `otp_challenges`; колонки `users` (`totp_enabled_at`, `must_change_password`, `failed_login_count`, `locked_until`, `blocked_at`, `terms_accepted_at`, `password_changed_at`), частичный уникальный индекс `users_phone_hash_uq`, `accounts.identity_document_encrypted`; `pnpm db:generate`, миграция закоммичена; проверка — `pnpm db:migrate` на чистой базе проходит
- [x] 1.3 `core/domain/auth.ts`: нормализация номера +992, правила кода (5 мин, 5 попыток, интервал 3 мин на номер, 20 в час на IP), приём `AUTH_DEV_OTP_CODE`, пароль ≥ 12, сроки сессий (с «Запомнить» 30/90 дней, без — 12 ч, сотрудник 1/12 ч), блокировка входа 5 неудач / 15 мин, возраст 18+, ИНН из 9 цифр, роли маршрутов; проверка — unit-тесты на границы из specs `phone-verification`, `client-auth`, `auth-sessions`
- [x] 1.4 Порт `SmsGateway` и пакет `provider/sms-dev` (лог с замаскированным номером, ошибка при `NODE_ENV=production`); проверка — unit-тест на отказ в production, `pnpm check:boundaries`
- [x] 1.5 `core/repository`: `OtpRepository` (создание с гашением прежних, проверка по HMAC или тестовому коду, попытки, интервал и лимит по IP, `registrationToken`/`resetToken`); проверка — интеграционный тест на Postgres: старый код после повторной отправки отклоняется, повтор раньше 3 мин отклоняется, `000000` принимается только с `AUTH_DEV_OTP_CODE`
- [x] 1.6 `core/repository`: `SessionsRepository` (создание по хешу токена, поиск, продление не чаще 5 мин, отзыв одной, всех и всех кроме текущей); проверка — интеграционный тест: отозванный и просроченный токен не находится
- [x] 1.7 `core/repository`: `UsersRepository` — поиск по телефону (слепой индекс) и email, регистрация пользователя + аккаунта + `owner` в одной транзакции, шифрование телефона, паспорта и секрета TOTP, argon2id, счётчик неудач, смена и сброс пароля, включение/выключение/сброс TOTP с аудитом, блокировка, защита последнего администратора, чтение паспорта с проверкой роли и аудитом; проверка — интеграционные тесты, в базе нет открытых телефонов, паспортов и секретов
- [x] 1.8 `core/dictionary`: тексты экранов и все тексты ошибок из specs на ru/tg/en; проверка — `pnpm --filter @ayon/dictionary build` (тип не даст пропустить перевод)
- [x] 1.9 `task/seed`: первый администратор из `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` с `must_change_password`, повторный запуск безопасен; проверка — двойной `pnpm db:seed` создаёт одного администратора

## 2. API

- [x] 2.1 `core/schema` + `core/sdk`: схемы и `ApiSchemas` по таблице «API» в design.md, `credentials: 'include'` и `X-Requested-With`; проверка — `pnpm build` для `schema` и `sdk`
- [x] 2.2 `app/api/modules/auth`: глобальный guard (cookie или Bearer, 401/403/404), `@Public()`, `@Client()`, `@Staff(...)`, `X-Account-Id`, проверка `X-Requested-With`; отказ старта при `NODE_ENV=production` и заданном `AUTH_DEV_OTP_CODE` (то же в диспетчерах); проверка — e2e «Authentication required», «Role-based access», «Account membership» и тест отказа старта
- [x] 2.3 `otp/request` и `otp/verify` для `register` и `reset`: challenge и событие `sms-otp-requested` в одной транзакции, одинаковый ответ на неизвестный номер при `reset`; проверка — e2e-сценарии spec `phone-verification`, включая `000000` в разработке
- [x] 2.4 `register`: частное лицо и компания, пароль, оферта, cookie сессии, 409 при повторе; проверка — e2e-сценарии spec `client-onboarding`, включая двойную отправку
- [x] 2.5 `login`, `login/totp`, `logout`, `me` с «Запомнить это устройство»; вход по телефону и email; блокировка после 5 неудач; проверка — e2e-сценарии «Client login with password», «Client login lockout», «Client two-factor login», «Logout», «Client session lifetime»
- [x] 2.6 `password/reset`, `password/change`, `totp/setup`, `totp/confirm`, `totp/disable` для клиента; проверка — e2e-сценарии «Password reset by SMS», «Password change», «Client manages two-factor protection»
- [x] 2.7 Вход сотрудника: `admin/auth/login`, `password`, `totp/enroll`, `totp`, аудит каждой попытки; проверка — e2e-сценарии spec `staff-auth` (вход, первый вход, блокировка)
- [x] 2.8 `admin/staff`, `admin/users/:id/{reset-password,reset-totp,block,unblock}` с отзывом сессий, `admin/clients?q=` без паспорта для не-администраторов; проверка — e2e «Last administrator», «Block staff», «Lost authenticator», «Engineer opens client card»
- [x] 2.9 `app/notification-dispatcher`: обработчик `sms-otp-requested` — пропуск истёкшего или погашенного кода, расшифровка, `SmsGateway.send`; `SMS_PROVIDER` в `composition/providers.ts`; проверка — тест: истёкший код не отправляется, событие удаляется после отправки
- [x] 2.10 Документация: `SMS_PROVIDER`, `AUTH_OTP_KEY`, `AUTH_DEV_OTP_CODE` (только локально, `000000`), `SEED_ADMIN_*` в README.md и `.env.example`; сценарий входа и регистрации в ARCHITECTURE.md; проверка — переменные `.env.example` совпадают с README

## 3. Экраны

- [x] 3.1 `app/web`: «Вход в кабинет» по F-Login (без кнопки Telegram) и «Код из приложения»; защита страниц кабинета (редирект на вход при 401); проверка — ручной прогон: вход по телефону и по email, «Неверный телефон, email или пароль», вход с 2FA
- [x] 3.2 `app/web`: «Создайте аккаунт» шаг 1 (телефон, код, таймер 3 мин) и шаг 2 по F-Register (частное лицо / компания, пароль, оферта); проверка — ручной прогон обеих регистраций с кодом `000000`
- [x] 3.3 `app/web`: шаг 3 «Двухфакторная защита» (QR, «Включить», «Пропустить») и «Восстановление пароля»; проверка — ручной прогон с Google Authenticator: включение, пропуск, восстановление пароля с кодом `000000`
- [x] 3.4 `app/web`: «Профиль и компания» → «Безопасность» по F-Profile — статус 2FA, «Настроить», выключение по коду, «Сменить» пароль, «Изменён N назад»; проверка — ручной прогон включения, выключения и смены пароля
- [x] 3.5 `app/admin`: «Вход», «Задайте новый пароль», «Подключите приложение-аутентификатор», «Код из приложения»; защита страниц админки; проверка — ручной прогон первого входа администратора из seed
- [x] 3.6 `app/admin`: «Сотрудники» (создание, сброс пароля и TOTP, блокировка) и в «Клиенты» по F-AdminClients — поиск по телефону, сброс 2FA и блокировка клиента; пункты меню по роли; проверка — ручной прогон: инженер не видит «Сотрудники», последнего администратора заблокировать нельзя

## 4. Проверка

- [x] 4.1 `pnpm check` проходит (границы слоёв, пути, типы, OpenSpec)
- [x] 4.2 Прогнать сценарии всех пяти specs (`phone-verification`, `client-onboarding`, `client-auth`, `staff-auth`, `auth-sessions`) — автотестами или вручную — и отметить непокрытые
  - Автотесты: `domain` (правила), `repository` (Postgres), `api` e2e (HTTP) и `notification-dispatcher` (SMS). Экраны — ручной прогон в браузере с кодом `000000`; коды 2FA я брал из otplib с тем же ключом, а не из Google Authenticator.
  - Не покрыты end-to-end, потому что маршрутов ещё нет в API: «Anonymous order», «Public regions», «Engineer confirms payment», «Another client's server». Правило доступа для них проверено в `domain` (`canAccess`), чужой аккаунт — на `/v1/accounts/:id/identity` и `X-Account-Id`.
  - «Idle client», «End of shift», «Active client on remembered device» проверены только на правилах сроков в `domain`, без ожидания по часам через HTTP.
  - «Last administrator» вручную в админке не воспроизводился (в базе разработки два администратора) — покрыт e2e.
- [x] 4.3 Проверка секретов: после прогона в таблицах, журналах (кроме лога `sms-dev` в разработке) и outbox нет открытых кодов, токенов, паролей, телефонов, паспортов и секретов TOTP
- [x] 4.4 Запуск API с `NODE_ENV=production` и `AUTH_DEV_OTP_CODE=000000` завершается ошибкой
- [x] 4.5 Сброс второго фактора администратором закрывает все сессии пользователя (клиента и сотрудника); проверка — e2e «Lost authenticator» и «Reset TOTP»

## 5. Модерация аккаунтов

- [x] 5.1 `core/types` + `core/dictionary`: `AccountReviewStatus` (`pending | returned | approved`), роль `moderator` в `StaffRole`, событие `account-review-returned`, коды `account_not_approved`, `review_already_decided`, `review_comment_required`, `profile_locked`; подписи статусов, роли, плашек, экрана «Проверка клиентов» и текста SMS на ru/tg/en; проверка — `pnpm --filter @ayon/types build`, `pnpm --filter @ayon/dictionary build`
- [x] 5.2 `core/db`: `accounts.review_status` (по умолчанию `pending`), `review_comment`, `submitted_at`, `reviewed_at`, `reviewed_by`, индекс `(review_status, submitted_at)`, `moderator` в перечислении ролей; `pnpm db:generate`, миграция закоммичена; проверка — `pnpm db:migrate` на чистой базе и на базе разработки проходит
- [x] 5.3 `core/domain`: переходы статуса проверки (`pending → approved | returned`, `returned → pending`), комментарий 10–1000 символов, `canOrder`, роли маршрутов `/v1/admin/reviews*` (`admin`, `moderator`); проверка — unit-тесты на все переходы и запрещённые переходы
- [x] 5.4 `core/repository`: `ModerationRepository` — очередь по `submitted_at`, решение `UPDATE … WHERE review_status = 'pending'` с аудитом и событием `account-review-returned` в одной транзакции, исправление данных (шифрование паспорта, уникальность email) только в `returned`, повторная отправка с аудитом; регистрация ставит `pending` и `submitted_at`; паспорт доступен `moderator`; проверка — интеграционные тесты: второе решение не проходит, исправление в `pending` отклоняется, в базе нет открытого паспорта
- [x] 5.5 `core/schema` + `core/sdk` + `app/api`: `reviewStatus`/`reviewComment` в `me`, `PUT /v1/accounts/current/profile`, `POST /v1/accounts/current/submit`, `/v1/admin/reviews*`, декоратор `@ApprovedAccount()` (403 `account_not_approved`); `moderator` в `admin/staff` и `admin/clients`; проверка — e2e-сценарии spec `account-moderation`, «Admin creates moderator»; «Pending client tries to order» — на тестовом маршруте с `@ApprovedAccount()`, пока маршрутов заказа нет
- [x] 5.6 `app/notification-dispatcher`: обработчик `account-review-returned` — расшифровка номера, текст из словаря, `SmsGateway.send`; проверка — тест: SMS уходит на номер владельца, комментарий в текст не попадает
- [x] 5.7 `app/web`: плашка статуса проверки на «Обзоре» (на проверке / нужно исправить с комментарием / ничего), исправление данных и «Отправить на проверку» в «Профиль и компания»; проверка — ручной прогон: регистрация → плашка «на проверке» → возврат модератором → исправление → повторная отправка
- [x] 5.8 `app/admin`: «Проверка клиентов» — очередь, карточка с данными и паспортом, «Одобрить», «Вернуть на исправление» с комментарием; пункт меню для `moderator` и `admin`; роль «Модератор» в «Сотрудники»; проверка — ручной прогон модератором: одобрение и возврат, инженер не видит пункт меню
- [x] 5.9 Документация: модерация в сценарии регистрации ARCHITECTURE.md, роль `moderator` в README.md; `pnpm check` проходит; сценарии spec `account-moderation` прогнаны, непокрытые отмечены
  - Автотесты: `domain` (переходы, комментарий, `canOrder`, роли), `repository` (`moderation.db.test.js`: очередь, одно решение из двух одновременных, SMS-событие без открытого номера и без комментария, исправление только в `returned`), `api` e2e (`moderation.e2e.test.js`: все сценарии spec `account-moderation` и «Admin creates moderator»), `notification-dispatcher` (SMS без комментария).
  - Вручную в браузере: регистрация компании → плашка «на проверке» → модератор возвращает (пустой комментарий отклонён) → плашка с комментарием → ИНН «12345» отклонён → исправление и повторная отправка → одобрение → плашки нет; SMS из `sms-dev` в логе диспетчера.
  - «Pending client tries to order» и «Approved client orders» проверены на пробном маршруте с `@Client() @ApprovedAccount()`: настоящих маршрутов заказа ещё нет.

## Workflow follow-up

- `add-phase1-order-flow`: повесить `@ApprovedAccount()` на создание заказа и оплату.
- Выбрать SMS-оператора и подключить его отдельным изменением до запуска в production.
- После слияния — `/openspec-archive-change add-auth`.
