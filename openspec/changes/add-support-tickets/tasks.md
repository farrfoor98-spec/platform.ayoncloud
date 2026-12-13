# Tasks

## 1. Данные и правила

- [ ] 1.1 `core/db/src/schema/support.ts`: колонки `tickets` (`number`, `created_by`, `waiting_since`, `resolved_at`, `last_staff_reply_at`, `overdue_notified_at`), `ticket_messages.is_internal`, таблица `ticket_attachments`, последовательность `ticket_number_seq`; `pnpm db:generate` → миграция `0010`, `EXPECTED_SCHEMA_VERSION` = 10; проверка: `pnpm db:migrate` на чистой базе и на базе с данными
- [ ] 1.2 `core/types/src/support/support.types.ts` и `support.errors.ts` (статусы, виды вложений, события `ticket-*` в `OutboxEventKind`, коды ошибок); `core/dictionary/src/support/` — подписи статусов, тексты экранов и ошибок на ru/tg/en, `StatusPill kind="ticket"`; проверка: `pnpm typecheck`
- [ ] 1.3 `core/domain/src/support/ticket-status.rules.ts` (`nextTicketStatus`, `canClientReply` 14 дней, `isAutoCloseDue` 7 дней, `isWaitingTooLong` 30 минут) и `attachment.rules.ts` (`attachmentKind` по сигнатуре, лимиты 5 файлов и 10 МБ); unit-тесты `core/domain/test/support.test.js`: все переходы, граница 14 дней, `.exe` под именем `.png`, текст с нулевым байтом
- [ ] 1.4 `core/repository/src/support/tickets.repository.ts`: создание с номером, `forClient` (без заметок в запросе), `forStaff`, очередь с сортировкой и фильтром, сообщения со сменой статуса и `waiting_since`, назначение, `markOverdueTickets`, `autoCloseTickets`; DB-тест `core/repository/test/support.db.test.js`: клиентская выборка не содержит заметку и её вложение, повтор `markOverdueTickets` не даёт второго события
- [ ] 1.5 `core/repository/src/support/attachments.repository.ts`: загрузка без сообщения, привязка до 5 id в транзакции сообщения (чужие и привязанные → `attachment_invalid`), проверка доступа для клиента и сотрудника, `purgeOrphanAttachments` 24 часа; DB-тест в том же файле
- [ ] 1.6 `lib/storage` (новый пакет): `FileStorage`, `DiskStorage`, `S3Storage` (`@aws-sdk/client-s3`, создание бакета при старте); тест `lib/storage/test/storage.test.js` для `DiskStorage` (запись, чтение, удаление, ключ вне папки отклоняется)
- [ ] 1.7 MinIO: сервис `minio` в `infra/docker-compose.yml` и `infra/staging/compose.yml` (том, без публикации наружу на staging), переменные `STORAGE_PROVIDER`, `STORAGE_DIR`, `S3_*` в `.env.example` и `infra/staging/staging.env.example`; проверка: локально `S3Storage` пишет и читает файл в MinIO из compose

## 2. API

- [ ] 2.1 `core/schema/src/support/support.schemas.ts` и `support.routes.ts`, запись в `ApiSchemas`; отдельные DTO клиента (без поля заметки) и сотрудника; проверка: `pnpm typecheck`
- [ ] 2.2 `app/api/src/modules/support/`: `support.service.ts`, `tickets.controller.ts` (клиент: список, создание, обращение по номеру, сообщение), подключение хранилища в `composition/providers.ts` по `STORAGE_PROVIDER`, `support.module.ts` в `app.module.ts`
- [ ] 2.3 `attachments.controller.ts`: загрузка (multer, 10 МБ, сигнатура), `url` с подписью на 10 минут (ключ из `SESSION_SECRET`), `download` потоком с `Content-Disposition: attachment` и `nosniff`
- [ ] 2.4 `admin-tickets.controller.ts`: очередь с фильтром, обращение, ответ и заметка, `PATCH` статуса и назначения (`assignee_invalid`) — `engineer`, `admin`
- [ ] 2.5 События `ticket-created`, `ticket-replied`, `ticket-overdue`, `ticket-auto-closed`: постановка в транзакциях API и в `checkOverdue` (`app/notification-dispatcher/src/dispatch/overdue.loop.ts`, плюс `purgeOrphanAttachments`); обработчики `src/handlers/ticket-*.handler.ts`, шаблоны `src/templates/ticket.template.ts` и строки в `staff.template.ts`; unit-тест `test/tickets.test.js`: кому, какой шаблон, нет текста сообщений
- [ ] 2.6 e2e `app/api/test/support.e2e.test.js`: создание и номер; тема 4 символа; чужая услуга; заметка не приходит клиенту ни в одном ответе и её вложение даёт 404; чужое обращение → 404; ответ после 20 дней → `ticket_closed`, после 3 дней → «В работе»; файл 11 МБ → 413; `.exe` как `.png` → `attachment_type`; просроченная ссылка → 410; бухгалтер → 403

## 3. Экраны

- [ ] 3.1 `app/web/app/(cabinet)/support/page.tsx`: список по `F-Support`, диалог «Новое обращение» с вложениями и ошибками у списка файлов, «Написать в Telegram»; пункт меню «Поддержка» с `ChatIcon`; проверка на 360 px
- [ ] 3.2 `app/web/app/(cabinet)/support/[number]/page.tsx`: переписка, ответ с вложениями, скачивание по ссылке, «Обращение закрыто. Создайте новое» с заполненной темой, «Обращение не найдено»
- [ ] 3.3 `app/admin/app/(panel)/tickets/page.tsx`: очередь по `F-AdminTickets`, фильтр статусов, `Badge tone="bad"` после 30 минут; пункт меню «Обращения» для engineer и admin
- [ ] 3.4 `app/admin/app/(panel)/tickets/[number]/page.tsx`: лента с заметками на `warn-soft`, «Ответ клиенту / Заметка», назначение, «Решено» / «Вернуть в работу»

## 4. Проверка

- [ ] 4.1 `pnpm check` и `pnpm build` проходят; `openspec validate add-support-tickets --strict` проходит
- [ ] 4.2 Сценарии из `specs/support` пройдены на staging с MinIO: создание с файлом, ответ и заметка, письмо без текста, напоминание через 30 минут, автозакрытие (дату сдвинуть в базе staging), повторное открытие, 360 px и таджикский язык

## Workflow follow-up

- После слияния: `/openspec-archive-change add-support-tickets`.
- Перед архивом этого изменения заархивировать `add-notifications` и `add-account-profile`, чтобы `openspec/specs` отражали письма и профиль.
