# Design

## Context

- **Что уже есть с add-auth.**
  - «Клиенты» в админке — список **пользователей** с ролью `client` (`GET /v1/admin/clients`, `UsersRepository.searchClients`). Телефон возвращается расшифрованным всем сотрудникам.
  - Тут же кнопки сброса второго фактора, блокировки входа (`users.blocked_at`) и паспорта (`GET /v1/admin/accounts/:id/identity`, модератор и администратор, аудит).
- **Сотрудники.** «Сотрудники» (spec `staff-auth`) работают и в это изменение не входят. Так решил владелец, см. proposal.md.
- **Данные аккаунта.**
  - Телефон — `users.phone_encrypted` + `phone_hash` (слепой индекс).
  - ИНН — открыто в `accounts.tax_id`.
  - Реквизиты — `accounts.bank_details_encrypted` (`add-account-profile`).
  - `accounts.is_blocked` есть в схеме, но нигде не читается и не пишется.
- **Деньги.** `ledger_entries` (reason `payment | charge | refund | adjustment`, дирамы), `accounts.balance_cache`, `invoices.status` (`open | paid | void`).
- **Журнал аудита.** `audit_log(actor_id, action, entity, entity_id, meta)`; поля `account_id` нет.
- **Заказ.** Маршруты заказа (`POST /v1/orders/vps|dedicated|domains`) и создание обращения помечены `@ApprovedAccount()`. Guard зовёт `assertCanOrder` из `core/domain`. Показ пароля — `POST /v1/services/:id/credentials/reveal`.

## Goals / Non-Goals

**Goals:**
- найти клиента за секунды по тому, что он называет по телефону;
- полный телефон и реквизиты не уходят с сервера к тем, кому они не нужны;
- каждый показ — в аудите;
- ограничение не ломает работающие услуги и не мешает погасить долг.

**Non-Goals:**
- материализация агрегатов;
- постраничный вывод больше 50 строк;
- автоматическое ограничение за долг;
- изменение блокировки входа и управления сотрудниками.

## Decisions

### 1. Новая область `clients`, а не расширение `auth`
Код раскладываю по папкам `clients`:
- `core/types/src/clients/clients.types.ts`, `clients.errors.ts`;
- `core/schema/src/clients/clients.schemas.ts`, `clients.routes.ts`;
- `core/dictionary/src/clients/clients.texts.ts`, `clients.labels.ts`, `clients.errors.ts`;
- `core/domain/src/clients/client-visibility.rules.ts`, `account-restriction.rules.ts`;
- `core/repository/src/clients/clients.repository.ts`, `clients.types.ts`;
- `app/api/src/modules/clients/clients.controller.ts`, `clients.module.ts`.

`UsersRepository` уже большой и отвечает за вход. Поиск по аккаунтам и карточка — другая тема.

Альтернатива: дописать `searchClients`. Отклонил: список меняет единицу с пользователя на аккаунт, старая функция становится не нужна.

### 2. Поиск — один запрос с выбором условия по виду строки
Порядок разбора запроса:
1. `normalizePhone(q)` даёт номер → ищу `users.phone_hash = hash`.
2. Есть `@` → `users.email = lower(q)`.
3. Только цифры длиной 9–12 → `accounts.tax_id = q`, а если не нашлось — как текст.
4. Иначе `accounts.name ILIKE %q%` или `users.full_name ILIKE %q%`; `%` и `_` в запросе экранирую.

Аккаунт находится, если подходит любой его участник (`account_members`). Сортировка — `accounts.created_at DESC`, лимит 50.

Для ILIKE добавляю `pg_trgm` и GIN-индексы `gin_trgm_ops` по `accounts.name` и `users.full_name`. Без них поиск по подстроке перебирает всю таблицу. Расширение есть в образе `postgres:16` (contrib) на dev, CI и staging.

Альтернатива: полнотекстовый поиск. Отклонил: имена и названия короткие, нужен поиск по части слова.

### 3. Агрегаты списка — одним запросом с подзапросами по 50 найденным id
Для найденных id одним запросом считаю:
- число услуг без `terminated`;
- `paid_year` = `SUM(amount)` по `ledger_entries` с `reason IN ('payment','refund')` за `now() - interval '12 months'`; возврат уже отрицательный;
- `debt` = `SUM(total)` по `invoices` со `status = 'open'`.

Баланс беру из `accounts.balance_cache`. Сверку с журналом уже делает `findBalanceMismatches`. Деньги — целые дирамы, в сомони переводит только `formatMoney` на экране.

Альтернатива: материализованное представление. Отклонил: на этапе 1 аккаунтов сотни.

### 4. Маска и полный телефон — на сервере
`maskPhoneForStaff('+992901234567')` → `+992 90 *** ** 67`, в `client-visibility.rules.ts`. Старая `maskPhone` для логов остаётся.

Правила ролей:
- `canRevealContacts(role)` — `accountant` и `admin`;
- `canSeeBankDetails(role)` — то же;
- `canRestrictAccount(role)` — `admin`.

Список и карточка всегда отдают телефон с маской всем ролям. Полный номер — только из `POST /v1/admin/accounts/:id/reveal` с `{ field: 'phone', userId }` или `{ field: 'bank' }`, если `canRevealContacts`, иначе 403 `forbidden`. Показ и запись в `audit_log` идут в одной транзакции:
- `client.phone.revealed`, entity `user`, `meta.accountId`;
- `client.bank.revealed`, entity `account`.

Поле реквизитов в карточке — только признак «реквизиты заполнены», и только для ролей с `canSeeBankDetails`.

Модератор, по решению владельца, видит то же, что инженер; паспорт он по-прежнему открывает, как в «Проверке клиентов».

Альтернатива: отдавать полный номер бухгалтеру сразу в карточке. Отклонил: спека требует аудит каждого показа, а открытие карточки — ещё не показ.

### 5. Журнал по аккаунту — без новой колонки
Беру записи `audit_log`, у которых:
- `entity = 'account' AND entity_id = :id`;
- или `entity = 'user' AND entity_id IN (участники)`;
- или `entity = 'service' AND entity_id IN (услуги аккаунта)`;
- или `entity = 'invoice' AND entity_id IN (счета аккаунта)`.

Сортировка `created_at DESC`, лимит 50. Отдаю действие, ФИО автора и время, `meta` не отдаю: в ней адреса IP входа. Подписи действий — `clientAuditActionLabel` в словаре, для неизвестного действия — его код.

Альтернатива: колонка `audit_log.account_id`. Отклонил: старые записи пришлось бы досчитывать, а запрос по 4 условиям на 50 строк дешёвый.

### 6. Ограничение — колонки аккаунта и отдельная метка маршрута
- **Колонки.** `accounts.blocked_at`, `blocked_reason`, `blocked_by`. Неиспользуемую `is_blocked` удаляю той же миграцией: её никто не читает, данных в ней нет.
- **Правило.** `assertAccountActive(account)` в `account-restriction.rules.ts` бросает 403 `account_blocked`, если есть `blockedAt`.
- **Декоратор.** Вызывает правило новый декоратор `@ActiveAccount()` в `auth.guard.ts`. Он ставится на `POST /v1/orders/vps`, `/dedicated`, `/domains` и `POST /v1/services/:id/credentials/reveal`. Проверка идёт раньше проверки модерации.
- **Почему не внутри `@ApprovedAccount()`.** Тот же декоратор стоит на создании обращения, а обращения при ограничении должны работать.
- **Что не трогаю.** Оплата, продление домена и `SessionGuard` остаются без изменений: вход не закрывается.
- **Действия администратора.** `POST /v1/admin/accounts/:id/block` с `{ reason }` (3–300 символов после trim, иначе `restrict_reason_length`) и `…/unblock`, только `admin`. Повторный вызов ничего не меняет и аудит не дублирует.
- **Аудит:** `account.restricted` с `meta.reason`, `account.unrestricted`.

### 7. Кабинет узнаёт об ограничении из `/v1/auth/me`
В `MeDto.accounts[]` добавляю `blockedReason: string | null`. Ограничен тот аккаунт, у которого поле не `null`.
- Общий layout кабинета показывает `Callout tone="bad"` над содержимым на каждой странице для текущего аккаунта.
- Мастер заказа и кнопка «Новый VPS» становятся недоступны.
- Кнопка «Показать пароль» остаётся. Ответ 403 показывает текст ошибки из словаря: так видно, почему пароля нет.

### 8. Удаление `GET /v1/admin/clients`
Маршрут вызывает только старый экран «Клиенты», который я заменяю. Удаляю маршрут, `ClientDto` и `UsersRepository.searchClients`. Действия над пользователями (`/v1/admin/users/:id/*`, `/accounts/:id/identity`) остаются и вызываются с вкладки «Участники».

## API

| Маршрут | Доступ | Ошибки |
|---|---|---|
| `GET /v1/admin/accounts?q=` | engineer, accountant, moderator, admin | — |
| `GET /v1/admin/accounts/:id` | те же; телефон с маской всем, `hasBankDetails` — только accountant и admin | 404 `client_not_found` «Клиент не найден» |
| `GET /v1/admin/accounts/:id/audit` | те же | 404 `client_not_found` |
| `POST /v1/admin/accounts/:id/reveal` `{ field: 'phone', userId }` \| `{ field: 'bank' }` | accountant, admin; аудит | 403 `forbidden` «Недостаточно прав»; 404 `client_not_found` (не участник, нет реквизитов) |
| `POST /v1/admin/accounts/:id/block` `{ reason }` | admin; аудит | 400 `restrict_reason_length` «Укажите причину» (поле `reason`); 403 `forbidden` |
| `POST /v1/admin/accounts/:id/unblock` | admin; аудит | 403 `forbidden` |
| `POST /v1/orders/vps`, `/dedicated`, `/domains`; `POST /v1/services/:id/credentials/reveal` | клиент | новая 403 `account_blocked` «Аккаунт ограничен. Свяжитесь с поддержкой» |
| `GET /v1/auth/me` | — | новое поле `accounts[].blockedReason` |
| ~~`GET /v1/admin/clients`~~ | удаляется | — |

Событий outbox изменение не добавляет: ограничение не шлёт письмо (см. Open Questions).

## Экраны

| Экран | Артборд | Компоненты `@ayon/ui` | Состояния |
|---|---|---|---|
| Админка → «Клиенты» (`app/admin/app/(panel)/clients/page.tsx`) | `F-AdminClients` | `PageHeader`, `Input` поиска + `Button` «Найти», `Table` (Клиент, Тип, Услуги, Оплачено за год, Баланс), `Badge` «Долг N сомони» (`bad`) и «Ограничен» (`bad`), `Money` | загрузка — строки-заглушки `animate-pulse` в `Panel`; пусто — `EmptyState` «Клиентов не найдено. Проверьте написание или ищите по телефону»; ошибка — `Callout bad` с текстом ошибки |
| Карточка клиента (`clients/[id]/page.tsx`) | макета нет — `PageHeader` + `Tabs` «Обзор / Участники / Услуги / Счета / Обращения / Журнал» | `Breadcrumbs`, `DataRow`, `Table`, `StatusPill` (services, invoice, ticket), `SecretField` для телефона и реквизитов, `Button` «Ограничить» / «Снять ограничение» | загрузка — заглушки `animate-pulse`; не найден — `EmptyState` «Клиент не найден» + ссылка «Все клиенты»; ограничен — `Callout bad` «Аккаунт ограничен: {причина}» с автором и датой; пустые вкладки — «Услуг нет», «Счетов нет», «Обращений нет», «Записей нет» |
| Диалог ограничения | макета нет — `Dialog` | `Textarea` «Причина», `Button` «Ограничить» (`danger`) | без причины — кнопка недоступна, подсказка «Укажите причину»; успех — «Аккаунт ограничен», диалог закрывается |
| Баннер в кабинете (`app/web/app/(cabinet)/layout.tsx`) | `F-Dashboard`, над заголовком страницы | `Callout tone="bad"`, ссылка «Поддержка» | только при ограничении текущего аккаунта |
| Заказ в кабинете (`order/page.tsx`, мастера VPS и dedicated, «Домены» → заказ) | существующие | `Button disabled` | при ограничении — кнопки недоступны, рядом текст «Аккаунт ограничен. Свяжитесь с поддержкой» |

## Risks / Trade-offs

- [Поиск по имени медленный на большой базе] → trgm-индексы сразу, лимит 50.
- [Миграция с `CREATE EXTENSION` на staging без прав суперпользователя] → в compose staging пользователь базы — владелец кластера. Если прав нет, миграция падает до изменения схемы, и выкладка откатывается сама (spec `delivery`).
- [Новый маршрут заказа забудет `@ActiveAccount()`] → e2e проверяет каждый маршрут `POST /v1/orders/*` на ограниченном аккаунте.
- [Удаление `is_blocked` — необратимо] → колонка пустая (`false` у всех). Перед миграцией проверяю это запросом. Если найдётся `true`, переношу в `blocked_at` с причиной «Перенесено».

## Migration Plan

1. Миграция:
   - `CREATE EXTENSION IF NOT EXISTS pg_trgm`;
   - колонки `blocked_*`;
   - `DROP COLUMN is_blocked`;
   - GIN-индексы.

   Три миграции: `0011_pg_trgm` (custom) — расширение; `0012` — колонки и индексы; `0013` — удаление `is_blocked` (отдельно: в одном шаге drizzle-kit спрашивает о переименовании). `schema-version` → 13.
2. Выкладка обычная. Откат — версия кода до изменения: новые колонки ей не мешают, `is_blocked` старый код не читает.

## Open Questions

- **Тексты не подтверждены владельцем.** «Аккаунт ограничен. Свяжитесь с поддержкой», «Аккаунт ограничен: {причина}. Свяжитесь с поддержкой», «Клиентов не найдено. Проверьте написание или ищите по телефону». Код показывает их как есть, ru/tg/en в словаре.
- **Письмо клиенту об ограничении.** Сейчас его нет: клиент узнаёт из баннера. Если нужно — отдельное событие outbox `account-restricted` в `add-notifications`.
