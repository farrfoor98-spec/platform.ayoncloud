# Proposal

## Why

На этапе 1 клиенты платят банковским переводом по счёту, а бухгалтер сверяет выписку вручную. После `add-vps-ordering` заказ и счёт создаются, но их не видно ни клиенту, ни сотрудникам, и оплату некуда отметить. Нужно, чтобы клиент видел, куда и сколько платить, бухгалтер подтверждал оплату в одном месте, а деньги не терялись и не зачислялись дважды.

## What Changes

- Кабинет: раздел «Счета и оплата» (список счетов и баланс), страница счёта с реквизитами и назначением платежа, PDF счёта.
- Админка «Платежи»: поиск счёта, подтверждение перевода с номером платёжки и суммой; аудит.
- Админка «Заказы»: все заказы с клиентом, составом, суммой, статусом и счётом; фильтр по статусу и поиск.
- Зачисление в одной транзакции: защита от повторов `(gateway, external_id)`, журнал только на добавление, баланс аккаунта.
- Баланс закрывает счёт: платёж идёт на баланс; когда баланса хватает на счёт, он списывается, счёт оплачен, заказ уходит в выдачу (`markPaid`). Частичная оплата остаётся на балансе, переплата — тоже.
- Оформление заказа сохраняет в счёте снимок реквизитов клиента и сразу закрывает счёт с баланса, если денег на балансе хватает.
- Перенесено из `add-vps-ordering`: проверки на staging (сценарии `ordering`, `catalog`, `regions`).
- Не входит: онлайн-оплата картой и QR (порт `PaymentGateway`, после договора с банком), возвраты в банк, акты сверки, экран корректировок журнала, автоотмена неоплаченных заказов, напоминания об оплате (`add-notifications`).

## Capabilities

### New Capabilities
- `billing`: приём платежей, защита от повторов, журнал денег, баланс, счета в кабинете, PDF счёта, экраны «Платежи» и «Заказы» в админке.

### Modified Capabilities
- `ordering`: «Invoice on checkout» — снимок реквизитов клиента в счёте; новое требование «Checkout pays from balance» — оплата с баланса при оформлении.

## Impact

- Пакеты: `core/types`, `core/dictionary`, `core/schema` (`billing`), `core/db` (`invoices.billing_snapshot`, миграция), `core/repository` (`billing`, `orders`), `core/domain` (`billing` — правила суммы к оплате), `provider/payment-manual-invoice`, `app/api` (`billing`, `admin-orders`), `app/web`, `app/admin`.
- Маршруты: `GET /v1/invoices`, `GET /v1/invoices/:id`, `GET /v1/invoices/:id/pdf`, `GET /v1/admin/invoices`, `POST /v1/admin/invoices/:id/payments`, `GET /v1/admin/orders`.
- События outbox: `order-paid` (новое использование), `provisioning-task-created` (через `markPaid`).
- Переменные окружения: `COMPANY_NAME`, `COMPANY_TAX_ID`, `COMPANY_ADDRESS`, `COMPANY_BANK`, `COMPANY_BANK_BIC`, `COMPANY_ACCOUNT` — реквизиты AYON на счёте.
- Зависит от: `add-auth` (роль `accountant`), `add-vps-ordering` (счета и `markPaid`, в архиве).
- Дельта `billing` из `add-phase1-order-flow` переносится сюда целиком; там остаётся `service-provisioning`.
- Этап 2: онлайн-шлюз — новый класс в `provider/payment-*`, тот же `BillingRepository.recordPayment`.
