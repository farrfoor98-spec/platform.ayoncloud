# Design

## Context

- Уже есть:
  - `quote()` и переходы заказа в `core/domain/src/orders/`; `assertCheckout`, `renewPrice`, `periodDiscountPercent`, `isPlanOrderable` в `core/domain/src/catalog/catalog.rules.ts`; `assertRegionOrderable` (422 `region_unavailable`) в `core/domain/src/regions/regions.rules.ts`.
  - Таблицы `orders`, `order_items` (с `renew_price`), `services` (с `renew_price`), `provisioning_tasks`, `invoices` в `core/db`. Колонки `orders.number` и `invoices.number` — `integer unique`, но последовательностей для них в базе нет.
  - Каталог в базе и публичный `GET /v1/catalog` (тарифы «Продаётся» и «Под заказ», активные ОС, дополнения, скидки); регионы — `GET /v1/regions`.
  - `CreateVpsOrderBody`, `OrderDto` и маршрут `POST /v1/orders/vps` в `core/schema/src/orders/` (в `ApiSchemas`), но модуль `app/api/src/modules/orders` пустой.
  - Декоратор `@ApprovedAccount()` (403 `account_not_approved` «Заказ доступен после проверки данных»), вид события `invoice-created` в `OutboxEventKind`, `OutboxRepository.enqueue(tx, …)`.
  - UI-кит: `RadioCardGroup`, `SegmentedControl`, `Switch`, `WizardFooter`, `OrderProgress`, `DataRow`, `Money`, `Callout`, `EmptyState`, `StatusPill`.
- Нет: репозитория заказов, сервиса и контроллера заказов, экранов мастера, пункта меню.
- Макеты: канва «Финальный стиль — все экраны»: F-NewVPS, F-Dedicated, F-Checkout.

## Goals / Non-Goals

**Goals:** цена на экране = цена в счёте; клиент не может подменить цену, регион или ОС запросом; мастер работает на телефоне (360 px).

**Non-Goals:** корзина из нескольких услуг разных типов; черновик заказа между сеансами; несколько серверов за одно оформление из мастера (`markPaid` при этом умеет несколько позиций).

## Decisions

1. **Цену считает только сервер.** Браузер на каждом изменении выбора вызывает `POST /v1/orders/quote` (без записи в базу, задержка 250 мс, предыдущий запрос отменяется через `AbortController`) и показывает ответ: `{ full, discount, total, renewPrice }` в целых дирамах, как весь API (см. ARCHITECTURE.md → «Деньги»); экран переводит их в сомони через `Money`, клиент видит только сомони. Оформление пересчитывает итог заново и пишет цену в `order_items.price`.
   *Альтернатива:* расчёт в браузере тем же `quote()` — отвергнута: расходится при смене прайса.

2. **Цена поменялась, пока открыт мастер** — по решению `add-catalog-admin`, а не «любое отличие», как было в черновике спеки. Браузер отправляет `expectedTotal` — итог, который видел клиент. `assertCheckout` даёт `409 price_changed` с `details.total`, только если серверный итог больше; если меньше — заказ создаётся по серверному итогу. Снятый тариф — `409 plan_unavailable`, мастер возвращает на шаг «Тариф».

3. **Проверки оформления — в `OrdersService` (`app/api`)**, в одной транзакции с записью, в порядке: аккаунт одобрен (`@ApprovedAccount()` на маршруте) → тариф существует, нужного типа (`vps` для `/vps`, `dedicated` для `/dedicated`, иначе `plan_unavailable`) и `assertCheckout` → регион: `assertRegionOrderable` и регион входит в `plan_regions` (иначе тоже `region_unavailable`) → ОС: образ активен и есть в `plan_os_templates` (иначе `422 os_unavailable`) → дополнения: существуют и активны (иначе `422 addon_unavailable`). Ошибка поля отдаётся с `details.field` (`planId`, `regionId`, `osTemplateId`, `addonIds`), чтобы мастер показал её на своём шаге.

4. **Номера заказа и счёта — последовательности Postgres** `order_number_seq` и `invoice_number_seq` (`pgSequence` в `core/db`, миграция через `pnpm db:generate`). Номер счёта показывается как `INV-<год создания>-<номер, дополненный нулями до 4 цифр>` (`invoiceLabel` в `core/domain`); в базе хранится только число. Номера без пропусков не гарантируются (откат транзакции тратит номер) — для бухгалтерии этапа 1 это допустимо. Счётчик по годам не сбрасывается.

5. **Оформление — одна транзакция** (`core/repository` `OrdersRepository.checkout(tx, …)`): заказ сразу в статусе «ждёт оплаты» (черновик не сохраняется; переход `draft → awaiting_payment` проверяется `assertOrderTransition`), позиция с `price` и `renew_price` (`renewPrice()` из `catalog`), счёт `kind = 'order'`, `due_at = создание + 3 дня`, событие `invoice-created` с `{ invoiceId, orderId }`. Принятие оферты: тело требует `acceptTerms: true`, время пишется в новую колонку `orders.terms_accepted_at` (nullable).

6. **`markPaid(orderId, tx)`** — в `core/repository` (`OrdersRepository.markPaid`), вызывается биллингом внутри его транзакции оплаты: блокирует заказ (`FOR UPDATE`), проверяет переходы `awaiting_payment → paid → provisioning`, по каждой позиции создаёт услугу (`pending`, `provider` = `plans.provisioner`, `renew_price` из позиции, `name` = hostname) и задачу выдачи `create`, связывает `order_items.service_id`. Событие `provisioning-task-created` ставит тоже он — диспетчер выдачи уже его ждёт. Повторный вызов для заказа не в «ждёт оплаты» — `invalid_transition`, ничего не создаётся.

7. **Мастер — один клиентский компонент** `app/web/app/(cabinet)/order/vps/`. Выбор (тариф, регион, ОС, имя, срок, дополнения) и шаг хранятся в адресе (`?step=3&plan=…&period=3…`): так работают «Назад» браузера и обновление страницы без хранения черновика. Каталог и регионы приходят с сервера страницы (`loadCatalog()`, `revalidate: 60`), цена — только из `quote`. Имя сервера заполнено заранее (`vps-<4 случайные цифры>`), правило — как в `CreateVpsOrderBody`. «Назад» браузера возвращает адрес прежнего шага без выбора, сделанного позже, поэтому я дублирую выбор в `sessionStorage` вкладки: параметр из адреса важнее, недостающий берётся оттуда; после оформления запись удаляется. Для отмены устаревшего расчёта цены `lib/fetcher` принимает `signal`.

8. **Выделенный сервер** — `app/web/app/(cabinet)/order/dedicated/`: таблица сборок (процессор, память, диски, цена), затем на той же странице регион, ОС, срок и итог. Оформление — `POST /v1/orders/dedicated`, тот же сервис и транзакция, тип позиции берётся из тарифа. Срок установки 24 ч из черновика спеки я не ввожу: у сборки «Под заказ» текст общий из каталога, у остальных срок не обещаем (см. Open Questions).

9. **Слои:** правила цены, номера счёта и срока оплаты — `core/domain/src/orders/`; запись заказа, счёта и услуг — `core/repository/src/orders/`; проверки и права — `app/api/src/modules/orders/`; коды ошибок — `core/types/src/orders/orders.errors.ts`; тексты — `core/dictionary/src/orders/`.

### API

| Маршрут | Доступ | Ответ |
|---|---|---|
| `POST /v1/orders/quote` | клиент (`@Client()`), без записи | `{ full, discount, total, renewPrice, discountPercent }` |
| `POST /v1/orders/vps` | клиент, `@ApprovedAccount()` | `OrderDto` + `invoice: { id, label, total, dueAt }` |
| `POST /v1/orders/dedicated` | клиент, `@ApprovedAccount()` | то же |

Тело `quote`: `{ planId, periodMonths, addonIds }`. Тело заказа: `CreateVpsOrderBody` без `sshKeyId`, плюс `expectedTotal` и `acceptTerms: true`.

Ошибки → экран: `plan_unavailable` «Тариф больше не продаётся» (шаг «Тариф»); `region_unavailable` «Регион пока недоступен для заказа» (шаг «Дата-центр и ОС»); `os_unavailable` «Эта ОС недоступна для выбранного тарифа» (тот же шаг); `addon_unavailable` «Это дополнение больше недоступно» (шаг «Срок и дополнения»); `price_changed` «Цена изменилась: теперь {total} сомони» (шаг «Проверка», итог обновляется); `account_not_approved` «Заказ доступен после проверки данных».

### Экраны

| Экран | Макет | Компоненты | Состояния |
|---|---|---|---|
| Новый VPS, шаг 1 «Тариф» | `F-NewVPS` | `RadioCardGroup`, `Money`, текст «Под заказ» | тарифов нет — `EmptyState` «Тарифы скоро появятся» |
| Шаг 2 «Дата-центр и ОС» | `F-NewVPS` | `RadioCardGroup` регионов со `StatusPill`, выбор ОС, `Field` имени | регион не `live` — недоступен для выбора |
| Шаг 3 «Срок и дополнения» | `F-NewVPS` | `SegmentedControl` срока со скидкой, `Switch` дополнений | — |
| Шаг 4 «Проверка» | `F-NewVPS` | `DataRow`, `Money`, флажок оферты | ошибка сервера — `Callout` на шаге, к которому относится поле |
| Нижняя панель | `F-NewVPS` | `WizardFooter`, `OrderProgress` | итог пересчитывается — показан прежний, кнопка не блокируется |
| Выделенный сервер | `F-Dedicated` | `Table` сборок, `RadioCardGroup` | «Под заказ» — текст рядом со сборкой |
| Оформление | `F-Checkout` | `Section`, `DataRow`, `Money` | после успеха — номер счёта, сумма, «Оплатить до …»; страница счёта — в `add-manual-billing` |

## Решения по вопросам (2026-12-10)

1. **Кто может заказать:** одобренный аккаунт (`@ApprovedAccount()`). Подтверждение почты из задачи в Linear не делаем — его в системе нет, телефон подтверждён SMS при регистрации.
2. **Снимок реквизитов в счёте (`invoices.billing_snapshot`)** перенесён в `add-manual-billing` вместе с печатной формой счёта. Здесь счёт — номер, сумма, заказ, срок оплаты.
3. **Срок оплаты счёта — 3 дня, без автоотмены.** Отмену неоплаченного заказа и напоминания решает `add-manual-billing`.

## Risks / Trade-offs

- [Много запросов `quote` при быстром переключении] → задержка 250 мс и отмена предыдущего запроса.
- [Номер счёта с пропусками после отката] → допустимо на этапе 1; если бухгалтерии нужна строгая нумерация — отдельная таблица счётчиков в `add-manual-billing`.
- [Каталог в кабинете кэшируется на минуту] → снятый тариф может быть виден до минуты; оформление всё равно проверяет его заново (`plan_unavailable`).

## Open Questions

- Срок оплаты 3 дня и формат «Оплатить до ДД.ММ.ГГГГ» — выбраны по рекомендации, подтверждены на 2026-12-10 владельцем задачи; срок можно поменять константой в `core/domain`.
- Срок установки выделенного сервера, который обещаем клиенту для сборок «Продаётся» (в черновике спеки — 24 ч из `plans.providerConfig`). Сейчас код не показывает срок, кроме общего текста «Под заказ».
- Ссылка на текст оферты у флажка на шаге «Проверка» — документа пока нет; сейчас флажок с текстом «Я принимаю условия оферты» без ссылки.
- Префикс имени сервера по умолчанию (`vps-` / `ded-` + 4 цифры) — выбран мной.
