# Tasks

## 1. Данные и правила

- [ ] 1.1 `core/db/src/schema/catalog.ts`: таблица `plan_os_templates (plan_id, os_template_id)` с составным первичным ключом; тип `specs` — `disks`, `renewPrice`; комментарий «у домена `priceMonthly` — цена за год»
- [ ] 1.2 `core/db/src/schema/orders.ts`: колонки `order_items.renew_price` и `services.renew_price` (integer, дирамы); `pnpm db:generate`, миграция закоммичена
- [ ] 1.3 `task/seed`: образы ОС (группа `os`), дополнения `backup`, `extra-ip`, начальные тарифы VPS и зона `.tj`, совместимость ОС со всеми тарифами VPS
- [ ] 1.4 `core/types/src/catalog/catalog.types.ts` (`PlanStatus`, `CatalogAuditAction`), `catalog.errors.ts` (`plan_in_use`, `price_changed`, `plan_unavailable`), `index.ts`; область в `core/types/src/index.ts`
- [ ] 1.5 `core/dictionary/src/catalog/catalog.labels.ts` (статусы, типы тарифов, типы дисков), `catalog.errors.ts` (тексты ошибок и полей), `catalog.texts.ts` (экран, «Под заказ — выдача до 5 рабочих дней») на ru/tg/en
- [ ] 1.6 `core/domain/src/catalog/catalog.rules.ts`: `planStatus`, `validatePlan` по типу, `planPrice`, `renewPrice(plan, addons)`, `assertCheckout({ plan, serverTotal, expectedTotal })`; `core/domain/test/catalog.test.js`
- [ ] 1.7 `core/repository/src/catalog/catalog.repository.ts`: `publicCatalog()`, `listPlans()` (статус, активные услуги, `canDelete`), `createPlan`/`updatePlan`/`deletePlan`/`setPlanOs`, ОС, дополнения, скидки — каждое изменение с `audit_log` `meta: { before, after }` в одной транзакции, без изменений — без записи; удаление с `EXISTS` по `order_items` и `services`
- [ ] 1.8 `core/repository/test/catalog.db.test.js`: публичный каталог без снятых и без выключенных ОС; аудит до/после; удаление с заказом → `plan_in_use`; новый тариф получает активные ОС

## 2. API

- [ ] 2.1 `core/schema/src/catalog/catalog.schemas.ts` и `catalog.routes.ts` (маршруты из design → API), область в `ApiSchemas`
- [ ] 2.2 `app/api/src/modules/catalog/catalog.{controller,module}.ts`: `GET /v1/catalog` (`@Public()`, без `Cache-Control`), админ-маршруты — чтение для всех `StaffRole`, изменение `@Staff('admin')`; подключить в `app.module.ts`
- [ ] 2.3 `app/api/test/catalog.e2e.test.js`: инженер получает 403 на изменение; бухгалтер читает список; удаление тарифа с заказом → 409; скидка 60% → 400; снятый тариф не в `GET /v1/catalog`
- [ ] 2.4 Заметка для `add-vps-ordering` и `add-domain-ordering`: оформление принимает `expectedTotal` и вызывает `assertCheckout`; позиция пишет `renew_price`, услуга копирует его; продление считает от `services.renew_price` — записать в их tasks.md при создании изменений

## 3. Экраны

- [ ] 3.1 Админка `app/admin/app/(panel)/catalog/`: «Тарифы и цены» по F-AdminTariffs — таблица, фильтр по типу, число активных услуг, состояния загрузки/пусто/ошибка; пункт меню для всех сотрудников, кнопки изменения только `admin`
- [ ] 3.2 Диалог создания и изменения тарифа: поля по типу (VPS, выделенный со списком дисков, зона домена), статус, регионы и ОС (не для домена), удаление по `canDelete`
- [ ] 3.3 Блок «Скидки за срок», вкладки «ОС» и «Дополнения»
- [ ] 3.4 `app/web/app/_lib/catalog.ts`: загрузка `GET /v1/catalog` на сервере с `revalidate: 60` для мастера заказа и страницы доменов

## 4. Проверка

- [ ] 4.1 `pnpm check`, `pnpm build`, тесты `core/domain`, `core/repository` (`test:db`), `app/api` (`test:e2e`)
- [ ] 4.2 Сценарии из `specs/catalog` на staging; сценарии «Price and availability are checked at checkout» и «Renewal after a price rise» — после `add-vps-ordering`
