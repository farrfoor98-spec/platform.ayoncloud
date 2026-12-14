# Design

## Context

Что уже есть в коде:

- `users`: `email` (в нижнем регистре, уникален), `fullName`, `locale` (ru, tg, en). `accounts`: `kind`, `name`, `taxId`, `legalAddress`, `bankDetailsEncrypted`, `identityDocumentEncrypted`, `reviewStatus`. `account_members` с ролями `owner`, `member`, `billing`. Таблица `ssh_keys` (`accountId`, `name`, `publicKey`) есть, но код её нигде не читает и не пишет.
- Смена пароля: `POST /v1/auth/password/change`, `AuthService.changePassword` — проверяет текущий пароль и закрывает остальные сессии. Неудачи в блокировке входа не учитываются.
- Исправление данных после возврата: `GET/PUT /v1/accounts/current/profile` и `POST /v1/accounts/current/submit`. Правила в `core/domain/src/moderation/moderation.rules.ts` (`canEditProfile` — только `returned`). Тело `AccountProfileBody` сейчас меняет и email.
- `AuthGuard` берёт аккаунт из `X-Account-Id` и проверяет членство (чужой → 404). Без заголовка берётся единственный аккаунт, иначе `null`. SDK уже умеет `accountId: () => string`, но кабинет его не передаёт и везде берёт `me.accounts[0]`.
- При оформлении заказа в `invoices.billing_snapshot` копируются `kind`, `name`, `taxId`, `legalAddress` (`orders.repository.ts`). PDF строится из снимка, так что требование «Issued invoices keep details» уже выполнено. Здесь нужен только тест.
- Уведомления (`add-notifications`): обработчик события возвращает `MessageSpec[]`. В журнале `notification_log` стоит уникальный индекс `(event_id, channel, recipient)`, а `recipient` имеет вид `user:<uuid>`.
- Экран «Профиль и компания» (`app/web/app/(cabinet)/profile/page.tsx`) уже показывает личные данные, 2FA и смену пароля. `AccountSwitcher` в `AppShell` показывает только имя пользователя.

## Goals / Non-Goals

**Goals:**
- Изменения профиля идут через существующие слои: правила — в `core/domain`, шифрование и запросы — в `core/repository`.
- Один путь изменения проверенных данных: модерация остаётся единственным местом, где решают о данных из регистрации.
- Ссылка смены почты одноразовая, и её секрет не попадает в outbox и журналы.

**Non-Goals:**
- Экран реквизитов в админке: в этом изменении сотрудники реквизиты не видят. Ограничение доступа задаётся на будущее.
- Подстановка SSH-ключа в заказ (`orders.config.sshKeyId` уже есть) и его установка на сервер.
- Язык интерфейса кабинета: `LOCALE` в web по-прежнему `ru`.

## Decisions

### 1. Смена почты — своя таблица `email_changes`, а не общая таблица токенов

Таблицы `auth_tokens`, о которой говорила первая версия спеки, в схеме нет. Я выбрал отдельную таблицу `core/db/src/schema/auth.ts` → `email_changes`:

| Колонка | Смысл |
| -- | -- |
| `id`, `user_id` | |
| `old_email`, `new_email` | в нижнем регистре; email у нас не шифруется — так же, как `users.email` |
| `token_hash` | SHA-256 от токена из ссылки — по нему ищем при подтверждении |
| `token_encrypted` | тот же токен через `lib/field-crypto` — нужен диспетчеру, чтобы собрать ссылку |
| `expires_at` | `created_at + 24 ч` |
| `confirmed_at`, `cancelled_at` | |
| `created_at` | |

Новый запрос ставит `cancelled_at` всем открытым запросам пользователя в той же транзакции. Подтверждение в одной транзакции: `SELECT … FOR UPDATE` строки, проверка срока и статуса, повторная проверка занятости адреса, `UPDATE users SET email`, `confirmed_at`, событие `email-changed`. Уникальный индекс `users.email` — последняя защита от гонки: при нарушении отвечаем `email_taken`.

Почему не токен в outbox: payload события хранится открыто и висит в dead letter. В событии только `emailChangeId`. Токен диспетчер расшифровывает через репозиторий при сборке письма. Другие варианты: общая `auth_tokens` с `purpose` — лишняя абстракция ради одного вида; подписанная ссылка (HMAC без строки в базе) — её нельзя отозвать новым запросом.

Ссылка: `${APP_URL}/profile/email/confirm?token=…`. Требование `add-notifications` «No secrets in messages» запрещает коды подтверждения в письмах. Ссылка подтверждения почты — единственное исключение: без неё подтвердить адрес нельзя. Действует 24 часа и один раз. Это нужно дописать в спеку `notifications`, когда `add-notifications` уйдёт в архив (Open Questions).

### 2. События outbox и письма

| Событие | aggregateId | payload | Письма |
| -- | -- | -- | -- |
| `email-change-requested` | `email_changes.id` | — | на новый адрес — «Подтвердите новую почту» с кнопкой «Подтвердить почту»; на старый — «Запрошена смена почты»: новый адрес скрыт до `r***@pamir-trade.tj`, текст «Если это были не вы, смените пароль» |
| `email-changed` | `email_changes.id` | — | на старый адрес — «Почта аккаунта изменена» |

Оба письма первого события идут одному пользователю, а журнал пускает одно сообщение на `(событие, канал, получатель)`. Поэтому у письма на новый адрес получатель `user:<uuid>:new-email`, у письма на старый — `user:<uuid>`. Формат `user:${string}` это допускает, и в журнале по-прежнему нет адресов.

Язык писем — `users.locale` на момент обработки. Код: `core/types/src/outbox/outbox.types.ts` (виды), `app/notification-dispatcher/src/handlers/email-change.handler.ts`, `src/templates/email-change.template.ts`, тексты — `core/dictionary/src/notifications/notifications.texts.ts`. Данные для обработчика — новый метод `NotificationsRepository.emailChange(id)`: старый и новый адрес, расшифрованный токен, язык. Для расшифровки репозиторий получает `FieldCrypto` вторым, необязательным аргументом конструктора; диспетчер передаёт его из `FIELD_CRYPTO` приложения API.

### 3. Изменение проверенных данных

В `moderation.rules.ts`:
- `canEditProfile(status)` → `returned | approved`;
- новое правило `afterProfileEdit(status, changed)`: для `approved` с изменениями → `pending`; для `returned` статус не меняется до «Отправить на проверку»; без изменений → без изменений.

Для `approved` сохранение и переход в `pending` (`submitted_at = now()`, пустой `review_comment`) идут одной транзакцией в `ModerationRepository.updateProfile`. Так аккаунт снова попадает в очередь по времени изменения. Подтверждение «Данные уйдут на проверку…» — диалог в web; API его не требует.

Email убираю из `AccountProfileBody`: смена почты идёт только через решение 1. ФИО владельца аккаунта частного лица — данные паспорта, поэтому `PATCH /v1/profile` с новым ФИО для такого пользователя переводит его проверенный аккаунт частного лица в `pending` тем же правилом.

### 4. Банковские реквизиты — JSON в `bank_details_encrypted`

`{ bankName, bic, account, corrAccount? }` — весь JSON шифруется `lib/field-crypto`. Схема zod — `core/schema/src/accounts/accounts.schemas.ts` (`BankDetails`): строки, обрезанные, до 100 символов, `bankName`, `bic` и `account` непустые. Формат БИК и счёта пока не проверяю (Open Questions). Читать и писать — только `AccountsRepository` (`core/repository/src/accounts/`). Это ловит `pnpm check:boundaries`. Реквизиты отдаются только в `GET /v1/accounts/:id`, в список аккаунтов и в `me` не входят.

### 5. SSH-ключи — `sshpk` в `core/domain`

`core/domain/src/accounts/ssh-key.rules.ts` → `parseSshPublicKey(text)`:
- текст содержит `PRIVATE KEY-----` → `ssh_key_private`;
- `sshpk.parseKey(text, 'ssh')` не разобрал → `ssh_key_invalid`;
- тип не `ed25519`, `ecdsa`, `rsa` → `ssh_key_invalid`;
- RSA короче 2048 бит → `ssh_key_weak`;
- иначе → `{ type, bits, fingerprint: 'SHA256:…', normalized }`, где `normalized` — `тип base64` без комментария.

В базе: `ssh_keys.fingerprint` + уникальный индекс `(account_id, fingerprint)`. Колонку я оставил nullable: по правилам миграций колонки только добавляются, а not null без значения по умолчанию сломает базу, где строки уже есть. Все новые ключи пишутся с отпечатком, а Postgres не считает два null дубликатами. Повтор ловим индексом (`ssh_key_duplicate` с названием существующего ключа в `details`), лимит 50 — `count` в той же транзакции. Комментарий из ключа не храню: название даёт клиент.

Другие варианты: свой разбор base64 и длины модуля — легко ошибиться на ECDSA. `ssh-keygen -lf` в процессе — внешний бинарник в API. `sshpk` — чистый JS, без нативных зависимостей.

### 6. Переключатель аккаунта

Выбранный аккаунт хранится в `localStorage` (`ayon.account`). `createAyonClient({ accountId })` в `app/web/app/_lib/api.ts` подставляет его в `X-Account-Id` каждого запроса. Если сохранённого id нет среди `me.accounts`, берётся первый аккаунт. При переключении кабинет перезагружает данные текущей страницы. Сервер, как и раньше, проверяет членство в `AuthGuard`.

Почему не cookie `ayon_account`, как в первой версии спеки: все запросы кабинета идут из браузера, а API на другом домене cookie сайта не видит. Всё равно пришлось бы читать его в JS и класть в заголовок. `localStorage` проще, и cookie не уходит лишний раз на сервер Next.

`me.accounts[0]` в `profile/page.tsx`, `(cabinet)/page.tsx` и `_lib/review.tsx` заменяю на выбранный аккаунт из контекста `_lib/account.tsx`.

### 7. Блокировка при смене пароля

`AuthService.verifyCurrentPassword` до проверки пароля смотрит `isLoginLocked` (→ 423 `login_locked`, тот же код, что при входе). При неверном пароле засчитывает неудачную попытку тем же методом, что при входе; пятая неудача сразу отвечает 423. При успехе сбрасывает счётчик. Его вызывают `changePassword` и `POST /v1/profile/email`.

### 8. Слои и файлы

| Код | Слой и файл |
| -- | -- |
| Таблица `email_changes`, `ssh_keys.fingerprint` | `core/db/src/schema/auth.ts`, `accounts.ts` + миграция `pnpm db:generate` |
| Коды ошибок | `core/types/src/accounts/accounts.errors.ts` (новая область `accounts`) |
| Тексты ошибок и экранов ru/tg/en | `core/dictionary/src/accounts/accounts.errors.ts`, `accounts.texts.ts` |
| Правила ключа, реквизитов | `core/domain/src/accounts/ssh-key.rules.ts`, `accounts.rules.ts` |
| Правило перехода при изменении | `core/domain/src/moderation/moderation.rules.ts` |
| Схемы и маршруты | `core/schema/src/accounts/accounts.schemas.ts`, `accounts.routes.ts`; `profile` — там же, в области `accounts` |
| Данные | `core/repository/src/accounts/accounts.repository.ts`, `ssh-keys.repository.ts`, `email-changes.repository.ts` + `accounts.types.ts` |
| API | `app/api/src/modules/accounts/accounts.controller.ts`, `profile.controller.ts`, `ssh-keys.controller.ts`, `accounts.service.ts`, `accounts.module.ts` |
| Письма | `app/notification-dispatcher/src/handlers/email-change.handler.ts`, `src/templates/email-change.template.ts` |
| Экраны | `app/web/app/(cabinet)/profile/*`, `app/web/app/profile/email/confirm/page.tsx` (вне `(cabinet)` — открывается без входа), `app/web/app/_lib/account.tsx` |

### API

| Маршрут | Доступ | Назначение | Ошибки |
| -- | -- | -- | -- |
| `GET /v1/profile` | клиент | ФИО, email, телефон, язык, ожидающая смена почты (адрес и срок) | 401 |
| `PATCH /v1/profile` `{ fullName?, locale? }` | клиент | личные данные | 400 `field_required` |
| `POST /v1/profile/email` `{ newEmail, password }` | клиент | запрос смены почты | 400 `email_invalid`, `email_same`, `password_wrong`; 409 `email_taken`; 423 `login_locked` |
| `POST /v1/profile/email/confirm` `{ token }` | публичный | подтверждение | 400 `email_change_expired`; 409 `email_taken` |
| `POST /v1/auth/password/change` | клиент | есть; + блокировка | + 423 `login_locked` |
| `GET /v1/accounts` | клиент | аккаунты пользователя: id, вид, название, статус проверки | — |
| `POST /v1/accounts` `{ name, taxId, legalAddress }` | клиент | новая компания, `pending`, владелец — пользователь | 400 `field_required`, `tax_id_invalid` |
| `GET /v1/accounts/:id` | участник | данные и банковские реквизиты | 404 `not_found` |
| `PATCH /v1/accounts/:id` `{ name?, taxId?, legalAddress?, bank? }` | участник | реквизиты; название, ИНН и адрес — по решению 3 | 400 поля; 404; 409 `profile_locked` |
| `GET /v1/ssh-keys` | клиент, аккаунт из `X-Account-Id` | ключи аккаунта | — |
| `POST /v1/ssh-keys` `{ name, publicKey }` | то же | добавить | 400 `field_required`, `ssh_key_private`, `ssh_key_invalid`, `ssh_key_weak`; 409 `ssh_key_duplicate`, `ssh_key_limit` |
| `DELETE /v1/ssh-keys/:id` | то же | удалить | 404 `not_found` |

Маршруты `/v1/accounts/current/profile` и `/submit` остаются: ими пользуется форма исправления данных.

### Экраны

| Экран | Макет | Компоненты | Состояния |
| -- | -- | -- | -- |
| «Профиль и компания» → «Личные данные» | `F-Profile` | `Section`, `Field`, `Input`, `SegmentedControl` «Русский / Тоҷикӣ / English», `DataRow` телефона и почты, `Button` «Сохранить изменения» | сохранение — `Button loading`; успех — `Callout tone=ok` «Изменения сохранены»; ошибки — под полями; ожидает подтверждения — `Callout` «Ждём подтверждения {email} до {время}» |
| «Профиль и компания» → «Компания» | `F-Profile` | `Section`, `Field` названия, ИНН, адреса, банка, БИК, счетов; `ReviewBadge` | «На проверке» — поля только для чтения с текстом «Данные сейчас на проверке, изменить их нельзя»; «Проверен» и изменены название, ИНН или адрес — `Dialog` «Данные уйдут на проверку. Заказ новых услуг будет недоступен до проверки» с кнопками «Отправить» и «Отмена»; аккаунт частного лица — раздела нет |
| «Профиль и компания» → «Безопасность» | `F-Profile` | как сейчас + `DataRow` «SSH-ключи» с кнопкой «Управлять» | 2FA — как сейчас, до `add-2fa` |
| Смена почты | макета нет — `Dialog` | `Field` нового адреса и текущего пароля | после отправки — «Мы отправили ссылку на {email}. Пока вы её не откроете, действует прежний адрес» |
| Подтверждение почты | макета нет — страница в `AuthFrame` | `Callout` | загрузка — текст «Проверяем ссылку…»; успех — «Почта изменена. Входите с новым адресом» и кнопка «В кабинет»; ошибка — текст ошибки |
| Смена пароля | `Dialog` (есть) | три `Field` | без изменений, плюс текст блокировки |
| SSH-ключи | макета нет — `Dialog` из `F-Profile` | список карточек (название, отпечаток в `CodeLine`, дата добавления, «Удалить»): окно диалога узкое при любой ширине, таблица в нём не помещается; `Field` названия, `Textarea` ключа, `Button` «Добавить ключ» | пусто — «Ключей пока нет»; удаление — подтверждение «Удалить ключ «{name}»? С уже созданных серверов он не удалится» прямо в карточке, без второго окна |
| Переключатель аккаунта | `F-Profile`, сайдбар | `AccountSwitcher` + новый `Menu` в `core/ui/src/components/overlay.tsx` (Radix Dropdown Menu, как `Dialog` на Radix; немодальное, чтобы пункт «Добавить компанию» открывал `Dialog` без блокировки страницы): аккаунты со `ReviewBadge`, «Добавить компанию»; `Menu` — в витрину `/ui-kit` | один аккаунт — в меню только «Добавить компанию» |
| Добавить компанию | макета нет — `Dialog` | `Field` названия, ИНН, адреса | после создания — переключение на новую компанию и баннер «Данные на проверке…» |

Ширина 360 px: формы профиля в одну колонку, ключи — те же карточки, горизонтальной прокрутки нет.

## Risks / Trade-offs

- [Клиент ошибся в реквизитах и уже получил счёт] → счёт не меняется (снимок). Исправление — аннулировать и выставить новый через бухгалтерию, не в этом изменении.
- [Проверенная компания меняет название и не может заказать, пока модератор не посмотрит] → предупреждаем диалогом до сохранения; банковские реквизиты меняются без проверки, потому что их не проверяют при регистрации.
- [Злоумышленник с паролем меняет почту] → нужен пароль, неудачи ведут к блокировке, старый адрес получает уведомление о запросе и о смене. Отменить смену со старого адреса нельзя — это задача `add-2fa` и поддержки.
- [Письмо на новый адрес не дошло] → старый адрес продолжает работать; клиент запрашивает ещё раз, прежняя ссылка отменяется.
- [Токен ссылки лежит в базе в обратимом виде] → только через `field-crypto` тем же ключом, что телефоны; подтверждение ищет по хешу.

## Migration Plan

1. Миграция: `email_changes`, `ssh_keys.fingerprint` (nullable) + индекс. Строк в `ssh_keys` нет, данные не переносятся.
2. Выкладка api, диспетчера уведомлений и web вместе. Старый web без `X-Account-Id` продолжает работать у клиентов с одним аккаунтом.
3. Откат: предыдущая версия приложений; новые колонки и таблица ей не мешают.

## Open Questions

- Формат ИНН Таджикистана: сейчас проверяю 9 цифр без контрольной цифры — как при регистрации. Если алгоритм подтвердят, проверка добавится в `isValidTaxId`, спека не меняется.
- Формат БИК и расчётного счёта банков Таджикистана: сейчас проверяю только, что поля непустые и не длиннее 100 символов.
- Исключение для ссылки подтверждения в требовании `notifications` «No secrets in messages»: дописать, когда `add-notifications` уйдёт в архив.
