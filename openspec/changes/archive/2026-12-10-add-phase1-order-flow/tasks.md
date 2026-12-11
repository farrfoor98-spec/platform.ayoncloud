# Tasks

## 1. Каркас и данные

- [x] 1.1 Слои `app/core/provider/lib/task`, проверки границ и путей (`pnpm check:boundaries`, `pnpm check:paths`)
- [x] 1.2 Схема базы: аккаунты, каталог, регионы, заказы, услуги, задачи выдачи, счета, платежи, журнал, outbox
- [x] 1.3 Первая миграция в `task/migrator`, начальные регионы и скидки в `task/seed`
- [x] 1.4 `lib/field-crypto`, `core/repository`: outbox (claim/complete/fail) и доступы (save/reveal с аудитом)
Задача 1.5 и раздел 5 (5.3–5.5), экраны выдачи из 6.2 и 6.3 и спека `service-provisioning` перенесены в `add-manual-provisioning` (ITFORCE-423); 1.5 там отмечена выполненной.

- [ ] 1.5 Проверка версии схемы при старте api и диспетчеров (`EXPECTED_SCHEMA_VERSION`)

## 2. Регионы

Перенесено в изменение `add-regions` (ITFORCE-419).

## 3. Заказ и счёт

- [x] 3.1 Машина состояний заказа и услуги, расчёт цены в дирамах (`core/domain`)
Задачи 3.2–3.4 и мастер «Новый VPS» из 6.2 перенесены в изменение `add-vps-ordering` (ITFORCE-421).

## 4. Оплата

Задачи 4.1–4.4 и спека `billing` перенесены в изменение `add-manual-billing` (ITFORCE-422).

- [ ] 4.1 Репозиторий платежей и журнала: `recordSucceeded` в одной транзакции с `ON CONFLICT DO NOTHING`
- [ ] 4.2 Вызов `OrdersRepository.markPaid` из `recordSucceeded` и событие `order-paid` (сам `markPaid` — в `add-vps-ordering`)
- [ ] 4.3 Админка: подтверждение перевода бухгалтером (роль `accountant`/`admin`), номер платёжки в аудите
- [ ] 4.4 Тесты на реальной базе: двойное уведомление, частичная оплата, сбой посреди обработки

## 5. Выдача

- [x] 5.1 Порт `Provisioner`, `provisioner-manual`, заготовка `provisioner-proxmox`
- [x] 5.2 `ProvisioningService.runTask` / `completeByHuman`, диспетчер выдачи на outbox
- [ ] 5.3 `GET /v1/admin/provisioning-tasks` (сортировка по сроку) и `POST …/complete`
- [ ] 5.4 `POST /v1/services/:id/credentials/reveal` только для аккаунта-владельца, иначе 404
- [ ] 5.5 Тест: повторная обработка задачи не создаёт вторых доступов

## 6. Экраны (по макетам «Финальный стиль»)

UI-кит (6.1) — `add-ui-kit`; «Счета и оплата», «Платежи» — `add-manual-billing`; «Регионы и дата-центры» — `add-regions`; страница сервера и «Очередь выдачи» — `add-manual-provisioning`. Проверка (7.x) — в каждом из этих изменений.

- [ ] 6.1 `@ayon/ui`: кнопки, поля, таблица, статусные метки, сайдбар
- [ ] 6.2 Кабинет: «Счета и оплата», страница сервера с показом пароля
- [ ] 6.3 Админка: «Очередь выдачи», «Платежи», «Регионы и дата-центры»
- [ ] 6.4 Подписи статусов из `@ayon/dictionary` на ru/tg/en

## 7. Проверка

- [ ] 7.1 `pnpm check` (границы, пути, типы, `openspec validate --all --strict`)
- [ ] 7.2 Пройти вручную все сценарии из `specs/` этого изменения на staging и отметить результат в PR
