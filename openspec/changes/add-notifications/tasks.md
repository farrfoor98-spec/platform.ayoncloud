# Tasks

## 1. Основа: события, база, порты, провайдеры

- [x] 1.1 Виды событий `provisioning-task-waiting`, `provisioning-task-overdue`, `outbox-event-dead` в `core/types/src/outbox/outbox.types.ts`; подписи видов на ru / tg / en в `core/dictionary/src/notifications/notifications.labels.ts`. Проверка: `pnpm --filter @ayon/types --filter @ayon/dictionary build`.
- [x] 1.2 Таблица `notification_log` в `core/db/src/schema/notifications.ts` (уникальный ключ `event_id, channel, recipient`), колонки `overdue_notified_at` в `provisioning_tasks` и `invoices`; `pnpm db:generate`, в миграцию — `overdue_notified_at = now()` для открытых счетов с прошедшим `due_at`; поднять `EXPECTED_SCHEMA_VERSION`. Проверка: `pnpm db:migrate` на чистой и на заполненной (`pnpm db:seed`) базе.
- [x] 1.3 Порты `MailGateway` и `StaffChatGateway` и ошибка `ChannelError { permanent }` в `core/domain/src/ports/mail-gateway.ts`, `staff-chat-gateway.ts`; экспорт из `ports/index.ts`. Проверка: `pnpm --filter @ayon/domain build`.
- [x] 1.4 Провайдеры `provider/mail-dev` и `provider/staff-chat-dev` (пишут в лог без адреса получателя) по образцу `provider/sms-dev`; выбор `MAIL_PROVIDER` / `STAFF_CHAT_PROVIDER` в `app/api/src/composition/providers.ts`, по умолчанию `dev`. Проверка: unit-тесты провайдеров, `pnpm build`.
- [x] 1.5 Провайдер `provider/staff-chat-telegram`: `sendMessage` без `parse_mode`, 429 и 5xx — временная ошибка, 400/403 — постоянная; `TELEGRAM_BOT_TOKEN`, `TELEGRAM_STAFF_CHAT_ID`. Проверка: unit-тесты классификации на подменённом `fetch`; ручная отправка в группу с `@cloudayon_bot`.
- [x] 1.6 Провайдер `provider/mail-smtp` на nodemailer: `SMTP_URL`, `MAIL_FROM`, отправитель «AYON cloud»; SMTP 4xx и сеть — временная ошибка, 5xx — постоянная. Добавить сервис Mailpit в `infra/docker-compose.yml` (SMTP 1025, веб-интерфейс 8025) для разработки. Проверка: unit-тесты классификации; письмо видно в Mailpit на http://localhost:8025.
- [x] 1.7 Переменные `MAIL_PROVIDER`, `MAIL_FROM`, `STAFF_CHAT_PROVIDER` в `.env.example` и `infra/staging/staging.env.example` с комментариями (compose передаёт весь env_file, правка compose не нужна). Проверка: `pnpm check`.

## 2. Данные: журнал, outbox, просрочки

- [x] 2.1 `core/repository/src/notifications/notifications.repository.ts` + `notifications.types.ts`: `begin` (`INSERT … ON CONFLICT DO NOTHING`, возвращает «уже отправлено»), `markSent`, `markFailed`, `listFailed` (dead-события видов уведомлений с названием аккаунта), `retry` (сброс `attempts`, `dead_at`, `available_at`; аудит `notification.retry`). Проверка: интеграционные тесты на базе — повторный `begin` после `sent` пропускает отправку.
- [x] 2.2 `OutboxRepository.kill(event, error)`; `fail` и `kill` в одной транзакции с `dead_at` ставят `outbox-event-dead { eventId, kind, error }`, кроме случая, когда умирает само `outbox-event-dead`. Проверка: тест — 8-я неудача даёт одно `outbox-event-dead`, смерть `outbox-event-dead` новых событий не даёт.
- [x] 2.3 `ServicesRepository.markOverdueTasks(now)` и `BillingRepository.markOverdueInvoices(now)`: пометка `overdue_notified_at` и событие в одной транзакции. Проверка: тест — два вызова подряд дают одно событие; оплаченный счёт и выполненная задача событий не дают.
- [x] 2.4 `ProvisioningService.runTask` (`app/api/src/modules/provisioning/provisioning.service.ts`): переход в `waiting_human` и `provisioning-task-waiting` в одной транзакции, только при переходе из другого состояния. Проверка: тест — повторный `runTask` второго события не ставит; исход `done` события не ставит.
- [x] 2.5 Перенести `formatMoney` в `core/dictionary/src/shared/money.ts`, `core/ui/src/lib/money.ts` — реэкспорт. Проверка: существующие тесты `money` проходят, `next build` в `app/web`.

## 3. Диспетчер: обработчики, шаблоны, цикл

- [x] 3.1 Тексты писем и сообщений сотрудникам в `core/dictionary/src/notifications/notifications.texts.ts` (письма — ru / tg / en, Telegram — ru); тема письма ≤ 60 символов. Проверка: тест — все ключи есть на трёх языках, темы с самым длинным номером счёта и именем сервера ≤ 60 символов.
- [x] 3.2 Шаблоны `app/notification-dispatcher/src/templates/layout.template.ts` и `invoice-created`, `order-paid`, `service-ready`, `invoice-overdue` (`*.template.ts`): HTML с инлайн-стилями по токенам и текстовая версия, экранирование подстановок, ссылки только из `APP_URL`. Проверка: snapshot-тесты HTML и текста; тест — имя сервера `<a href=…>` выводится текстом.
- [x] 3.3 Обработчики `src/handlers/invoice-created.handler.ts`, `order-paid.handler.ts`, `service-provisioned.handler.ts`, `invoice-overdue.handler.ts`: владелец аккаунта и его язык, для `invoice-created` ещё сообщение сотрудникам. Проверка: unit-тесты — получатели, шаблон, в `data` нет пароля, логина, телефона, реквизитов.
- [x] 3.4 Обработчики `provisioning-task-waiting.handler.ts`, `provisioning-task-overdue.handler.ts`, `outbox-event-dead.handler.ts` (Telegram, ссылки из `ADMIN_URL`), `region-status-changed` — пустой список. Проверка: unit-тесты текстов «Новая выдача: VPS-2, Душанбе, срок до 16:09» и «Просрочена выдача…».
- [x] 3.5 Цикл `src/dispatch/dispatch.loop.ts`: `claim` всех видов, обработчик → журнал → рендер → порт; `complete` только когда все сообщения `sent`; временная ошибка → `fail`, постоянная → `kill`. SMS-ветки (`sms.ts`) остаются как есть. `src/index.ts` — только запуск. Проверка: тесты цикла на подменённых портах — повтор события после частичной отправки шлёт только недостающее; постоянная ошибка не повторяется.
- [x] 3.6 Проверка просрочек раз в 60 с в `src/dispatch/overdue.loop.ts` (вызывает `markOverdueTasks`, `markOverdueInvoices`). Проверка: тест с подменённым временем — задача со сроком в прошлом даёт одно событие за два прохода.
- [x] 3.7 ARCHITECTURE.md §6 D «Добавить уведомление»: обработчик возвращает сообщения, шаблон, тексты, строка в таблице design. Проверка: `pnpm check`.

## 4. API и экран админки

- [x] 4.1 Схемы и маршруты `core/schema/src/notifications/notifications.schemas.ts`, `notifications.routes.ts`, добавить в `ApiSchemas`; ошибка 404 «Событие не найдено» в `core/dictionary/src/notifications/notifications.errors.ts`. Проверка: `pnpm --filter @ayon/schema build`.
- [x] 4.2 Модуль `app/api/src/modules/notifications/` (`notifications.controller.ts`, `.service.ts`, `.module.ts`): `GET /v1/admin/notifications/failed`, `POST /v1/admin/notifications/:eventId/retry`, только `admin`. Проверка: e2e-тесты — админ видит и повторяет; инженер получает 403 «Недостаточно прав»; неизвестный id — 404.
- [x] 4.3 Экран `app/admin/app/(panel)/notifications/page.tsx` и пункт меню (только админ): таблица, «Отправить снова», `Toast` «Отправим снова», пусто — «Все уведомления отправлены», ошибка — «Не удалось загрузить список. Обновите страницу»; тексты на 3 языках. Проверка: экран в браузере во всех состояниях, `next build` в `app/admin`.

## 5. Почта и Telegram на staging

- [ ] 5.1 `TELEGRAM_STAFF_CHAT_ID` группы сотрудников: бот добавлен в группу, id получен через `getUpdates`, записан в `.env` и `staging.env`. Проверка: пробное сообщение пришло в группу.
- [ ] 5.2 Почтовый сервер и адрес `MAIL_FROM`; SPF, DKIM и DMARC для домена отправки. Проверка: письмо на Gmail проходит SPF/DKIM/DMARC (`Показать оригинал`), не попадает в спам.

## 6. Проверка

- [x] 6.1 `pnpm check` и `pnpm build`.
- [ ] 6.2 Сценарии из `specs/notifications` на staging: счёт, оплата, новая выдача, просрочка выдачи, сервер готов, просроченный счёт, письмо на таджикском, текстовая версия, повторная обработка события, SMTP недоступен 2 часа (остановить Mailpit/SMTP), плохой адрес, «Отправить снова», инженер на экране «Уведомления».

## Workflow follow-up

- После слияния — `/openspec-archive-change add-notifications`.
- Обновить статус ITFORCE-424 в Linear и документ «Спека add-notifications» по итоговой спеке.
