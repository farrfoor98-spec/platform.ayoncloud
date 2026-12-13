# Design

## Context

Зачем это нужно — в proposal.md. Требования — в `specs/domains` и `specs/service-provisioning`.

Что уже есть в коде:
- **Каталог:** зона домена — `plans.kind = 'domain'`. Цена регистрации за год лежит в `priceMonthly`, цена продления — в `specs.renewPrice`. Читаются через `planPrice` и `planRenewPrice` в `core/domain/src/catalog/catalog.rules.ts`. Скидка за срок для домена равна 0. Seed заводит `.tj` за 150 сомони.
- **Заказ и счёт:** `orders`, `order_items` (в `config.domainName` есть место под имя домена, `renewPrice` — снимок цены продления), `invoices` (с `kind = 'renewal'` и `serviceId`). `BillingRepository.settleInvoice` закрывает счёт с баланса и для счёта заказа вызывает `OrdersRepository.markPaidIn` — тот создаёт услуги и задачи выдачи.
- **Услуги и выдача:** в `services` уже есть `kind = 'domain'`, `autoRenew`, `renewPrice`, `paidUntil`. `provisioning_tasks.action` содержит `renew_domain`; enum задан в TypeScript, в базе это `text`. Сейчас `ProvisioningService.runTask` для любой услуги вызывает `Provisioner.create`.
- **Домены:** таблица `domains` (`serviceId`, уникальный `fqdn`, `registrantContactEncrypted`, `nameservers`, `expiresAt`) и `dns_records` (`ttl` и `priority` хранятся как `text`). Ни репозитория, ни API у них пока нет.
- **Порт `Registrar`:** `checkAvailability`, `register`, `renew`, `setNameservers`. `ManualRegistrar` на любое имя отвечает `unknown` и `waiting_human`; в `buildProviders` он уже подключён.
- **Уведомления:** обработчики `(event, deps) → Message[]` и шаблоны на ru, tg, en в `app/notification-dispatcher`. Цикл `checkOverdue` раз в минуту помечает просроченные задачи и счета.
- **Данные владельца:** у частного лица ФИО и телефон лежат в `users`, паспорт — в `accounts.identityDocumentEncrypted`. У компании — `accounts.name`, `taxId`, `legalAddress`. Заказ возможен только у аккаунта со статусом `approved`.

## Goals / Non-Goals

**Goals:**
- Домен — это та же услуга (`services`), что и сервер: заказ, счёт, оплата, очередь выдачи и уведомления идут по уже готовому пути. Отличие только в том, кто выполняет задачу (`Registrar`, а не `Provisioner`).
- На этапе 2 нужен только новый провайдер `registrar-epp` и строка в `buildProviders`. Кабинет и API не меняются.
- DNS: источник правды — база, PowerDNS только получает копию. Сбой PowerDNS не ломает сохранение у клиента.

**Non-Goals:**
- Общий механизм продления серверов. Продление по счёту и автопродление здесь сделаны только для доменов; серверы получат их отдельным изменением на тех же функциях.
- Мониторинг PowerDNS на проде: изменение прод-мониторинга.

## Decisions

### 1. Домен — услуга `services.kind = 'domain'` и строка `domains`

После оплаты `markPaidIn` уже создаёт по услуге на позицию. Для позиции-домена я добавляю в той же транзакции строку `domains`: `fqdn` из `config.domainName`, данные владельца — из позиции заказа (решение 7), `account_id` дублирую для выборок без join, `nameservers` берутся по умолчанию. Задача выдачи получает `action = 'create'`, как у сервера.

Уникальный `fqdn`: если имя уже занято у другого клиента AYON (две оплаты одного имени подряд), я не создаю строку `domains`, а сразу провожу позицию по пути «Имя занято» (решение 4) в той же транзакции оплаты. Так оплата никогда не падает на уникальном индексе. Домен, удалённый из реестра, освобождает имя: при удалении `fqdn` переименовывается в `<fqdn>#deleted-<id>`, и уникальный индекс не мешает зарегистрировать имя заново. *Альтернатива* — частичный уникальный индекс `WHERE status <> 'deleted'`. Я её отверг: статуса у `domains` нет (решение 2), а заводить его ради индекса — значит хранить один факт в двух местах.

*Альтернатива* — держать имя с момента оформления, до оплаты. Тоже отверг: неоплаченный заказ занимал бы имя на 3 дня.

### 2. Статус домена вычисляется, а не хранится

`domainStatus({ serviceStatus, expiresAt }, now)` в `core/domain/src/domains/domain-status.rules.ts`:

| Услуга | expiresAt | Статус |
| -- | -- | -- |
| `pending`, `provisioning` | — | `registering` «Регистрируется» |
| `failed` | — | `not_registered` «Не зарегистрирован» |
| `active` | > now + 30 дн. | `active` «Активен» |
| `active` | ≤ now + 30 дн. и > now | `expiring` «Скоро истекает» |
| `active` | ≤ now | `expired` «Истёк» |
| `terminated` | — | `deleted` «Удалён из реестра» |

Хранится только то, что меняют люди: статус услуги и дата окончания. «Скоро истекает» и «Истёк» переходят сами, по времени, без фоновой задачи. `services.paidUntil` у домена равен `domains.expiresAt`: обе даты пишутся в одной транзакции.

«Удалить из реестра» — действие администратора на странице задач админки: я вывел под очередью блок «Истёкшие домены» (`GET /v1/admin/domains/expired`), инженер его видит, но кнопка есть только у администратора, как в таблице API. Срок, в течение которого истёкший домен ещё можно продлить, реестр пока не назвал, поэтому автоматического удаления нет (Open Questions).

### 3. Выполнение задач по домену — через `Registrar`

`ProvisioningService.runTask` выбирает порт по `services.kind`: для `domain` — `providers.registrars.get(svc.provider)`, иначе — `provisioners`. Это ветка по виду услуги, а не по этапу, так что правило AGENTS.md («никакой логики ручной выдачи вне provider») не нарушается.

| Действие задачи | Вызов `Registrar` | Кто создаёт задачу |
| -- | -- | -- |
| `create` | `register(fqdn, 1, contact, nameservers)` | оплата заказа |
| `renew_domain` | `renew(fqdn, 1)` | оплата счёта продления или автопродление |
| `set_nameservers` (новое) | `setNameservers(fqdn, ns)` | смена серверов имён |

`waiting_human` → задача уходит в очередь со сроком 2 часа, как у серверов: `provisioningDueAt` и событие `provisioning-task-waiting` уже есть. Работу сотрудника закрывает новый маршрут `POST /v1/admin/provisioning-tasks/:id/complete-domain` с телом `{ outcome: 'registered' | 'renewed' | 'ns_set' | 'taken', expiresAt? }`. Существующий `complete` принимает доступы к серверу (`ProvisionResult`), и смешивать два тела в одной схеме я не стал. `done` от будущего `EppRegistrar` проходит через тот же `finishDomain` без человека.

Завершение работает так же, как у серверов: `UPDATE provisioning_tasks … WHERE state <> 'done' RETURNING` в транзакции. Второй инженер получает `task_already_done` («Задача уже выполнена»).

После `registered` и при возврате на NS AYON ставится событие `dns-changed` (решение 5), и зона создаётся на PowerDNS.

### 4. «Имя занято» — деньги на баланс

`finishDomain(taken)` в одной транзакции:
- услуга → `failed`, задача → `done` с `lastError = 'domain_taken'`;
- запись в журнале `ledger_entries` `reason = 'refund'` на `+order_items.price` (`invoiceId` — счёт заказа), обновление `balanceCache`;
- событие `domain-registration-failed` (имя, сумма в дирамах, `accountId`).

Заказ остаётся в «выдаётся» (перехода в «выполнен» в коде пока нет и для серверов); в `refunded` он уходит, только если все позиции вернулись на баланс. *Альтернатива* — сразу перевести заказ в `refunded` — неверна для заказа из нескольких имён, где остальные зарегистрированы.

### 5. DNS — свой PowerDNS, синхронизация зоны через outbox

Новый порт `core/domain/src/ports/dns-provider.ts`:

```ts
interface DnsProvider { readonly id: string; syncZone(zone: DnsZone): Promise<void>; deleteZone(fqdn: string): Promise<void>; }
```

`DnsZone` содержит имя, NS AYON и все записи домена. Провайдеры: `provider/dns-powerdns` (HTTP API PowerDNS, `PATCH /api/v1/servers/localhost/zones/<fqdn>` с полным набором `rrsets`, зона создаётся при первом вызове) и `provider/dns-dev` (пишет в лог). Выбор — переменная `DNS_PROVIDER = dev | powerdns`, как у `SMS_PROVIDER`.

Изменение записи → в той же транзакции событие `dns-changed` (`aggregateId` = id домена). `provisioning-dispatcher` забирает `['provisioning-task-created', 'dns-changed']`, читает текущее состояние домена и вызывает `syncZone`. При своих NS или удалении домена вызывается `deleteZone`. Синхронизация всей зоны идемпотентна, поэтому повтор после сбоя или два события подряд безопасны. Ошибка PowerDNS → `outbox.fail` с нарастающей задержкой. Первые повторы укладываются в 2 минуты из спеки, после `maxAttempts` событие уходит в dead, и об этом сообщает уже готовое событие `outbox-event-dead`.

*Альтернатива* — писать в PowerDNS прямо из запроса API. Я её отверг: при сбое PowerDNS запрос клиента падает, а повтора нет.

PowerDNS — authoritative-сервер (образ `powerdns/pdns-auth-49:4.9.20`), данные — SQLite в своём томе у каждого экземпляра, к базе приложения не привязаны. Два экземпляра: `ns1` — первичный с HTTP API, `ns2` — вторичный. Зону на `ns2` создаёт autoprimary по NOTIFY от `ns1` и забирает по AXFR. Адреса в сети `dns` фиксированные, потому что autoprimary, `also-notify` и `allow-axfr-ips` задаются IP. После каждого изменения провайдер вызывает `PUT …/notify`, иначе первичный разошлёт NOTIFY только в своём минутном цикле. Связку я проверил локально тем же `compose.yml`: зона и её изменение появляются на обоих серверах за 3 с. На staging один IP, поэтому наружу `ns1` слушает 53, а `ns2` — 5353; на проде `ns1` и `ns2` должны быть разными адресами.

### 6. Правила записей — чистая функция

`validateRecord(record, existing): { ok: true } | { ok: false; reason }` в `core/domain/src/domains/dns-record.rules.ts`. `reason` ∈ `ipv4`, `ipv6`, `cname_root`, `cname_conflict`, `mx_priority`, `txt_length`, `name`, `ttl`, `hostname`. Ошибка API — `dns_record_invalid` с `details.reason`, а текст у поля берётся из словаря по `reason`. TTL — одно из 300, 3600, 86400.

`dns_records.ttl` и `priority` хранятся как `text`. Я оставил их текстом: миграции в проекте только расширяющие (ARCHITECTURE.md, playbook E), а смена типа колонки ломает откат. Перевод в число и обратно — в `DnsRecordsRepository`. Из перечисления `type` (оно есть только в TypeScript) я убрал NS, SRV и CAA. Значения CNAME и MX (имя хоста) хранятся без точки на конце; точку добавляет провайдер.

### 7. Данные владельца

`registrantContact(account, owner)` в `core/domain/src/domains/registrant.rules.ts` возвращает либо `{ kind: 'person', fullName, phone, passport }`, либо `{ kind: 'company', name, taxId, legalAddress }`, либо список пропущенных полей. Перед оформлением проверяется: аккаунт `approved` (`account_not_approved`, текст уже есть) и полнота данных (`registrant_incomplete` с `details.missing: ('tax_id' | 'legal_address' | 'passport' | 'phone')[]`); текст подсказки выбирается по первому пропущенному полю. Адрес частного лица не требуется: реестр его не просит (мой выбор подтверждён).

При оформлении `DomainsRepository.sealRegistrant` расшифровывает паспорт и телефон, собирает контакт и шифрует его целиком; зашифрованный контакт лежит в позиции заказа (`order_items.config.registrant`), а при оплате копируется в `registrantContactEncrypted` без расшифровки. Так оплата (`markPaidIn`, она статическая и ключей не знает) не зависит от шифрования, а реестр получает данные на момент оформления. Расшифровка — только в `DomainsRepository.registrationTask(id)` для экрана задачи, право — `engineer` и `admin`. Контакт не попадает в `outbox.payload`, в журнал уведомлений и в логи.

### 8. Поиск доступности

`DomainsService.search(q)`:
1. `normalizeDomainName(q)` → метка без зоны или ошибка `domain_name_invalid` / `domain_zone_unsupported`;
2. зоны из каталога: `plans.kind = 'domain'`, в продаже и публичные;
3. имена, уже занятые в `domains` (без `#deleted`), — сразу `taken`;
4. для остальных — `registrar.checkAvailability(fqdns)`.

`ManualRegistrar.checkAvailability` делает WHOIS-запрос (TCP 43) к `REGISTRY_WHOIS_HOST` с таймаутом 5 с. Ответ, в котором есть строка «No match» / «not found», означает свободное имя, иначе — занятое; нет ответа или пустой хост → `unknown`. Ответ кэшируется в памяти процесса на 60 с. Разбор ответа вынесен в чистую функцию `parseWhoisAvailability(text)` с тестами на сохранённых ответах реестра.

Лимит — 10 поисков в минуту на аккаунт, скользящее окно в памяти процесса API (`domain_search_limited`, 429). Пока на staging и проде одна копия API, этого достаточно (Risks).

Какой регистратор отвечает: на этапе 1 `registrars.get('manual')`. Услуга запоминает `provider` из `plans.provisioner` зоны — так же, как сервер.

### 9. Продления — ежечасная проверка в provisioning-dispatcher

Отдельный пакет `task/domain-renewals` с cron потребовал бы нового расписания в инфраструктуре. Вместо него я сделал цикл `checkDomainRenewals(now)` в `provisioning-dispatcher` раз в час, по образцу `checkOverdue`. Метод `DomainsRepository.dueRenewals(now)` работает по доменам `active` с `expiresAt ≤ now + 30 дн.`:

- **Напоминания.** Порог — последний наступивший из 30/14/3, то есть наименьший из тех, до которых уже дошли (20 дней → 30, 14 → 14). Если он меньше `reminded_at_days` (или тот пуст) и продление не оплачено, ставится событие `domain-expiring` и `reminded_at_days = порог`, всё в одной транзакции (`FOR UPDATE SKIP LOCKED`). Получение новой даты окончания сбрасывает `reminded_at_days` в `NULL`.
- **Автопродление** (`services.autoRenew = 'on'`, ≤ 14 дн.). Если нет открытого или оплаченного счёта продления на текущий `expiresAt` (в `invoices` хранится `periodEnd`), система выставляет счёт `kind = 'renewal'` и сразу пробует `settleInvoice`. Хватило баланса — задача `renew_domain` и событие `domain-renewing`; не хватило — счёт остаётся открытым и попадает в напоминание. Так «не больше одного раза за срок» держится на счёте, а не на отдельном флаге.
- **«Продление оплачено»** = есть счёт `renewal` со статусом `paid` и `periodEnd` = текущий `expiresAt`.

`settleInvoice` получает ветку для `kind = 'renewal'`: создать задачу `renew_domain` по `serviceId` и событие `provisioning-task-created`. Это же покрывает ручное «Продлить», когда счёт оплачен переводом.

В `invoices` добавляется колонка `period_end` (на какую дату окончания выставлено продление).

### 10. Уведомления

Новые виды outbox и обработчики в `app/notification-dispatcher/src/handlers/`:

| Событие | Кто ставит | Письмо |
| -- | -- | -- |
| `domain-expiring` | проверка продлений | «{домен} истекает {дата}» + цена продления + ссылка на домен или открытый счёт |
| `domain-renewing` | автопродление с баланса | «Домен {домен} продлевается» |
| `domain-registration-failed` | «Имя занято» | «Не удалось зарегистрировать {домен}» + сумма, зачисленная на баланс + ссылка на «Домены» |
| `dns-changed` | изменение записей и NS | — (его забирает только provisioning-dispatcher) |

В `data` писем — имя домена, дата, сумма в дирамах и id для ссылки (`${APP_URL}/domains/<id>` или `/invoices/<id>`). Данных владельца там нет. Регистрация и продление проходят через задачи, поэтому сотрудникам в Telegram уже приходит `provisioning-task-waiting`; в текст для домена добавляется тип задачи.

### 11. Слои и файлы

| Код | Слой и файл |
| -- | -- |
| Перечисления (`DomainStatus`, `DnsRecordType`, `DnsTtl`), коды ошибок | `core/types/src/domains/domains.types.ts`, `domains.errors.ts` |
| Виды событий | `core/types/src/outbox/outbox.types.ts` |
| Подписи, тексты экранов и ошибок ru/tg/en | `core/dictionary/src/domains/domains.labels.ts`, `domains.texts.ts`, `domains.errors.ts` |
| Схемы и маршруты | `core/schema/src/domains/domains.schemas.ts`, `domains.routes.ts` → `ApiSchemas` |
| Схема базы | `core/db/src/schema/support.ts` (`domains`, `dns_records`), `orders.ts` (действие `set_nameservers`), `billing.ts` (`period_end`) |
| Правила | `core/domain/src/domains/domain-name.rules.ts`, `domain-status.rules.ts`, `dns-record.rules.ts`, `registrant.rules.ts`, `renewal.rules.ts` |
| Порт DNS | `core/domain/src/ports/dns-provider.ts` |
| Репозитории | `core/repository/src/domains/domains.repository.ts`, `dns-records.repository.ts`, `domains.types.ts` |
| Провайдеры | `provider/registrar-manual` (WHOIS), `provider/dns-powerdns`, `provider/dns-dev` |
| API | `app/api/src/modules/domains/domains.controller.ts`, `domains.service.ts`, `dns.controller.ts`, `domains.module.ts`; `modules/orders` (заказ доменов); `modules/provisioning` (ветка `domain`, `complete-domain`) |
| Диспетчеры | `app/provisioning-dispatcher/src/index.ts` (`dns-changed`, цикл продлений); `app/notification-dispatcher/src/handlers/domain-*.handler.ts`, `templates/domain-*.template.ts` |
| SDK | `core/sdk/src/client/` — методы домены и DNS |
| Экраны | `app/web/app/(cabinet)/domains/page.tsx`, `domains/[id]/page.tsx`; блок на `(cabinet)/page.tsx`; `app/admin/app/(panel)/provisioning/` |
| Инфраструктура | `infra/staging` — PowerDNS ×2; `.env.example` |

### API

| Маршрут | Доступ | Назначение | Ошибки |
| -- | -- | -- | -- |
| `GET /v1/domains/search?q=` | клиент | статусы и цены по зонам | `domain_name_invalid`, `domain_zone_unsupported`, `domain_search_limited` (429) |
| `POST /v1/orders/domains` `{ names: string[1..10] }` | клиент, аккаунт из `X-Account-Id` | заказ регистрации на 1 год | `account_not_approved` (403), `registrant_incomplete`, `domain_taken`, `plan_unavailable`, `price_changed` |
| `GET /v1/domains` | клиент | мои домены: имя, статус, дата окончания, NS, автопродление | — |
| `GET /v1/domains/:id` | клиент | домен, NS, открытый счёт продления | 404 |
| `POST /v1/domains/:id/renew` | клиент | счёт на продление (или уже открытый) | `domain_not_renewable`, 404 |
| `PATCH /v1/domains/:id` `{ autoRenew }` | клиент | автопродление | 404 |
| `PUT /v1/domains/:id/nameservers` `{ mode: 'ayon' } \| { mode: 'custom', hosts[2..4] }` | клиент | свои NS или DNS AYON; задача `set_nameservers` | `dns_nameservers_invalid`, 404 |
| `GET /v1/domains/:id/records` | клиент | записи | `dns_external_ns`, 404 |
| `POST /v1/domains/:id/records` | клиент | новая запись | `dns_record_invalid` (+`reason`), `dns_external_ns`, 404 |
| `PATCH /v1/domains/:id/records/:recordId`, `DELETE …` | клиент | изменить, удалить | то же |
| `GET /v1/admin/provisioning-tasks` | engineer, admin | очередь: у задач по доменам `domain`, `taskKind` | 403 |
| `GET /v1/admin/provisioning-tasks/:id/registrant` | engineer, admin | данные владельца для регистрации; аудит `domain.registrant.viewed` | 403, 404 |
| `POST /v1/admin/provisioning-tasks/:id/complete-domain` | engineer, admin | `registered` / `renewed` / `ns_set` / `taken` | `task_already_done`, `domain_expiry_invalid`, 403 |
| `GET /v1/admin/domains/expired` | engineer, admin | истёкшие домены для кнопки «Удалён из реестра» на странице задач | — |
| `POST /v1/admin/domains/:id/delete` | admin | «Удалён из реестра» | `domain_not_expired`, 403 |

Чужой домен даёт 404 — так же, как чужой сервер.

### Экраны

| Экран | Артборд | Компоненты `@ayon/ui` | Состояния |
| -- | -- | -- | -- |
| «Домены» — поиск | `F-Domains` | `Input` + `Button` «Проверить», строки зон с `Badge` («Свободен» success, «Занят» neutral, «Проверим вручную» warn) и `Money`, нижняя панель «Выбрано доменов: N» с итогом и `Button` «Оформить» | ищем — строки-скелеты; ошибка имени — текст у поля; лимит — `Callout warn` «Слишком много проверок. Попробуйте через минуту»; нет данных владельца — `Callout warn` с текстом из спеки и ссылкой «Профиль и компания» |
| «Мои домены» | `F-Domains` | `Table` (Домен, Статус `Badge`, Истекает, DNS, Автопродление `Switch`, «Продлить»), кнопка «Перенести к нам» (Telegram поддержки) | загрузка — скелет; пусто — `EmptyState` «Доменов пока нет — найдите имя выше»; ошибка — `Callout danger` «Не удалось загрузить домены» |
| «Заказ оформлен» | как у VPS | существующая страница с номером счёта | «Оплачено с баланса» или «Оплатить до …» |
| «DNS-записи» | `F-DNS` | `Table` записей (Тип, Имя, Значение, TTL, Приоритет), `Dialog` «Новая запись» (`Select` типа и TTL, `Input`), подтверждение удаления, блок «Серверы имён» (`Radio` «DNS AYON» / «Свои», 2–4 `Input`) | свои NS — таблица скрыта, `Callout info` «Домен использует ваши серверы имён — записи управляются там»; «Регистрируется» — `Callout info` «Записи станут доступны после регистрации»; ошибка записи — у поля; сохранено — `Toast` «Запись сохранена» |
| «Обзор» → «Требует внимания» | `F-Dashboard` | существующий блок, строка «{домен} истекает через N дней» / «{домен} истёк» с кнопкой «Продлить» | — |
| Админка → «Очередь выдачи» | `F-Admin` | те же строки с типом «Регистрация» / «Продление» / «Серверы имён» · домен; `Dialog` с `DateInput` «Дата окончания» и кнопками «Зарегистрирован» / «Имя занято» (с подтверждением «Вернуть {сумма} сомони на баланс клиента?»); для NS — список и «Готово» | данные владельца — по кнопке «Показать данные владельца»; повторное закрытие — «Задача уже выполнена» |

## Risks / Trade-offs

- [WHOIS реестра ограничивает частоту или меняет формат ответа] → кэш 60 с, лимит 10 поисков в минуту на аккаунт, при непонятном ответе — `unknown` («Проверим вручную»). Сотрудник всё равно проверяет имя при регистрации, так что ошибка поиска стоит только задержки, а не денег.
- [Лимит поиска в памяти процесса] → верен для одной копии API. При горизонтальном масштабировании его нужно перенести в Redis, который уже есть в `infra`.
- [PowerDNS — новый сервис] → два экземпляра (первичный и вторичный по AXFR), синхронизация повторяется через outbox, dead-события видны в «Уведомлениях». Мониторинг `dig` на проде — отдельное изменение.
- [Сотрудник ошибся датой окончания] → дата должна быть позже текущей; исправление — повторной задачей продления, аудит `domain.expiry.set` с прежней и новой датой.
- [Автопродление списало деньги, а реестр отказал] → задача остаётся у сотрудника. Вернуть деньги можно уже готовой корректировкой бухгалтера (`adjustment`); отдельной кнопки нет.
- [Переименование `fqdn` при удалении из реестра] → поиск и уникальность считают удалённым всё, что содержит `#deleted`, и это правило собрано в одной функции репозитория.

## Migration Plan

1. Миграция (`pnpm db:generate`): `domains.account_id` (допускает NULL, код пишет всегда), `domains.reminded_at_days integer`, `invoices.period_end timestamptz`, индекс `domains (expires_at)`. Расширяющая — старый код её не замечает.
2. PowerDNS на staging, затем переменные `DNS_PROVIDER=powerdns`, `PDNS_API_URL`, `PDNS_API_KEY`, `REGISTRY_WHOIS_HOST` в секретах staging. Без них API работает с `dns-dev` и поиском `unknown`.
3. Выкладка API, диспетчеров, web и admin одной версией (как сейчас).
4. Откат: прошлая версия приложений; новые колонки не мешают. Зоны в PowerDNS остаются и не вредят.

## Open Questions

- Сколько дней после окончания истёкший домен ещё можно продлить в реестре .tj и что реестр требует от владельца сверх того, что мы собираем. Сейчас код разрешает продление, пока сотрудник не отметил домен «Удалён из реестра», и автоматически ничего не удаляет; от частного лица собираются ФИО, телефон и паспорт. Когда реестр ответит, срок станет настройкой зоны, а удаление — шагом проверки продлений.
- Точный формат ответа WHOIS реестра .tj на свободное имя. `parseWhoisAvailability` написан по общему шаблону («No match» / «not found»); образцы ответов нужно снять с `REGISTRY_WHOIS_HOST` на staging и добавить в тесты.
- Возврат денег, если автопродление списано, а реестр отказал. Сейчас — корректировка бухгалтера; нужна ли кнопка в задаче, решим по первым случаям.
