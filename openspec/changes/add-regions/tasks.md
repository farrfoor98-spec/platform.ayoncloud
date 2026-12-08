# Tasks

## 1. Данные и правило

- [x] 1.1 Таблица `regions`, начальные регионы в `task/seed`, `RegionStatus` и подписи статусов на ru/tg/en
- [ ] 1.2 `core/types/src/regions/regions.errors.ts` (`RegionErrorCode`: `region_unavailable`) и `core/dictionary/src/regions/regions.errors.ts` («Регион пока недоступен для заказа» на ru/tg/en)
- [ ] 1.3 `core/repository/src/regions/regions.repository.ts`: `listForClients()` (без `off`, `live → build → plan`), `listAll()`, `setStatus(id, status, actorId)` в одной транзакции с `audit_log` и `region-status-changed`; без изменения статуса — без аудита и события
- [ ] 1.4 `core/repository/test/regions.db.test.js`: порядок и скрытие `off`, аудит и событие при смене, без записи при том же статусе
- [ ] 1.5 `core/domain/src/regions/regions.rules.ts`: `assertRegionOrderable`; `core/domain/test/regions.test.js` на четыре статуса

## 2. API

- [ ] 2.1 `core/schema/src/regions/regions.routes.ts`: добавить `GET /v1/admin/regions`
- [ ] 2.2 `app/api/src/modules/regions/regions.{controller,service,module}.ts`: `GET /v1/regions` (`@Public()`), `GET /v1/admin/regions` и `PATCH /v1/admin/regions/:id` (`@Staff('admin')`); подключить в `app.module.ts`
- [ ] 2.3 `app/api/test/regions.e2e.test.js`: клиент не видит `off`; не-админ получает 403; смена статуса пишет аудит

## 3. Экраны

- [ ] 3.1 `core/dictionary/src/regions/regions.texts.ts`: заголовок, подтверждение, ошибка сохранения на ru/tg/en
- [ ] 3.2 Админка `app/admin/app/(panel)/regions/`: таблица, смена статуса, подтверждение для `live → build/plan/off`, превью карты; пункт меню для `admin`
- [ ] 3.3 Кабинет: карточка «Дата-центры» на главной и карта на входе и регистрации из `GET /v1/regions` (серверный компонент, `revalidate: 60`, при ошибке API — скрыть); удалить `app/web/app/_lib/regions.ts`

## 4. Проверка

- [ ] 4.1 `pnpm check`, `pnpm build`, тесты `core/domain`, `core/repository` (`test:db`), `app/api` (`test:e2e`)
- [ ] 4.2 Сценарии из `specs/regions` на staging: скрытый регион, открытие Худжанда, не-админ, таджикский язык; «Планируется» в выборе и заказ в работающем регионе — после `add-vps-ordering`
