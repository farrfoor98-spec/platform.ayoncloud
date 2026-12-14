# Tasks

## 1. Данные и правило

- [x] 1.1 Таблица `regions`, начальные регионы в `task/seed`, `RegionStatus` и подписи статусов на ru/tg/en
- [x] 1.2 `core/types/src/regions/regions.errors.ts` (`RegionErrorCode`: `region_unavailable`, `launch_note_too_long`) и `core/dictionary/src/regions/regions.errors.ts` («Регион пока недоступен для заказа», «Не длиннее 60 символов» на ru/tg/en)
- [x] 1.3 `core/repository/src/regions/regions.repository.ts`: `listForClients()` (без `off`, `live → build → plan`, заметка только для `build`/`plan`), `listAll()`, `update(id, { status, launchNote }, actorId)` в одной транзакции с `audit_log` и `region-status-changed`; без изменений — без аудита и события
- [x] 1.4 `core/repository/test/regions.db.test.js`: порядок и скрытие `off`, заметка скрыта у `live`, аудит и событие при смене статуса, только аудит при смене заметки, без записи без изменений
- [x] 1.5 `core/domain/src/regions/regions.rules.ts`: `assertRegionOrderable`; `core/domain/test/regions.test.js` на четыре статуса

## 2. API

- [x] 2.1 `core/schema/src/regions/`: `GET /v1/admin/regions`, тело `PatchRegionBody` (`launchNote` не длиннее 60)
- [x] 2.2 `app/api/src/modules/regions/regions.{controller,module}.ts`: `GET /v1/regions` (`@Public()`), `GET /v1/admin/regions` и `PATCH /v1/admin/regions/:id` (`@Staff('admin')`); подключить в `app.module.ts`
- [x] 2.3 `app/api/test/regions.e2e.test.js`: клиент не видит `off`; не-админ получает 403; смена статуса пишет аудит; заметка длиннее 60 — 400

## 3. Экраны

- [x] 3.0 `core/ui` `RegionMap`: заметка второй строкой подписи и в списке для экранных чтецов (`MapRegion.note`)
- [x] 3.1 `core/dictionary/src/regions/regions.texts.ts`: заголовок, подтверждение, ошибка сохранения на ru/tg/en
- [x] 3.2 Админка `app/admin/app/(panel)/regions/`: таблица, смена статуса и заметки, подтверждение для `live → build/plan/off`, превью карты; пункт меню для `admin`
- [x] 3.3 Кабинет: карточка «Дата-центры» на главной и карта на входе и регистрации из `GET /v1/regions` (серверный компонент, `revalidate: 60`, при ошибке API — скрыть); `app/web/app/_lib/regions.ts` — загрузка в корневом layout, `RegionsProvider`; `API_INTERNAL_URL` в `infra/staging/compose.yml`

## 4. Проверка

- [x] 4.1 `pnpm check`, `pnpm build`, тесты `core/domain`, `core/repository` (`test:db`), `app/api` (`test:e2e`)
- [ ] 4.2 Сценарии из `specs/regions` на staging: скрытый регион, открытие Худжанда, заметка у «строится» и после запуска, не-админ, таджикский язык; «Планируется» в выборе и заказ в работающем регионе — после `add-vps-ordering`
