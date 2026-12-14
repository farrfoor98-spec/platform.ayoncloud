# Design

## Context

Таблицы `tickets` (статусы `new`, `in_progress`, `waiting_client`, `resolved`; `assignee_id`, `service_id` уже есть) и `ticket_messages` созданы в первой миграции, но кода над ними нет. Загрузки файлов в API пока нет; `@nestjs/platform-express` уже содержит multer. Хранилища файлов в проекте нет. Проверки сроков (просроченная выдача, просроченный счёт) уже работают раз в минуту в `app/notification-dispatcher/src/dispatch/overdue.loop.ts`. Сообщения в Telegram-группу и письма — через outbox и обработчики `notification-dispatcher` (change `add-notifications`).

## Goals / Non-Goals

**Goals:**
- Ни одно обращение не теряется: всё, что ждёт сотрудника, видно в очереди, а через 30 минут ожидания приходит напоминание.
- Заметки сотрудников и их вложения не попадают к клиенту ни одним путём: выборки клиента их не возвращают на уровне репозитория.
- Файлы недоступны посторонним, хранилище не торчит наружу.

**Non-Goals:**
- Антивирусная проверка вложений, предпросмотр картинок в переписке, поиск по тексту обращений.
- Ответ на обращение письмом и вложения в письмах.

## Decisions

1. **Номер обращения — последовательность `ticket_number_seq`** (`tickets.number`, уникальный). Адрес в кабинете — `/support/<номер>`, API клиента тоже принимает номер. Номер угадывается, поэтому чужой номер отвечает 404 `ticket_not_found`, как отсутствующий.

2. **Заметка — сообщение с `is_internal = true`.** `TicketsRepository` (`core/repository/src/support/tickets.repository.ts`) отдаёт клиенту только `forClient(...)`, где условие `is_internal = false` стоит в самом запросе и для сообщений, и для вложений; DTO клиента (`ClientTicketDto`) не имеет поля `internal`. e2e проверяет каждый маршрут клиента и тело письма на отсутствие заметки.

3. **Переходы статусов — `nextTicketStatus(status, event)`** в `core/domain/src/support/ticket-status.rules.ts`. События: `client_message`, `staff_reply`, `staff_note`, `staff_resolve`, `staff_reopen`, `auto_close`. Рядом — `canClientReply(status, resolvedAt, now)` (14 дней) и `isAutoCloseDue(status, lastStaffReplyAt, now)` (7 дней). Чистые функции с unit-тестами.

4. **Ожидание.** `tickets.waiting_since` ставится сообщением клиента, если ещё не стоит, и сбрасывается ответом сотрудника клиенту (заметка не сбрасывает). Очередь: `status = 'new' DESC, waiting_since ASC NULLS LAST, created_at`. Подсветка — `waiting_since` старше 30 минут. Напоминание: `overdue_notified_at` ставится вместе с событием `ticket-overdue` и сбрасывается, когда сбрасывается `waiting_since`, — одно напоминание на одно ожидание.

5. **Сроки — в существующем цикле просрочек `notification-dispatcher`, а не в отдельной задаче `task/support-reminders`**, как предлагала спека в Linear. Я выбрал цикл, потому что он уже раз в минуту делает ровно это для выдачи и счетов (`markOverdueTasks`, `markOverdueInvoices`), а `task/*` у нас — разовые запуски (migrator, seed), без планировщика. `checkOverdue` получает `support.markOverdueTickets(now)` (событие `ticket-overdue`) и `support.autoCloseTickets(now)` (статус «Решено» + `ticket-auto-closed`); обе под `FOR UPDATE SKIP LOCKED`, повтор безопасен.

6. **Вложения загружаются отдельно, до сообщения.** `POST /v1/attachments` (multipart, один файл) сохраняет файл и строку `ticket_attachments` без сообщения (`message_id = NULL`, `uploaded_by`); сообщение или новое обращение передаёт до 5 `attachmentIds`, и в той же транзакции они привязываются к сообщению. Чужие, уже привязанные или неизвестные id — 422 `attachment_invalid`. Так новое обращение с файлами создаётся одним запросом, а ошибка размера или типа показывается сразу у файла. Непривязанные файлы старше 24 часов удаляет тот же цикл (`support.purgeOrphanAttachments`). *Альтернатива из Linear* — `POST /v1/tickets/:id/attachments`: не подходит для ещё не созданного обращения.

7. **Тип файла — по сигнатуре** (`attachmentKind(head, size)` в `core/domain/src/support/attachment.rules.ts`): PNG `89 50 4E 47`, JPG `FF D8 FF`, PDF `%PDF-`; TXT и LOG — валидный UTF-8 без нулевых байтов в первых 8 КБ. Расширение имени не учитывается. Размер ограничивает multer (`limits.fileSize = 10 МБ`) → 413 `attachment_too_large`.

8. **Хранилище — `lib/storage`** (новый пакет, один `index.ts`): интерфейс `FileStorage { put, get, delete }` и две реализации — `DiskStorage` (папка `STORAGE_DIR`, разработка и CI) и `S3Storage` (любое S3-совместимое хранилище, `@aws-sdk/client-s3`, бакет `ticket-attachments`) для staging и production. Выбор — `STORAGE_PROVIDER` в корне композиции API. Ключ — `tickets/<uuid>`, исходное имя файла хранится только в строке `ticket_attachments`. *Альтернатива* — файлы в Postgres: раздувают базу и ежедневные копии.
   S3-сервер в compose — SeaweedFS (`chrislusf/seaweedfs`, `weed server -s3`, ключ доступа из `S3_ACCESS_KEY`/`S3_SECRET_KEY`, скрипт запуска `infra/s3/entrypoint.sh`). Сначала я записал MinIO, но при реализации официальный образ `minio/minio` перестал скачиваться (Docker Hub и quay.io отказывают); замену на SeaweedFS выбрал владелец проекта. Код от этого не зависит: `S3Storage` работает с любым S3.

9. **Скачивание — через API, а не прямая ссылка на S3.** `GET /v1/attachments/:id/url` проверяет доступ и возвращает `/v1/attachments/:id/download?exp=…&sig=…` (HMAC-SHA256 от `id` и `exp`, ключ выводится из `SESSION_SECRET` с меткой `attachment-url`), срок 10 минут. `download` проверяет подпись и срок (просрочено — 410 `attachment_link_expired`) и отдаёт файл потоком с `Content-Disposition: attachment`, `Content-Type` по распознанному формату и `X-Content-Type-Options: nosniff`. MinIO остаётся во внутренней сети compose, наружу не публикуется.

10. **Автор у клиента.** Сотрудник показывается как первое слово `users.full_name` и должность из `staffRoleLabel` («Фаррух, инженер»); сам клиент — «Вы», другой участник аккаунта — его полное имя.

11. **Уведомления — без текста обращения.** Обработчики `notification-dispatcher`: `ticket-created` и `ticket-replied` с автором-клиентом → Telegram-группе сотрудников; `ticket-replied` с автором-сотрудником (не заметка) → письмо автору обращения; `ticket-overdue` → Telegram; `ticket-auto-closed` → письмо автору обращения. В `data` — номер, тема, название аккаунта, id для ссылки. Тема — текст клиента, она выводится экранированной и не превращается в ссылку.

12. **Слои.** Правила — `core/domain/src/support`; типы и коды ошибок — `core/types/src/support`; схемы и маршруты — `core/schema/src/support`; тексты — `core/dictionary/src/support`; данные — `core/repository/src/support` (`tickets.repository.ts`, `attachments.repository.ts`); хранилище — `lib/storage`; маршруты — `app/api/src/modules/support` (`tickets.controller.ts`, `admin-tickets.controller.ts`, `attachments.controller.ts`, `support.service.ts`); уведомления — `app/notification-dispatcher`; экраны — `app/web`, `app/admin`.

### Данные

| Что | Изменение |
| -- | -- |
| `tickets` | `number integer unique` (из `ticket_number_seq`, как у счетов), `created_by uuid → users`, `waiting_since`, `resolved_at`, `last_staff_reply_at`, `overdue_notified_at` (timestamptz) |
| `ticket_messages` | `is_internal boolean not null default false` |
| `ticket_attachments` (новая) | `id`, `message_id → ticket_messages` (NULL до привязки), `uploaded_by → users`, `storage_key`, `file_name`, `kind` (`png`/`jpg`/`pdf`/`txt`/`log`), `size_bytes`, `created_at` |

Миграция только добавляет: таблицы пустые, новые колонки допускают NULL или имеют значение по умолчанию.

### API

| Маршрут | Доступ | Ошибки |
| -- | -- | -- |
| `GET /v1/tickets` | клиент, свой аккаунт | — |
| `POST /v1/tickets` `{ subject, text, serviceId?, attachmentIds[] }` | одобренный клиент | `validation_failed` 422 (поле), `ticket_service_invalid` 422, `attachment_invalid` 422 |
| `GET /v1/tickets/:number` | клиент, свой аккаунт | `ticket_not_found` 404 |
| `POST /v1/tickets/:number/messages` `{ text, attachmentIds[] }` | клиент, свой аккаунт | `ticket_not_found` 404, `ticket_closed` 409, `attachment_invalid` 422 |
| `POST /v1/attachments` (multipart `file`) | клиент, engineer, admin | `attachment_too_large` 413, `attachment_type` 422 |
| `GET /v1/attachments/:id/url` | участник аккаунта (не заметка), engineer, admin | `attachment_not_found` 404 |
| `GET /v1/attachments/:id/download?exp&sig` | по подписи | `attachment_link_expired` 410, `attachment_not_found` 404 |
| `GET /v1/admin/tickets?status=` | engineer, admin | 403 |
| `GET /v1/admin/tickets/:number` | engineer, admin | `ticket_not_found` 404 |
| `POST /v1/admin/tickets/:number/messages` `{ text, internal, attachmentIds[] }` | engineer, admin | `ticket_not_found`, `attachment_invalid` |
| `PATCH /v1/admin/tickets/:number` `{ status?: 'resolved' \| 'in_progress', assigneeId?: uuid \| null }` | engineer, admin | `ticket_not_found`, `assignee_invalid` 422 (не инженер и не админ) |

### События outbox

| Вид | Кто ставит | Кому сообщение |
| -- | -- | -- |
| `ticket-created` | API, создание обращения | Telegram сотрудникам |
| `ticket-replied` | API, сообщение клиента или ответ сотрудника (не заметка) | клиент → Telegram; сотрудник → письмо автору обращения |
| `ticket-overdue` | цикл просрочек | Telegram сотрудникам |
| `ticket-auto-closed` | цикл просрочек | письмо автору обращения |

### Экраны

| Экран | Артборд | Компоненты `@ayon/ui` | Состояния |
| -- | -- | -- | -- |
| Кабинет → «Поддержка» (`/support`) | `F-Support` | `PageHeader` с кнопкой «Новое обращение», `Table` (№, Тема, Услуга, Статус `StatusPill kind="ticket"`, Обновлено), ссылка «Написать в Telegram» (`NEXT_PUBLIC_SUPPORT_TELEGRAM_URL`) | загрузка — скелет строк; пусто — `EmptyState` «Обращений пока нет» с кнопкой «Новое обращение»; ошибка — `Callout tone="bad"` «Не удалось загрузить обращения» |
| Новое обращение | макета нет — `Dialog` | `Field` + `Input` темы, `Select` услуги («Без услуги» + услуги аккаунта), `Textarea`, кнопка «Приложить файл» и список файлов с размером и «Убрать» | ошибки полей — у полей; ошибки файлов («Файл больше 10 МБ», «Можно прикладывать PNG, JPG, PDF, TXT и LOG», «Не больше 5 файлов в сообщении») — у списка вложений |
| Обращение (`/support/<номер>`) | `F-Support` | `Breadcrumbs`, `StatusPill`, лента сообщений (автор, время, текст, вложения-ссылки), `Textarea` + вложения + `Button` «Отправить» | не найдено — `EmptyState` «Обращение не найдено»; закрыто > 14 дней — `Callout` «Обращение закрыто. Создайте новое» с кнопкой «Новое обращение» |
| Админка → «Обращения» (`/tickets`) | `F-AdminTickets` | `SegmentedControl` статусов (Все нерешённые, Новые, В работе, Ждут клиента, Решённые), `Table` (№, Тема, Клиент, Статус, Инженер, Ждёт) | ожидание > 30 мин — `Badge tone="bad"`; пусто — `EmptyState` «Обращений нет»; ошибка — `Callout tone="bad"` |
| Админка → обращение (`/tickets/<номер>`) | макета нет — лента как в `F-Support` | переключатель `SegmentedControl` «Ответ клиенту / Заметка», `Select` «Инженер» (сотрудники engineer и admin, «Не назначен»), кнопки «Решено» / «Вернуть в работу» | заметки — фон `warn-soft` и подпись «Заметка»; закрытое другим сотрудником — данные перезагружаются |

Пункт меню кабинета «Поддержка» (новая иконка `ChatIcon` в `app/web/app/_lib/icons.tsx`), админки — «Обращения» для engineer и admin.

## Risks / Trade-offs

- [Вредоносный файл] → проверка сигнатуры, только 5 форматов, отдача с `Content-Disposition: attachment` и `nosniff`, HTML и SVG не принимаются вовсе. Антивируса нет — сотрудникам не открывать PDF из незнакомых обращений вне браузера (в Open Questions).
- [Заметка утекла клиенту] → фильтр в запросе репозитория, отдельный DTO, e2e по всем маршрутам клиента и по письму.
- [Хранилище и база расходятся] → сначала файл пишется в хранилище, потом строка в базе; если строка не записалась, файл тут же удаляется. Непривязанные к сообщению строки старше 24 часов очистка удаляет вместе с их файлами.
- [Перебор номеров обращений] → чужой номер неотличим от несуществующего (404).
- [Тяжёлая загрузка забивает API] → лимит multer 10 МБ, один файл на запрос, поток в хранилище без буфера в памяти для S3.

## Migration Plan

1. `pnpm db:generate` → миграция `0010` только добавляет; `EXPECTED_SCHEMA_VERSION` + 1.
2. Staging: сервис `s3` (SeaweedFS) в `infra/staging/compose.yml` (том, внутренняя сеть, без порта наружу), бакет создаётся при старте API, если его нет; переменные `STORAGE_PROVIDER=s3`, `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET` в `staging.env.example`.
3. Откат: старая версия кода новые колонки и таблицу не читает; файлы в S3 остаются.

## Open Questions

- Письмо клиенту об ответе сотрудника — без текста ответа, только тема и кнопка (решение 11). Если заказчик захочет текст в письме, меняется шаблон и требование «Staff learn about tickets». Сейчас код текст не отправляет.
- Нужен ли антивирус для вложений (ClamAV в ДЦ). Сейчас проверки нет, только сигнатура и формат.
- Сколько хранить вложения закрытых обращений. Сейчас — бессрочно.
