# Design

## Context

- Уже есть (`core/db/src/schema/catalog.ts`): `plans` (`kind`, `code`, `name`, `specs`, `priceMonthly`, `provisioner`, `providerConfig`, `inStock`, `isPublic`), `plan_regions`, `os_templates` (`group`: `os | panel | app`, `isActive`), `addons`, `period_discounts`. Скидки 1/3/6/12 месяцев заводит `task/seed`; тарифов, ОС и дополнений в seed нет.
- Уже есть: `order_items.price` — итог позиции за весь срок; `services` без цены; `audit_log` с `action`, `entity`, `entityId`, `meta`; расчёт `quote()` в `core/domain/src/orders/pricing.rules.ts`.
- Доступ в API — декораторы `@Public()`, `@Staff(...roles)` из `auth.guard.ts` (add-auth); отказ по роли — `403 forbidden` «Недостаточно прав». Роли сотрудников — `StaffRole`: `engineer`, `accountant`, `moderator`, `admin`.
- Публичные данные кабинет читает на сервере Next.js с `revalidate: 60`, браузер API не вызывает (так сделаны регионы, `app/web/app/_lib/regions.ts`).
- Нет: совместимости ОС и тарифов, снимка цены продления, API каталога, экрана.
- Макеты: канва «Финальный стиль — все экраны»: F-AdminTariffs, F-NewVPS.

## Goals / Non-Goals

**Goals:**
- Каталог меняется без релиза.
- Цена в оформленном заказе, счёте и работающей услуге не меняется от правки каталога.
- Любое изменение каталога можно восстановить по аудиту.

**Non-Goals:**
- Промокоды, цены по регионам, расписание цен, история цен для отчётов.
- Правка цены отдельной услуги в админке.

## Decisions

1. **Статус из двух флагов** (`core/domain/src/catalog/catalog.rules.ts`, `planStatus(plan)`). «Продаётся» = `isPublic && inStock`, «Под заказ» = `isPublic && !inStock`, «Снят» = `!isPublic`. Отдельного enum в базе не вводим: флаги уже есть, а комбинаций ровно три. `PlanStatus` (`on_sale | on_request | withdrawn`) — zod-перечисление в `core/types/src/catalog/catalog.types.ts`, подписи — `core/dictionary/src/catalog/catalog.labels.ts`.

2. **Цена в заказе — снимок.** `order_items.price` и счёт хранят итог на момент заказа (`add-phase1-order-flow`), поэтому правка каталога не трогает старые заказы.

3. **Цена продления — снимок на услуге.** Новая колонка `order_items.renew_price` и `services.renew_price` (целые дирамы): цена тарифа + цены выбранных дополнений за единицу срока — месяц для серверов, год для доменов (`specs.renewPrice`). Пишется в `order_items` при создании заказа, копируется в `services` при создании услуги после оплаты. Продление считает итог через `quote()` от `services.renew_price`, а не от `plans.priceMonthly`; скидка за срок берётся текущая. Колонка в `order_items` нужна, потому что услуга создаётся после оплаты, когда цена тарифа уже могла поменяться.

4. **Гонка «цена поменялась в мастере»** (правило в `core/domain/src/catalog/catalog.rules.ts`, вызов — в сервисе заказа `add-vps-ordering` / `add-domain-ordering`). Запрос оформления принимает `expectedTotal` в дирамах. Сервер считает итог заново:
   - тариф снят (`withdrawn`) → `409 plan_unavailable` «Тариф больше не продаётся», заказ не создаётся;
   - серверный итог больше `expectedTotal` → `409 price_changed` с новым итогом в `details.total`, заказ не создаётся;
   - серверный итог меньше или равен → заказ создаётся по серверному итогу.
   Заказ, который уже ждёт оплаты, оплачивается по своему счёту, даже если тариф после этого сняли или подорожал.

5. **Совместимость ОС** — таблица `plan_os_templates (plan_id, os_template_id)`, первичный ключ из обеих колонок. Новый тариф `vps` или `dedicated` по умолчанию получает все активные образы группы `os`; у тарифа `domain` образов нет.

6. **Настройки по типу тарифа** (`specs` в jsonb; проверка пределов — zod-схема `PlanBody` в `core/schema/src/catalog/catalog.schemas.ts`, ошибка поля — код из `CatalogErrorCode`):
   - `vps`: `cpu` 1–128, `ramGb` 1–2048, `diskGb` 10–100000, регионы, провайдер выдачи;
   - `dedicated`: `cpuModel` (строка, не пустая), `ramGb` 1–2048, `disks: { type: 'nvme' | 'ssd' | 'hdd', sizeGb: 10–100000 }[]` (1–24 дисков), регионы, провайдер выдачи;
   - `domain`: `tld` (`.tj`, `.com.tj` …), `priceMonthly` — регистрация за год, `specs.renewPrice` — продление за год; без регионов и ОС, провайдер — регистратор.
   Все цены — целые дирамы больше нуля. `planPrice(plan)` возвращает цену за единицу срока и прячет то, что у домена `priceMonthly` — цена за год.

7. **Удаление** разрешено только тарифу, на который не ссылается ни одна строка `order_items` и `services` (включая отменённые заказы: `order_items.plan_id` — внешний ключ). Проверка `EXISTS` в транзакции; иначе `409 plan_in_use` «По тарифу есть заказы или услуги — его можно только снять с продажи». Список тарифов в админке отдаёт `canDelete`, по нему диалог прячет кнопку «Удалить». Вместе с тарифом удаляются его строки `plan_regions` и `plan_os_templates`.

8. **Кэш публичного каталога** — только `revalidate: 60` на сервере Next.js, как у регионов. API отдаёт `GET /v1/catalog` без `Cache-Control`; браузер API каталога не вызывает.

9. **Аудит** (`core/repository/src/catalog/catalog.repository.ts`): каждое изменение — в одной транзакции с записью `audit_log`: `entity` — `plan | os_template | addon | period_discount`, `entityId` — id тарифа, образа, дополнения или число месяцев (`'3'`, `'6'`, `'12'`), `action` — `catalog.<entity>.created | updated | deleted`, `catalog.plan.status_changed`, `catalog.plan.os_changed`, `meta: { before, after }` с изменёнными полями. Схема `audit_log` не меняется. Список действий — `CatalogAuditAction` в `core/types/src/catalog/catalog.types.ts`. Без изменений — без записи.

10. **Доступ:** читать каталог в админке могут все `StaffRole` (`@Staff('engineer', 'accountant', 'moderator', 'admin')`), менять — только `@Staff('admin')`. Отказ — существующий `403 forbidden`, отдельного кода не вводим.

11. **Слои:** правила статуса, цены и гонки — `core/domain/src/catalog/catalog.rules.ts`; запросы и аудит — `core/repository/src/catalog/catalog.repository.ts`; DTO и маршруты — `core/schema/src/catalog/catalog.{schemas,routes}.ts`; коды ошибок — `core/types/src/catalog/catalog.errors.ts`; тексты — `core/dictionary/src/catalog/catalog.{labels,texts,errors}.ts`; контроллер — `app/api/src/modules/catalog/catalog.{controller,module}.ts`; экран — `app/admin/app/(panel)/catalog/`; чтение каталога в кабинете — `app/web/app/_lib/catalog.ts`.

## API

| Маршрут | Доступ | Ответ | Ошибки |
|---|---|---|---|
| `GET /v1/catalog` | `@Public()` | тарифы `on_sale` и `on_request` со статусом, совместимые активные ОС по тарифам, дополнения, скидки, зоны доменов | — |
| `GET /v1/admin/catalog/plans` | все `StaffRole` | все тарифы со статусом, числом активных услуг и `canDelete` | 401 `unauthenticated`, 403 `forbidden` |
| `POST /v1/admin/catalog/plans` | `admin` | тариф | 400 `validation_failed`, 401, 403 |
| `PATCH /v1/admin/catalog/plans/:id` | `admin` | тариф | 400 `validation_failed`, 401, 403, 404 `not_found` |
| `DELETE /v1/admin/catalog/plans/:id` | `admin` | 204 | 401, 403, 404, 409 `plan_in_use` |
| `PUT /v1/admin/catalog/plans/:id/os` | `admin` | список id образов | 400 `validation_failed`, 401, 403, 404 |
| `GET /v1/admin/catalog/os`, `GET /v1/admin/catalog/addons` | все `StaffRole` | образы, дополнения | 401, 403 |
| `POST`/`PATCH /v1/admin/catalog/os[/:id]`, `/addons[/:id]` | `admin` | образ, дополнение | 400, 401, 403, 404 |
| `GET /v1/admin/catalog/discounts` | все `StaffRole` | скидки за срок | 401, 403 |
| `PUT /v1/admin/catalog/discounts` | `admin` | скидки 3/6/12 месяцев | 400 `validation_failed` (`percent` 0–50), 401, 403 |

Для мастера заказа (маршруты — в `add-vps-ordering`, `add-domain-ordering`): `409 price_changed` с `details.total`, `409 plan_unavailable`.

Изменяющий запрос с cookie требует `X-Requested-With: ayon` (как во всей админке, add-auth).

Тексты ошибок (ru; tg/en — в `core/dictionary`):
- `plan_in_use` — «По тарифу есть заказы или услуги — его можно только снять с продажи»;
- `price_changed` — «Цена изменилась: теперь {total} сомони»;
- `plan_unavailable` — «Тариф больше не продаётся»;
- поля: «Цена должна быть больше нуля», «От {min} до {max}», «Скидка — от 0 до 50%».

## События

Нет. Изменения каталога не нужны другим процессам: кабинет перечитывает каталог раз в минуту.

## Экраны

| Экран | Макет | Компоненты | Состояния |
|---|---|---|---|
| Админка → «Тарифы и цены» (`/catalog`, пункт меню для всех сотрудников) | F-AdminTariffs | `Table` (Тариф, Тип, Конфигурация, Цена, Статус, Активных, Действия), `SegmentedControl` типа, `Button` «Новый тариф» (только `admin`) | загрузка — скелет строк; пусто — `EmptyState` «Тарифов пока нет»; ошибка — `Callout bad` «Не удалось загрузить каталог. Обновите страницу» |
| Диалог тарифа | макета нет — `Dialog` в стиле F-AdminTariffs | `Field`/`Input` по типу тарифа, `Select` провайдера, `SegmentedControl` статуса, чекбоксы регионов и ОС (не для домена), список дисков для выделенного | ошибки у полей; при `canDelete = false` кнопки «Удалить» нет, подсказка «Можно только снять с продажи»; ошибка сохранения — `Callout bad` «Не удалось сохранить. Попробуйте ещё раз» |
| Блок «Скидки за срок» | F-AdminTariffs | три `Input` с «%» | 0–50; сохранение — `Callout ok` «Скидки сохранены» |
| Вкладки «ОС» и «Дополнения» | макета нет — вкладки на той же странице | `Tabs`, `Table`, `Switch` «Активна» (ОС) | пусто — `EmptyState` «Образов пока нет» / «Дополнений пока нет» |

Сотрудники без роли `admin` видят экран без кнопок изменения.

## Risks / Trade-offs

- [Колонка `priceMonthly` у доменов значит «за год»] → комментарий в схеме и `planPrice(plan)` в домене; переименовать отдельной миграцией после этапа 1.
- [Клиент видит старый каталог до 60 с] → допустимо: при оформлении итог и статус тарифа проверяются по базе (решение 4).
- [Цена продления у старых клиентов расходится с прайсом] → так задумано; изменить цену конкретной услуги можно будет отдельным изменением.
- [Удалить тариф с отменённым заказом нельзя] → снять с продажи; удаление нужно только для опечаток до первого заказа.

## Решения по ревью (2026-12-09)

- Цена в мастере: `409 price_changed` только при подорожании; при снижении заказ создаётся по новой цене (решение 4). Сценарий в `add-phase1-order-flow` исправлен.
- Продление — по цене, зафиксированной на услуге (решение 3).
- Тариф сняли, пока открыт мастер: новый заказ — `409 plan_unavailable`; заказ, который ждёт оплаты, оплачивается.
- «Под заказ» остаётся третьим статусом с одним общим текстом про срок.
- Аудит — `meta: { before, after }` без миграции `audit_log`.
- Читают каталог все сотрудники, меняет `admin`; отказ — `forbidden`.
- Удаление блокирует любой заказ, включая отменённый.
- Кэш — только `revalidate: 60`.
- Диски выделенного — список `{ type, sizeGb }`; продление домена — `specs.renewPrice`; регионы и провайдер есть у выделенного, у домена нет.
- Скидка за срок — 0–50%.

## Open Questions

- Срок выдачи для «Под заказ»: сейчас мастер показывает общий текст «Под заказ — выдача до 5 рабочих дней» (ru/tg/en в `core/dictionary`), срок у тарифа не хранится.
- Предупреждать ли клиента о смене цены продления: сейчас не предупреждаем, потому что цена услуги от прайса не меняется.
- Тексты для клиентов («Цена изменилась…», «Тариф больше не продаётся…», «Под заказ…») на tg/en — пишет разработчик, перевод не вычитан.
