# Design

## Context

Мотивация — proposal.md. Что есть в коде сейчас:

- **Outbox** (`core/repository/src/outbox/outbox.repository.ts`): `claim` арендует события по видам (`FOR UPDATE SKIP LOCKED`, аренда 60 с, `attempts + 1`), `complete` удаляет событие, `fail` ставит повтор через 15 с·2ⁿ (не больше 6 ч) и `dead_at` после 8 попыток. Каждое событие забирает **один** процесс: после `complete` строки нет.
- **notification-dispatcher** забирает `service-provisioned`, `invoice-created`, `invoice-overdue`, `sms-otp-requested`, `account-review-returned`. SMS отправляются через порт `SmsGateway` (провайдер `sms-dev`), остальное пишется в лог.
- **provisioning-dispatcher** забирает `provisioning-task-created` и вызывает `ProvisioningService.runTask`. Ручной провайдер возвращает `waiting_human`, после чего задача стоит в очереди со сроком `dueAt` (2 ч от оплаты).
- Источники событий: `invoice-created` (`orders.repository`), `order-paid` (`billing.repository`), `provisioning-task-created` (`orders.repository`), `service-provisioned` (`provisioning.service`), `region-status-changed` (`regions.repository`). `invoice-overdue` и `service-provisioning-failed` объявлены в `OutboxEventKind`, но их никто не ставит.
- Получатели: `users.email` (не зашифрован, уникален), `users.locale` (ru | tg | en); владелец аккаунта — `account_members.role = 'owner'`. Вход клиента — по телефону/email и паролю, восстановление — по SMS (`phone-verification`), поэтому писем «подтвердите почту» и «восстановление пароля» нет.
- В `.env.example` уже есть `TELEGRAM_BOT_TOKEN`, `TELEGRAM_STAFF_CHAT_ID`, `SMTP_URL`, `APP_URL`, `ADMIN_URL`. Бот `@cloudayon_bot` создан, его токен лежит в локальном `.env`.

## Goals / Non-Goals

**Goals:**
- Ни одного дубля и ни одной тихой потери: каждая неудача либо повторяется, либо видна сотрудникам.
- Обработчик «кому и что» тестируется без сети и без базы.
- Этап 2 не трогает этот код: каналы — порты с провайдерами, сообщение инженеру зависит от исхода провайдера (`waiting_human`), а не от вида провайдера.

**Non-Goals:**
- Отдельные чаты для инженеров и бухгалтерии, личные сообщения сотрудникам.
- Отслеживание доставки и прочтения писем (bounce-обработка по входящей почте).
- Перевод SMS на общий журнал отправок: SMS-коды остаются как есть.

## Decisions

### 1. Свои события для уведомлений, а не общие с выдачей

`provisioning-task-created` уже забирает и удаляет provisioning-dispatcher. Я выбрал не делить одно событие между двумя процессами, а ставить отдельные события:

- `provisioning-task-waiting` — ставит `ProvisioningService.runTask` в той же транзакции, где задача переходит в `waiting_human` (сейчас это одиночный `UPDATE` — оборачиваю в транзакцию). Ставится только при переходе из другого состояния, повтор `runTask` второго события не даёт.
- `provisioning-task-overdue` и `invoice-overdue` — ставит периодическая проверка (решение 6).
- `outbox-event-dead` — ставит `OutboxRepository.fail` в той же транзакции, где проставляет `dead_at` (решение 7).

Отвергнутые варианты: подписка нескольких потребителей на одно событие (нужна таблица «кто обработал» и перепись `claim` для обоих диспетчеров); уведомление прямо из provisioning-dispatcher (сеть в процессе выдачи и вторая копия логики доставки).

`order-paid` сейчас никто не забирает — его забирает notification-dispatcher. `region-status-changed` тоже никто не забирает, и строки в outbox копятся: notification-dispatcher забирает его и завершает без сообщений (в таблице событий нет строки).

### 2. Журнал отправок для «не более одного раза»

Таблица `notification_log` (`core/db/src/schema/notifications.ts`):

| Колонка | Смысл |
| -- | -- |
| `event_id` | id события outbox |
| `event_kind` | вид события — для экрана неотправленных |
| `channel` | `email` \| `staff_chat` |
| `recipient` | `user:<uuid>` или `staff` — не email (требование «Personal data in the delivery log») |
| `status` | `sending` \| `sent` \| `failed` |
| `provider_message_id` | id письма SMTP или `message_id` Telegram |
| `error` | последняя ошибка, до 2000 символов |
| `sent_at`, `created_at`, `updated_at` | |

Уникальный ключ — `(event_id, channel, recipient)`. Перед отправкой — `INSERT … ON CONFLICT DO NOTHING` со статусом `sending`; если строка уже `sent`, сообщение пропускается. После успеха — `sent` и `provider_message_id`, после ошибки — `failed` и `error`. Событие завершается (`complete`) только когда все сообщения `sent`.

Строки журнала живут дольше события outbox (событие удаляется), поэтому повтор после ручного «Отправить снова» видит, что уже ушло. Чистка журнала — Open Questions.

*Риск:* остановка между отправкой и записью `sent` даст один повтор этого сообщения. Для SMTP это редкий дубль, я его принимаю; полностью его не исключить без поддержки идемпотентности на стороне почтового сервера.

### 3. Обработчик возвращает сообщения, но не отправляет

`app/notification-dispatcher/src/handlers/<событие>.handler.ts` — функция `(event, deps) → Message[]`, где `Message = { channel, recipient, template, data }`. `deps` — чтение из репозиториев (получатели, номер счёта, сумма, имя сервера). Общий цикл (`src/dispatch/dispatch.loop.ts`) берёт сообщения, сверяет с журналом, рендерит шаблон и отправляет через порт. Так unit-тест обработчика проверяет получателей, шаблон и отсутствие секретов в `data` без сети.

`data` содержит только то, что нужно шаблону: номер счёта, сумму в дирамах, имя и IP сервера, тариф, регион, срок. Ни логина, ни пароля, ни реквизитов, ни телефона.

### 4. Каналы — порты и провайдеры

Как и `SmsGateway`, каналы — порты в `core/domain/src/ports/`:

- `MailGateway.send({ to, subject, html, text }) → { messageId }` — провайдеры `provider/mail-dev` (пишет письмо в лог, по умолчанию) и `provider/mail-smtp` (nodemailer, `SMTP_URL`, `MAIL_FROM`).
- `StaffChatGateway.send({ text }) → { messageId }` — провайдеры `provider/staff-chat-dev` (лог) и `provider/staff-chat-telegram` (Bot API `sendMessage`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_STAFF_CHAT_ID`).

Выбор — `MAIL_PROVIDER` и `STAFF_CHAT_PROVIDER` в `app/api/src/composition/providers.ts`, по умолчанию `dev`. Отвергнуто: адаптеры внутри диспетчера — нарушило бы правило «внешние системы только через `provider/*`» и не дало бы подменить канал в тестах так же, как SMS.

Ошибка провайдера — `ChannelError { permanent: boolean }`:

| Ошибка | Вид |
| -- | -- |
| таймаут, сеть, SMTP 4xx, Telegram 429 и 5xx | временная → `outbox.fail`, повтор |
| SMTP 5xx (адрес не существует, отклонён) | постоянная → событие сразу в dead letter |
| Telegram 400/403 (бот не в группе, неверный chat id) | постоянная |

Для постоянной ошибки добавляю `OutboxRepository.kill(event, error)` — `dead_at = now()` без повторов.

Telegram-сообщения — обычный текст без `parse_mode`: не нужно экранировать имена серверов и аккаунтов.

### 5. Шаблоны писем — функции на TypeScript, тексты в словаре

Я выбрал не `react-email`, а функции `src/templates/<шаблон>.template.ts`, которые возвращают `{ subject, html, text }` через общий `layout.template.ts` (шапка с логотипом, белая карточка на фоне `page`, кнопка `brand`, подвал со ссылкой на кабинет). Причина: диспетчер — Nest-процесс без React, а писем пять и они простые; `react-email` добавил бы React и сборку JSX в процесс ради пяти шаблонов. Цвета — значения токенов из `core/ui/src/styles/tokens.css`, переписанные инлайн-стилями. Все подставляемые значения экранируются.

Тексты — `core/dictionary/src/notifications/notifications.texts.ts`, на ru / tg / en, через существующую `at(key, locale, params)`. Деньги в письмах — тем же правилом, что в кабинете: «624,15 сомони», целые суммы без дирамов — «14 280 сомони». Форматтер `formatMoney` сейчас лежит в `core/ui/src/lib/money.ts` и зависит только от `@ayon/types`; я переношу его в `core/dictionary/src/shared/money.ts`, а `@ayon/ui` реэкспортирует его — так диспетчер не тянет React и Radix.

### 6. Проверка просрочек — в notification-dispatcher раз в минуту

Отдельного планировщика в проекте нет. Я выбрал не заводить `task/invoice-reminders` с cron, а запускать проверку в notification-dispatcher раз в 60 с:

- `ServicesRepository.markOverdueTasks(now)` — `UPDATE provisioning_tasks SET overdue_notified_at = now() WHERE state = 'waiting_human' AND due_at < now() AND overdue_notified_at IS NULL RETURNING id` и `enqueue('provisioning-task-overdue')` для каждой строки в той же транзакции.
- `BillingRepository.markOverdueInvoices(now)` — то же для `invoices` со `status = 'open' AND due_at < now()`, событие `invoice-overdue`.

Колонка `overdue_notified_at` делает проверку безопасной при нескольких копиях диспетчера и при перезапуске: строка помечается один раз. Срок счёта берётся из `invoices.due_at` (как в спеке `billing`), а не «3 дня» из первой версии задачи в Linear.

### 7. Dead letter

`OutboxRepository.fail` и `kill` при проставлении `dead_at` ставят в той же транзакции `outbox-event-dead` с `{ eventId, kind, error }` — для событий **любого** диспетчера, включая выдачу. Если в dead letter уходит само `outbox-event-dead`, нового события не ставится (иначе цикл).

### 8. Неотправленные в админке

Экран показывает dead-события видов, которые обрабатывает notification-dispatcher. Dead-события выдачи видны только в Telegram (по решению 7); экран для них — Open Questions. «Отправить снова» сбрасывает `attempts = 0`, `dead_at = NULL`, `available_at = now()` и пишет аудит `notification.retry`; журнал (решение 2) не даёт повторить уже ушедшие сообщения.

### 9. Ссылки

Ссылки строятся только из `APP_URL` / `ADMIN_URL` и id из базы: `${APP_URL}/servers/<id>`, `${APP_URL}/invoices/<id>`, `${ADMIN_URL}/provisioning`, `${ADMIN_URL}/payments`. Текст клиента (имя сервера, название компании) в URL не попадает.

### 10. Слои

| Код | Слой и файл |
| -- | -- |
| Виды событий | `core/types/src/outbox/outbox.types.ts` |
| Таблица журнала, колонки просрочки | `core/db/src/schema/notifications.ts`, `orders.ts`, `billing.ts` |
| Порты каналов | `core/domain/src/ports/mail-gateway.ts`, `staff-chat-gateway.ts` |
| Провайдеры | `provider/mail-dev`, `provider/mail-smtp`, `provider/staff-chat-dev`, `provider/staff-chat-telegram` |
| Журнал, неотправленные, повтор | `core/repository/src/notifications/notifications.repository.ts` + `notifications.types.ts` |
| Просрочки | `core/repository/src/services/services.repository.ts` (`provisioning_tasks`), `core/repository/src/billing/billing.repository.ts` |
| Тексты | `core/dictionary/src/notifications/notifications.texts.ts`, `.labels.ts` (виды событий) |
| Схемы и маршруты | `core/schema/src/notifications/notifications.schemas.ts`, `notifications.routes.ts` |
| API | `app/api/src/modules/notifications/notifications.controller.ts`, `.service.ts`, `.module.ts` |
| Обработчики, шаблоны, цикл | `app/notification-dispatcher/src/handlers/`, `src/templates/`, `src/dispatch/` |
| Экран | `app/admin/app/(panel)/notifications/page.tsx` |

## События и сообщения

| Событие | Кто ставит | Кому | Канал и шаблон |
| -- | -- | -- | -- |
| `invoice-created` | оформление заказа | владелец аккаунта; сотрудники | письмо `invoice-created` «Счёт INV-… на … сомони»; Telegram «Новый счёт» |
| `order-paid` | подтверждение оплаты | владелец аккаунта | письмо `order-paid` «Оплата получена» |
| `provisioning-task-waiting` | `runTask`, исход `waiting_human` | сотрудники | Telegram «Новая выдача: тариф, регион, срок до …» |
| `provisioning-task-overdue` | проверка просрочек | сотрудники | Telegram «Просрочена выдача» |
| `service-provisioned` | выдача доступов | владелец аккаунта | письмо `service-ready` «Сервер … готов» |
| `invoice-overdue` | проверка просрочек | владелец аккаунта | письмо `invoice-overdue` «Срок оплаты счёта … прошёл» |
| `outbox-event-dead` | `OutboxRepository.fail` / `kill` | сотрудники | Telegram «Не отправлено: <вид> — <причина>» |
| `region-status-changed` | смена статуса региона | — | без сообщений |

Сотрудники — одна Telegram-группа `TELEGRAM_STAFF_CHAT_ID` (инженеры, бухгалтерия, администраторы).

Будущие события добавляет то изменение, которое их порождает, вместе с обработчиком и шаблоном: `email-change-requested`, `email-changed` (`add-account-profile`), `domain-expiring`, `domain-renewing`, `domain-registration-failed` (`add-domain-ordering`), `ticket-created`, `ticket-replied`, `ticket-overdue`, `ticket-auto-closed` (`add-support-tickets`), `staff-invited` (`add-admin-clients`), `two-factor-disabled` (`add-2fa`).

## API

| Маршрут | Доступ | Ответ | Ошибки |
| -- | -- | -- | -- |
| `GET /v1/admin/notifications/failed` | admin | `{ items: [{ eventId, kind, aggregateId, accountName, attempts, error, deadAt }] }`, по `dead_at` убыв., до 200 | 401, 403 «Недостаточно прав» |
| `POST /v1/admin/notifications/:eventId/retry` | admin | `200 { ok: true }` — как у остальных маршрутов ApiSchemas | 401, 403, 404 `notification_not_found` «Событие не найдено» (нет или уже не в dead letter) |

## Экраны

| Экран | Артборд | Компоненты @ayon/ui | Состояния |
| -- | -- | -- | -- |
| Письма (5 шаблонов) | макета нет — шапка с логотипом, белая карточка на фоне `page`, кнопка `brand` | — (инлайн-стили по токенам) | текстовая версия — тот же текст и ссылки |
| Админка → «Уведомления» | `F-Admin` (по образцу «Платежи») | `Table` (событие, клиент, когда, попыток, причина), `Button` «Отправить снова», `Badge` | загрузка — `Skeleton` таблицы; пусто — «Все уведомления отправлены»; ошибка загрузки — «Не удалось загрузить список. Обновите страницу»; после повтора — строка пропадает, `Toast` «Отправим снова» |

Пункт меню «Уведомления» виден только администратору.

## Risks / Trade-offs

- [Письма попадают в спам] → SPF, DKIM, DMARC для домена отправки (задача в tasks); отправитель — адрес домена AYON, а не сотрудника.
- [Email клиента не подтверждён, письма могут уйти на чужой адрес с опечаткой] → в письмах нет секретов и персональных данных сверх номера счёта, суммы и имени сервера; подтверждение почты — Open Questions.
- [Бота удалили из группы] → Telegram отвечает 403, событие сразу в dead letter, видно на экране «Уведомления»; сообщение о dead letter тоже не дойдёт — это видно в логе диспетчера (`log.error`).
- [Редкий дубль письма при остановке процесса во время отправки] → принят (решение 2).
- [Группа сотрудников общая, сообщений станет много] → разделение чатов — Open Questions; сменить chat id — переменная окружения.

## Migration Plan

1. Миграция: таблица `notification_log`, колонки `overdue_notified_at` (NULL) — только расширяющая.
2. Выкладка с `MAIL_PROVIDER=dev` и `STAFF_CHAT_PROVIDER=telegram` на staging; затем DNS-записи и `MAIL_PROVIDER=smtp`.
3. При первом запуске проверка просрочек поставит события на все уже просроченные задачи и счета. Чтобы не засыпать клиентов старыми напоминаниями, миграция проставляет `overdue_notified_at = now()` существующим счетам с прошедшим `due_at`.
4. Откат: прошлый образ диспетчера; новые колонки и таблица ему не мешают, накопившиеся события новых видов он не забирает.

## Open Questions

- **Подтверждение email клиента.** Сейчас `users.email_verified_at` не заполняется, и я шлю письма на указанный адрес без подтверждения. Нужно ли подтверждать почту (письмо со ссылкой) до отправки счетов — отдельное изменение.
- **Отдельные чаты.** Сейчас все сообщения сотрудникам идут в одну группу. Разделять ли инженеров и бухгалтерию — можно сделать позже второй переменной `TELEGRAM_BILLING_CHAT_ID` без смены спеки.
- **Dead-события выдачи на экране.** Сейчас экран показывает только уведомления, о dead-событиях выдачи сообщает Telegram. Показывать ли их там же — решить, когда понадобится.
- **Хранение журнала.** Сейчас `notification_log` не чистится. Срок хранения (например, 180 дней) — решить до прода.
- **Адрес отправителя на проде.** Почтовый сервер — Google Workspace домена `ayonsmartsolution.tj` (`smtp.gmail.com:465`, пароль приложения), лимит около 2000 писем в сутки. Для разработки и staging отправитель сейчас — личный адрес сотрудника `s.saidov@ayonsmartsolution.tj`. До прода нужен отдельный адрес (например, `no-reply@ayonsmartsolution.tj`); меняется только `MAIL_FROM` и `SMTP_URL`.
