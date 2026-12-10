# Tasks

## 1. Данные и правила

- [x] 1.1 `core/domain/src/billing`: `amountDue(total, balance)`, `canSettle(total, balance)` + unit-тесты
- [x] 1.2 Схема: `invoices.billing_snapshot`, миграция `pnpm db:generate`, `EXPECTED_SCHEMA_VERSION`
- [x] 1.3 `BillingRepository.recordPayment` и `settleInvoice` в одной транзакции (design, решения 1–2), событие `order-paid`
- [x] 1.4 `BillingRepository.adjust` и `findBalanceMismatches` (решения 6–7)
- [x] 1.5 `OrdersRepository.checkout`: снимок реквизитов и `settleInvoice` после создания счёта
- [x] 1.6 Списки: счета аккаунта, счёт по id для аккаунта, админские счета и заказы с поиском (решение 13)
- [x] 1.7 Тесты на реальной базе: двойная платёжка, частичная оплата и доплата, переплата, оплата с баланса при оформлении, сбой посреди обработки, корректировка, баланс = журнал

## 2. API

- [x] 2.1 Коды ошибок `invoice_not_found`, `invoice_not_open` в `core/types` и тексты ru/tg/en в `core/dictionary`
- [x] 2.2 Схемы и маршруты `billing` в `core/schema`; `GET /v1/admin/orders` в `orders`
- [x] 2.3 Клиент: `GET /v1/invoices`, `GET /v1/invoices/:id` (чужой → 404)
- [x] 2.4 Админка: `GET /v1/admin/invoices`, `POST /v1/admin/invoices/:id/payments` (`accountant`/`admin`, аудит), `GET /v1/admin/orders`
- [x] 2.5 PDF счёта `GET /v1/invoices/:id/pdf`: `pdfkit`, Golos Text, реквизиты `COMPANY_*` (вне production — образец, production без них не запускается), `.env.example`
- [x] 2.6 e2e-тесты маршрутов: права (клиент, инженер → 403), 404 чужого счёта, повтор платёжки, 409 по оплаченному счёту, PDF отдаётся

## 3. Экраны

- [x] 3.1 Кабинет «Счета и оплата»: баланс, список, предупреждение о неоплаченных, пункт меню
- [x] 3.2 Страница счёта по `F-Checkout`: реквизиты, назначение, «К оплате», просрочка, оплаченный счёт, кнопка PDF
- [x] 3.3 «Заказ оформлен»: ссылка «Открыть счёт», состояние «Оплачено с баланса»
- [x] 3.4 Админка «Платежи» по `F-AdminPayments`: поиск, диалог подтверждения с предупреждениями о сумме, повтор платёжки
- [x] 3.5 Админка «Заказы»: таблица, фильтр по статусу, поиск, «Показать ещё»
- [x] 3.6 Подписи статусов счёта и тексты экранов на ru/tg/en

## 4. Проверка

> Задачи 4.3 и 4.4 не выполнены до архива (нет доступа к staging) и перенесены в ITFORCE-418 (add-ci-deploy).

- [x] 4.1 `pnpm check`, `pnpm build`, тесты domain, repository (`test:db`), api (`test:e2e`)
- [x] 4.2 Сценарии `specs/billing` и `specs/ordering` этого изменения на локальном стенде в браузере, 360 px
- [ ] 4.3 На staging: сценарии `specs/billing`, включая двойное подтверждение одной платёжки
- [ ] 4.4 Перенесено из `add-vps-ordering` (4.2, 4.3): на staging — сценарии `openspec/specs/ordering`, мастер на 360 px; `openspec/specs/catalog` (снятие и подорожание тарифа в открытом мастере, «Под заказ»); `specs/regions` («Планируется» недоступен, заказ в работающем регионе); «Renewal after a price rise» — после оплаты
