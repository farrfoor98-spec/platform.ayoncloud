# Tasks

## 1. Домен и данные

- [x] 1.1 `quote()` и переходы заказа в `core/domain/src/orders/`
- [x] 1.2 `core/domain/src/orders/`: `invoiceLabel(number, createdAt)` (`INV-2026-0042`), `invoiceDueAt(createdAt)` (+3 дня); исправить комментарий в `pricing.rules.ts` («округляется вверх, в пользу клиента»)
- [x] 1.3 `core/domain/test/orders.test.js`: сценарий цены «Бизнес» + резервные копии на 3 месяца, запрещённые переходы, номер и срок счёта
- [x] 1.4 `core/types/src/orders/orders.errors.ts` (`os_unavailable`, `addon_unavailable`) и `core/dictionary/src/orders/` (ошибки и тексты мастера, выделенного сервера и оформления на ru/tg/en)
- [x] 1.5 `core/db`: `order_number_seq`, `invoice_number_seq`, колонка `orders.terms_accepted_at`; `pnpm db:generate`, `EXPECTED_SCHEMA_VERSION`
- [x] 1.6 `core/repository/src/orders/`: `checkout(tx, …)` — заказ «ждёт оплаты», позиции с `price` и `renew_price`, счёт с номером и `due_at`, событие `invoice-created`; `markPaid(orderId, tx)` — услуги, задачи выдачи, `provisioning-task-created`
- [x] 1.7 `core/repository/test/orders.db.test.js`: всё или ничего при сбое, разные номера при параллельном оформлении, `markPaid` на два VPS, повторный `markPaid` → `invalid_transition`

## 2. API

- [x] 2.1 `core/schema/src/orders/`: `QuoteBody`, `QuoteDto`, `CreateVpsOrderBody` (без `sshKeyId`, с `expectedTotal`, `acceptTerms`), `CreateDedicatedOrderBody`, `CheckoutDto`; маршруты в `ordersRoutes`
- [x] 2.2 `app/api/src/modules/orders/`: `POST /v1/orders/quote` (`@Client()`, без записи)
- [x] 2.3 `POST /v1/orders/vps` и `/dedicated` (`@ApprovedAccount()`): проверки тарифа (`assertCheckout`), региона (`assertRegionOrderable` и регионы тарифа), ОС, дополнений; ошибка с `details.field`; подключить модуль в `app.module.ts`
- [x] 2.4 `app/api/test/orders.e2e.test.js`: цена из запроса игнорируется; регион «строится» → 422; ОС не совместима → 422; подорожание → 409 с новым итогом, удешевление → заказ по новой цене; снятый тариф → 409; неодобренный аккаунт → 403

## 3. Экраны

- [x] 3.1 Кабинет: пункт меню «Новый сервер»; мастер «Новый VPS» шаги 1–2 по `F-NewVPS`, выбор в адресе
- [x] 3.2 Шаги 3–4, `WizardFooter` с серверным итогом, ошибки на своих шагах
- [x] 3.3 Страница выделенного сервера по `F-Dedicated`
- [x] 3.4 Оформление по `F-Checkout`: номер счёта, сумма, «Оплатить до …»
- [x] 3.5 Подписи на ru/tg/en; проверка мастера на ширине 360 px

## 4. Проверка

- [x] 4.1 `pnpm check`, `pnpm build`, тесты `core/domain`, `core/repository` (`test:db`), `app/api` (`test:e2e`)
- [ ] 4.2 Сценарии из `specs/ordering` на staging, мастер на 360 px — перенесён в ITFORCE-422 (add-manual-billing)
- [ ] 4.3 Перенесено из `add-catalog-admin` (4.2) и `add-regions` (4.2): на staging — сценарии `specs/catalog` (снятие и подорожание тарифа в открытом мастере, «Под заказ») и `specs/regions` («Планируется» недоступен в выборе, заказ в работающем регионе); «Renewal after a price rise» — после `add-manual-billing` — перенесён в ITFORCE-422 (add-manual-billing)
