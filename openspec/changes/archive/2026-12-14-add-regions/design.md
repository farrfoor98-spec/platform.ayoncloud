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

4. **Правка региона — одна транзакция** (`core/repository`). `update(id, { status, launchNote }, actorId)`: `SELECT … FOR UPDATE` региона → `UPDATE` → `audit_log` → событие. Смена статуса пишет `action: 'region.status.changed'`, `meta: { from, to }` и ставит `OutboxRepository.enqueue(tx, 'region-status-changed', id, { from, to })`; смена только заметки пишет `action: 'region.note.changed'` без события. Я выбрал: если ничего не меняется, запрос возвращает регион без записи в аудит и без события. Неизвестный `id` → `404 not_found`.

5. **Я добавил маршрут `GET /v1/admin/regions`.** `GET /v1/regions` скрывает `off`, а администратору нужно видеть скрытые регионы, чтобы вернуть их. Схема — `regionsRoutes` в `core/schema/src/regions/regions.routes.ts`.

6. **Заметка о запуске `launchNote`** («Запуск весной 2027») уже есть в таблице, теле `PATCH` и `RegionDto`. Правится в админке (поле в строке региона, не длиннее 60 символов; пустая строка → `null`). `GET /v1/regions` отдаёт заметку только для `build` и `plan`, для `live` — `null`; так карта не решает сама, что показывать. На карте заметка выводится второй строкой подписи региона и в списке для экранных чтецов. Длина проверяется схемой (`z.string().max(60)`) и в API даёт `400 validation_failed` с полем `launchNote: 'launch_note_too_long'` → «Не длиннее 60 символов».

7. **Сторона подписи на карте.** `labelSide` (у «Бохтара» — слева, иначе подпись наезжает на «Душанбе» и «Кулоб») — это раскладка картинки, а не данные региона. Я держу её в `RegionMap` (`core/ui`) по `id`, рядом с геометрией карты, чтобы кабинет и превью в админке рисовали одинаково. Колонку в базе ради этого не завожу.

8. **Карта в кабинете — данные с сервера.** Страницы кабинета — клиентские компоненты, поэтому регионы грузит корневой layout `app/web` (`_lib/regions.ts`, `fetch` с `revalidate: 60`) и отдаёт через `RegionsProvider` (`_lib/regions-context.tsx`). На staging web обращается к API по имени сервиса: `API_INTERNAL_URL=http://api:4000` в `infra/staging/compose.yml`.

9. **Слои:** правило — `core/domain`; запросы — `core/repository/src/regions/regions.repository.ts`; маршруты и права — `app/api/src/modules/regions/regions.{controller,module}.ts`; экраны — `app/web`, `app/admin`; тексты экранов — `core/dictionary/src/regions/regions.texts.ts`.

## API

| Маршрут | Доступ | Ответ | Ошибки |
|---|---|---|---|
| `GET /v1/regions` | `@Public()` | `RegionDto[]` без `off`, порядок `live → build → plan` | — |
| `GET /v1/admin/regions` | `@Staff('admin')` | `RegionDto[]` все, по `sort_order` | 401 `unauthenticated`, 403 `forbidden` |
| `PATCH /v1/admin/regions/:id` | `@Staff('admin')` | `RegionDto` | 400 `validation_failed` (`launchNote: launch_note_too_long` «Не длиннее 60 символов»), 401 `unauthenticated`, 403 `forbidden` «Недостаточно прав», 404 `not_found` |

Изменяющий запрос с cookie требует `X-Requested-With: ayon` (как во всей админке, add-auth).

## События

| Вид | Когда | Данные | Обработчик |
|---|---|---|---|
| `region-status-changed` | статус региона изменился | `aggregateId = regionId`, `{ from, to }` | нет в этом изменении (будущие уведомления) |

## Экраны

| Экран | Макет | Компоненты | Состояния |
|---|---|---|---|
| Админка → «Регионы и дата-центры» (`/regions`, пункт меню «Настройки», только `admin`) | F-AdminRegions | `Table`, `SegmentedControl` статуса, `Field` заметки, `RegionMap` (превью), `Dialog` подтверждения, `Callout` | загрузка; ошибка сохранения — `Callout bad` «Не удалось сохранить. Попробуйте ещё раз»; успех — строка обновилась без перезагрузки страницы |
| Кабинет → главная, карточка «Дата-центры» | F-Dashboard | `RegionMap width=320` | данные с сервера (`revalidate: 60`); если API недоступен — карточка скрыта, страница работает |
| Вход и регистрация, правая колонка | F-Login, F-Register | `RegionMap width=420` | данные с сервера, без запроса из браузера; если API недоступен — карта скрыта |
| Мастер заказа, шаг «Дата-центр» | F-NewVPS | `RadioCardGroup`: `build`/`plan` — `disabled` со `StatusPill` | делается в `add-vps-ordering` по данным `GET /v1/regions` |

Подтверждение нужно только при переводе `live → build/plan/off`: «Новые заказы в «{name}» станут недоступны. Работающие серверы не пострадают». Остальные переходы сохраняются сразу.

## Risks / Trade-offs

- [Регион убрали из `live`, пока клиент в мастере] → правило проверяется при создании заказа; клиент получит ошибку «Регион пока недоступен для заказа».
- [Клиент видит старый статус до 60 с] → допустимо: заказ всё равно проверяется по базе.
- [Скрыли единственный `live` регион] → карта показывает только «строится/планируется»; заказать нельзя. Запрета нет, только подтверждение (решение ниже): так можно закрыть заказы на время аварии.
- [Заметка одна на все языки] → клиент с `tg`/`en` видит текст, который ввёл администратор (см. Open Questions).

## Решения по Open Questions (2026-12-08)

- Готовность add-regions: сценарии «Order in a live region» и «Planned region in the picker» здесь покрывают unit-тесты правила и e2e API; на staging они проверяются после `add-vps-ordering` (ITFORCE-421).
- Последний `live` регион можно перевести в другой статус — только с подтверждением, без запрета.
- `launchNote` правится в админке и показывается клиенту на карте у регионов `build` и `plan` (требование «Launch note for upcoming regions»).

## Open Questions

- Заметка о запуске хранится одной строкой, без перевода на tg/en. Сейчас код показывает её всем клиентам как есть.
