# Design

## Context

- `ApiSchemas` (`core/schema/src/index.ts`) — карта `'METHOD /path' → { params?, query?, body?, response }`, 116 ключей. `@ayon/sdk` через `lib/fetcher` проверяет по ней запрос до отправки и ответ после получения.
- Как сейчас устроен API (`app/api`):
  - маршрут задаётся дважды: префиксом `@Controller('v1/…')` плюс `@Get(':id')`, а схема — отдельно, ключом в `ApiSchemas`;
  - обработчик получает `unknown` и сам вызывает `parse(Schema, body)` из `modules/auth/http.ts`;
  - ответы API не проверяет никто.
- Сверка кода с картой (сделана скриптом перед этим изменением): из 119 маршрутов 116 совпадают с ключами `ApiSchemas` один в один. Ключей без маршрута нет. Маршрутов без ключа три — все служебные:
  - `GET /healthz`;
  - `POST /v1/telegram/webhook`;
  - `GET /v1/attachments/:id/download`.
- `ApiErrorFilter` (`modules/auth/http.ts`, регистрация `APP_FILTER` в `auth.module.ts`):
  - уже отдаёт `AppError` как `{ code, message, details }`;
  - уже отдаёт непредвиденное как `500 internal`;
  - в журнал пишет только текст ошибки, без стека.
- Особые маршруты:
  - `POST /v1/attachments` — multipart; тело разбирает multer в `FileInterceptor` уровня маршрута, а глобальный interceptor выполняется раньше;
  - `GET /v1/invoices/:id/pdf` и скачивание вложения пишут ответ сами через `@Res()`.
- NestJS 10.4 в `api` и обоих диспетчерах. NestJS 11 работает на Express 5:
  - `req.query` — только для чтения (getter);
  - path-to-regexp v8;
  - парсер строки запроса по умолчанию `simple`.
  
  Все 5 схем строки запроса плоские, маршрутов со `*` нет. Node 20.19+ (engines), локально 26.

## Goals / Non-Goals

**Goals:**
- один ключ контракта на маршрут: путь, метод, схема входа и ответа берутся из `ApiSchemas`;
- проверка входа до обработчика и ответа после — без кода в каждом контроллере;
- обработчик получает типизированные разобранные значения;
- NestJS 11 без изменения поведения.

**Non-Goals:**
- менять sdk, кабинет, админку или формат ошибок;
- проверять ответы файлом (PDF, вложения);
- генерировать OpenAPI.

## Decisions

### 1. Где код (слой `app`)

Новая область `packages/app/api/src/contract/`:

| Файл | Что |
|---|---|
| `contract/route.decorator.ts` | `@Route(key)`, `@ServiceRoute(method, path)`, метаданные `ROUTE_KEY` |
| `contract/route.types.ts` | `RouteKey`, `RouteIn<K>`, `RouteParams<K>`, `RouteQuery<K>`, `RouteBody<K>`, `RouteOut<K>` |
| `contract/contract.interceptor.ts` | `ContractInterceptor`: проверка входа и ответа |
| `contract/input.decorator.ts` | `@In()` — разобранный вход маршрута |
| `contract/input.parse.ts` | `parseInput(schema, value)` → `validation_failed` (перенос `parse` из `auth/http.ts`) |
| `contract/app-error.filter.ts` | `AppErrorFilter` (перенос и замена `ApiErrorFilter`) |
| `contract/index.ts` | реэкспорт |

`ContractInterceptor` и `AppErrorFilter` регистрируются как `APP_INTERCEPTOR` и `APP_FILTER` в новом `contract/contract.module.ts`, который подключается в `AppModule`. Регистрация фильтра уходит из `auth.module.ts`, а в `auth/http.ts` остаются cookie и IP.

### 2. `@Route('PATCH /v1/admin/regions/:id')`

- `K extends keyof ApiSchemas & string`, поэтому неизвестный ключ — ошибка типа.
- Декоратор делит ключ на метод и путь и применяет `RequestMapping({ method, path })` с полным путём. Затем ставит `SetMetadata(ROUTE_KEY, key)`.
- Контроллеры переходят на `@Controller()` без префикса: путь целиком живёт в ключе, ключ ищется поиском по коду, и разъехаться путь и схема не могут.
- Я выбрал полный путь в ключе, а не префикс контроллера плюс хвост: иначе правило «ключ = путь» проверялось бы только тестом, а не типом.
- `@HttpCode(...)`, guards (`@Public()`, `@Client()`, `@Staff()`) и `@UseInterceptors` остаются рядом, как сейчас.
- Служебные маршруты помечаются `@ServiceRoute('GET', '/healthz')`: метаданные `ROUTE_KEY = null`, проверки нет, тест их знает.

### 3. Вход: проверка в interceptor, значения — через `@In()`

- `ContractInterceptor` до `next.handle()` разбирает `params`, `query` и `body` по схемам маршрута, если схема у маршрута есть. Результат кладёт в `req.contractInput`, а не в `req.query`: в Express 5 его нельзя переписать.
- Param-декоратор `@In()` отдаёт `req.contractInput` с типом `RouteIn<K>`. Обработчик пишется так: `update(@In() i: RouteIn<'PATCH /v1/admin/regions/:id'>)`.
- `@Body()`, `@Param()` и `@Query()` с данными клиента в обработчиках больше не используются. Исключения: `@Headers` у вебхука и `@UploadedFile`.
- Порядок в Nest: guard → interceptor → разбор аргументов → обработчик. Поэтому 401 и 403 по-прежнему приходят раньше 400, как сейчас, когда `parse()` вызывается внутри обработчика.
- Ошибка проверки даёт тот же `AppError('validation_failed', …, 400, { fields })`, что и нынешний `parse`. Коды полей берутся из `message` схемы, если это код (`/^[a-z][a-z0-9_]*$/`), иначе `field_required`. Кабинет и админка ничего не меняют.
- Multipart (`POST /v1/attachments`): глобальный interceptor выполняется раньше `FileInterceptor`, тела ещё нет. Поэтому при `Content-Type: multipart/form-data` interceptor тело не проверяет: файл проверяет `SupportService.upload` (размер, формат), как сейчас. Схема `AttachmentUploadBody` нужна только sdk (это `FormData`).
- Альтернатива — проверять вход в самом `@In()`, при разборе аргументов, уже после multer. Я её отверг: обработчик без `@In()` молча остался бы без проверки, а задача требует проверку до обработчика для всех маршрутов.

### 4. Проверка ответа

- `next.handle().pipe(map(...))`. Пропускается, если:
  - у маршрута `response` — `z.unknown()` (PDF);
  - заголовки уже отправлены (`@Res()` без passthrough);
  - маршрут служебный.
- Ответ сверяется в том виде, в каком его получит клиент: `JSON.parse(JSON.stringify(value))`. Поэтому `Date` становится строкой, как в браузере. `undefined` (204) сверяется как `undefined`.
- Клиенту уходит исходное значение обработчика, а не результат `parse`: поведение не меняется (см. Open Questions).
- Несовпадение:
  - запись `log.error('contract_response_mismatch', { route, issues: [{ path, code }] })` — только `path.join('.')` и `issue.code` zod, без `message` (в нём бывают значения) и без `received`;
  - при `NODE_ENV === 'production'` — только журнал;
  - иначе (`development`, `test`, `staging`) — `AppError('internal', 'internal error', 500)`.
- Цена: лишняя сериализация каждого ответа. Ответы API — до сотен записей, это микросекунды. Я выбрал её, а не проверку объекта как есть: иначе пришлось бы держать схемы ответа «до JSON» и «после JSON» разными.

### 5. Фильтр ошибок

`AppErrorFilter` повторяет нынешний `ApiErrorFilter`:
- `AppError` → статус и `{ code, message, details? }`;
- `HttpException` (404 неизвестного пути, 413 multer и т. п.) → статус и код по таблице;
- остальное → `500 { code: 'internal', message: 'internal error' }`.

Добавляется одно: в журнал пишутся `name`, `message` и `stack`. Текст для человека («Что-то пошло не так. Попробуйте ещё раз») по-прежнему берётся из `@ayon/dictionary` по неизвестному коду — так тексты держатся в одном месте. Поэтому `message` в ответе остаётся машинным `internal error`, а не русским текстом из задачи.

### 6. Тест полноты контракта

`test/contract.e2e.test.js` поднимает API, обходит контроллеры через `DiscoveryService` и метаданные маршрутов и проверяет:
- у каждого метода-маршрута есть `ROUTE_KEY` или `@ServiceRoute`;
- каждый ключ `ApiSchemas` подключён ровно к одному маршруту.

Там же — сценарии спеки:
- 400 с полями;
- 401 раньше 400;
- брошенный `new Error('db password=…')` (тестовый модуль подменяет провайдер) не попадает в ответ;
- неверный ответ даёт 500 при `NODE_ENV=test` и исходный ответ при `NODE_ENV=production`.

### 7. NestJS 11

- Обновляются:
  - `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/cli` до `^11` в `app/api`;
  - `@nestjs/common` и `@nestjs/core` в обоих диспетчерах;
  - `reflect-metadata` — до версии, которую требует Nest 11.
- Что проверить:
  - `rawBody: true` (вебхук банка);
  - `res.cookie` и `clearCookie`;
  - multer 2: лимит размера по-прежнему даёт `PayloadTooLargeException`;
  - `trust proxy`;
  - `createApplicationContext` в диспетчерах.
- Проверка — полные e2e API (148), тесты диспетчеров и `pnpm build`.

## API и экраны

Новых маршрутов и экранов нет. Коды ошибок прежние: `validation_failed` 400, `unauthenticated` 401, `forbidden` 403, `internal` 500. Событий outbox изменение не добавляет.

## Risks / Trade-offs

- **Проверка ответов найдёт старые расхождения.**
  - Риск: e2e упадут на маршрутах, где обработчик отдаёт не то, что объявлено.
  - Что делаю: каждое расхождение чиню там, где ошибка. Если схема устарела — правлю схему (sdk начнёт ждать то, что реально приходит). Если обработчик отдаёт лишнее или не то — правлю обработчик. Список правок — в описании коммита.
- **Большой diff контроллеров (116 маршрутов).**
  - Риск: пропустить `parse()` или перепутать ключ.
  - Что делаю: тест полноты (решение 6) и поиск `parse(` и `@Body()`, которые должны исчезнуть из `src/modules` (кроме вебхука).
- **Express 5.**
  - Риск: тонкие отличия разбора запроса и cookie.
  - Что делаю: e2e поднимают API на `listen(0)` и ходят в него настоящим `fetch`, поэтому поймают расхождения.
- **На production неверный ответ уходит клиенту.** Выбор пользователя — «только журнал». sdk в браузере всё равно отклонит такой ответ, поэтому журнал API — основной сигнал. Разбирать его нужно по `contract_response_mismatch`.

## Open Questions

- **Убирать ли из ответов поля, которых нет в схеме.** Сейчас код отдаёт ответ обработчика как есть. Если отдавать результат `parse`, лишние поля (например, случайно попавшие внутренние) перестанут уходить клиенту, но поведение изменится сразу для всех маршрутов. Решение за пользователем, делать отдельной задачей.
