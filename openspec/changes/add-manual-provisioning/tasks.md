# Tasks

## 1. Основа (сделано в add-phase1-order-flow)

- [x] 1.1 Порт `Provisioner`, `provisioner-manual`, заготовка `provisioner-proxmox`
- [x] 1.2 `ProvisioningService.runTask` / `completeByHuman`, диспетчер выдачи на outbox
- [x] 1.3 `CredentialsRepository.save/reveal` с аудитом
- [x] 1.4 Проверка версии схемы при старте api и диспетчеров (`assertSchemaVersion`, `EXPECTED_SCHEMA_VERSION`)

## 2. Домен и данные

- [ ] 2.1 `core/domain/src/services`: `PROVISIONING_SLA_MINUTES`, `markPaidIn` ставит `due_at` при создании задачи, `runTask` его не переписывает
- [ ] 2.2 Коды ошибок `service_not_found`, `provisioning_task_done` в `core/types` и тексты ru/tg/en в `core/dictionary`
- [ ] 2.3 `core/repository/src/services`: `ServicesRepository.listForAccount`, `getForAccount`, `listQueue`
- [ ] 2.4 `finish`: задача уже `done` → 409 `provisioning_task_done` до любых записей
- [ ] 2.5 Тесты на реальной базе: срок от оплаты, очередь по сроку и с данными для сборки, чужая услуга не находится, повторная обработка и повторная выдача не создают вторых доступов

## 3. API

- [ ] 3.1 Схемы `services` в `core/schema`: `ServiceListItemDto`, `ServiceDto` (без пароля), `ProvisioningTaskDto`
- [ ] 3.2 Клиент: `GET /v1/services`, `GET /v1/services/:id` (чужая → 404), `POST /v1/services/:id/credentials/reveal` с аудитом
- [ ] 3.3 Админка: `GET /v1/admin/provisioning-tasks`, `POST …/:id/complete` (`engineer`/`admin`; бухгалтер, модератор → 403)
- [ ] 3.4 e2e: права, 404 чужой услуги, пароль нигде, кроме `reveal`, неверный IP → 400 с полем, повторная выдача → 409

## 4. Экраны

- [ ] 4.1 «Обзор» по `F-Dashboard`: «Требует внимания» с ходом заказа, таблица услуг, пустое состояние
- [ ] 4.2 «Серверы» по `F-VPSList`, пункт меню
- [ ] 4.3 Страница сервера по `F-Service`: ход заказа, вкладка «Доступ» с `SecretField` и командой `ssh`, кнопки по `capabilities`, «Написать инженеру» по `NEXT_PUBLIC_SUPPORT_TELEGRAM_URL` (+ `.env.example`)
- [ ] 4.4 Админка «Очередь выдачи» по `F-Admin`: просроченные, диалог доступов с генерацией пароля, пункт меню для `engineer`/`admin`
- [ ] 4.5 Тексты экранов ru/tg/en

## 5. Проверка

- [ ] 5.1 `pnpm check`, `pnpm build`, тесты domain, repository (`test:db`), api (`test:e2e`)
- [ ] 5.2 Сквозной сценарий локально в браузере: заказ → подтверждение оплаты → очередь → доступы → «Показать пароль» в кабинете, 360 px
- [ ] 5.3 Сквозной сценарий M2 на staging
