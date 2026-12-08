# Design

## Context

- Уже есть: таблица `regions` и `audit_log` (`core/db`), пять начальных регионов в `task/seed`, перечисление `RegionStatus` (`core/types/src/regions/regions.types.ts`), подписи статусов на ru/tg/en (`core/dictionary/src/regions/regions.labels.ts`), `RegionDto` и маршруты `GET /v1/regions`, `PATCH /v1/admin/regions/:id` в `core/schema/src/regions/` (уже в `ApiSchemas`), вид события `region-status-changed` в `OutboxEventKind`, компонент `RegionMap` в `@ayon/ui` (сам скрывает `off`).
- Нет: репозитория регионов, правила в домене, модуля `regions` в API (папка `app/api/src/modules/regions` пустая), экрана в админке. Кабинет рисует карту из списка в коде `app/web/app/_lib/regions.ts` (`TODO(change add-regions)`).
- В таблице `lat`/`lon` — `text`, в `RegionDto` — `number`.
- Доступ в API задаётся декораторами `@Public()`, `@Client()`, `@Staff(...roles)` из `auth.guard.ts` (add-auth); отказ по роли — `403 forbidden` «Недостаточно прав».
- Макеты: канва «Финальный стиль — все экраны»: F-AdminRegions, F-Dashboard, F-Login, F-Register, F-NewVPS.

## Goals / Non-Goals

**Goals:**
- Статус региона меняется без релиза.
- Клиент не может заказать сервер в неработающем регионе, даже подделав запрос.

**Non-Goals:**
- Несколько ДЦ в регионе; цены по регионам; мониторинг доступности ДЦ.
- Добавление регионов и правка названий/координат из админки.

## Decisions

1. **Источник правды — база** (`core/repository`). `RegionsRepository.listForClients()` отдаёт регионы без `off` в порядке `live → build → plan`, внутри статуса — по `sort_order`. `listAll()` для админки — все регионы по `sort_order`. `lat`/`lon` переводятся в `number` в репозитории.
   *Альтернатива:* конфиг в коде — отвергнута: открытие региона потребовало бы релиза.

2. **Кэш на стороне Next.js — `revalidate: 60`** (`app/web`). Новый статус виден клиентам не позже чем через минуту. Карта на входе и регистрации — серверный компонент, браузер API не вызывает.

3. **Правило в домене** (`core/domain/src/regions/regions.rules.ts`). `assertRegionOrderable(region)` бросает `AppError('region_unavailable', 'Регион пока недоступен для заказа', 422)` для `build`, `plan`, `off`. Вызывает сервис заказа (`add-vps-ordering`), а не контроллер. Код ошибки — `RegionErrorCode` в `core/types/src/regions/regions.errors.ts`, текст на трёх языках — `regionErrorText` в `core/dictionary/src/regions/regions.errors.ts`.

4. **Смена статуса — одна транзакция** (`core/repository`). `setStatus(id, status, actorId)`: `SELECT … FOR UPDATE` региона → `UPDATE` → `audit_log` (`action: 'region.status.changed'`, `entity: 'region'`, `meta: { from, to }`) → `OutboxRepository.enqueue(tx, 'region-status-changed', id, { from, to })`. Я выбрал: если статус не меняется, запрос возвращает регион без записи в аудит и без события. Неизвестный `id` → `404 not_found`.

5. **Я добавил маршрут `GET /v1/admin/regions`.** `GET /v1/regions` скрывает `off`, а администратору нужно видеть скрытые регионы, чтобы вернуть их. Схема — `regionsRoutes` в `core/schema/src/regions/regions.routes.ts`.

6. **`launchNote` («Запуск весной 2027»)** уже есть в теле `PATCH` и в `RegionDto`. Я оставляю его в API как есть; на экране админки в этом изменении правится только статус (см. Open Questions).

7. **Слои:** правило — `core/domain`; запросы — `core/repository/src/regions/regions.repository.ts`; маршруты и права — `app/api/src/modules/regions/regions.{controller,service,module}.ts`; экраны — `app/web`, `app/admin`; тексты экранов — `core/dictionary/src/regions/regions.texts.ts`.

## API

| Маршрут | Доступ | Ответ | Ошибки |
|---|---|---|---|
| `GET /v1/regions` | `@Public()` | `RegionDto[]` без `off`, порядок `live → build → plan` | — |
| `GET /v1/admin/regions` | `@Staff('admin')` | `RegionDto[]` все, по `sort_order` | 401 `unauthenticated`, 403 `forbidden` |
| `PATCH /v1/admin/regions/:id` | `@Staff('admin')` | `RegionDto` | 400 `validation`, 401 `unauthenticated`, 403 `forbidden` «Недостаточно прав», 404 `not_found` |

Изменяющий запрос с cookie требует `X-Requested-With: ayon` (как во всей админке, add-auth).

## События

| Вид | Когда | Данные | Обработчик |
|---|---|---|---|
| `region-status-changed` | статус региона изменился | `aggregateId = regionId`, `{ from, to }` | нет в этом изменении (будущие уведомления) |

## Экраны

| Экран | Макет | Компоненты | Состояния |
|---|---|---|---|
| Админка → «Регионы и дата-центры» (`/regions`, пункт меню «Настройки», только `admin`) | F-AdminRegions | `Table`, `SegmentedControl` статуса, `RegionMap` (превью), `Dialog` подтверждения, `Callout` | загрузка; ошибка сохранения — `Callout bad` «Не удалось сохранить. Попробуйте ещё раз»; успех — строка обновилась без перезагрузки страницы |
| Кабинет → главная, карточка «Дата-центры» | F-Dashboard | `RegionMap width=320` | данные с сервера (`revalidate: 60`); если API недоступен — карточка скрыта, страница работает |
| Вход и регистрация, правая колонка | F-Login, F-Register | `RegionMap width=420` | данные с сервера, без запроса из браузера; если API недоступен — карта скрыта |
| Мастер заказа, шаг «Дата-центр» | F-NewVPS | `RadioCardGroup`: `build`/`plan` — `disabled` со `StatusPill` | делается в `add-vps-ordering` по данным `GET /v1/regions` |

Подтверждение нужно только при переводе `live → build/plan/off`: «Новые заказы в «{name}» станут недоступны. Работающие серверы не пострадают». Остальные переходы сохраняются сразу.

## Risks / Trade-offs

- [Регион убрали из `live`, пока клиент в мастере] → правило проверяется при создании заказа; клиент получит ошибку «Регион пока недоступен для заказа».
- [Клиент видит старый статус до 60 с] → допустимо: заказ всё равно проверяется по базе.
- [Скрыли единственный `live` регион] → карта показывает только «строится/планируется»; заказать нельзя. Запрета в коде нет (см. Open Questions).

## Open Questions

- Сценарии «Order in a live region» и «Planned region in the picker» требуют мастера заказа из `add-vps-ordering`. Сейчас код делает: правило `assertRegionOrderable` и данные для выбора готовы и проверяются unit-тестами и e2e API; на staging эти два сценария проверяются после `add-vps-ordering`.
- Нужно ли запрещать перевод последнего `live` региона в другой статус? Сейчас код не запрещает, только спрашивает подтверждение.
- Показывать ли и править ли `launchNote` («Запуск весной 2027») в админке и на карте? Сейчас поле есть в API, на экранах не показывается.
