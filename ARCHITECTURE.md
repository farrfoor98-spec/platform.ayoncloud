# ARCHITECTURE.md

## 1) System Topology

```mermaid
flowchart TB
  subgraph Apps["packages/app"]
    direction LR
    Web["Кабинет (Next.js)"]
    Admin["Админка (Next.js)"]
    API["API (NestJS) /v1"]
    PD["provisioning-dispatcher"]
    ND["notification-dispatcher"]
  end
  subgraph Shared["Общие пакеты"]
    direction LR
    Core["core/* — домен"]
    Provider["provider/* — реализации портов"]
    Lib["lib/* — техническая основа"]
  end
  PG[("PostgreSQL")]
  S3[("Файлы: диск / S3 (SeaweedFS)")]
  PVE["Proxmox (этап 2)"]
  REG["Реестр .tj (WHOIS; этап 2 — EPP)"]
  PDNS["PowerDNS ns1/ns2"]
  BANK["Банк: карта/QR (после договора)"]
  TG["Telegram Bot API"]

  Web -->|"@ayon/sdk"| API
  Admin -->|"@ayon/sdk"| API
  API -->|"изменение + outbox-событие в одной транзакции"| PG
  PD -->|"claim событий SKIP LOCKED"| PG
  ND -->|"claim событий SKIP LOCKED"| PG
  API -->|"вложения обращений"| S3
  ND -->|"удаление непривязанных вложений"| S3
  PD --> Provider
  Provider -.-> PVE
  Provider -.-> REG
  Provider -.-> PDNS
  BANK -.->|"вебхук"| API
  TG -.->|"вебхук /start"| API
  API -.->|"коды входа"| TG
  Apps --> Shared
```

## 2) Runtime Composition

### API
- Корень композиции провайдеров: `packages/app/api/src/composition/providers.ts` — единственное место, где приложение знает о конкретных реализациях.
- Глобальный модуль `CoreModule` отдаёт `DB`, `PROVIDERS`, `FIELD_CRYPTO`.
- API не отправляет письма и не вызывает провайдеров медленных операций напрямую: пишет событие в outbox в той же транзакции.
- Исключение — код входа в Telegram (`providers.clientChat`, spec `two-factor`): API отправляет его сам, потому что код живёт 5 минут и повтор из очереди пришёл бы бесполезным. Сбой Bot API — 503 `telegram_unavailable`, код не сохраняется.

### Диспетчеры
- Запускают те же сервисы, что API, через `NestFactory.createApplicationContext(AppModule)`.
- Забирают пачки событий `OutboxRepository.claim(kinds)`: `FOR UPDATE SKIP LOCKED`, аренда 60 с — можно держать несколько копий.
- Успех — событие удаляется. Ошибка — повтор через 15 с × 2ⁿ (до 6 ч), после 8 попыток — dead letter (`dead_at`).
- Доставка «хотя бы один раз»: обработчики обязаны быть идемпотентными.
- `provisioning-dispatcher` забирает `provisioning-task-created` и `dns-changed`, а ещё раз в час (и при старте) проверяет продления доменов (`renewals.loop.ts`).
- `notification-dispatcher` в цикле просрочек (`overdue.loop.ts`) ещё помечает обращения без ответа больше 30 минут (`ticket-overdue`), закрывает решённые 7 дней назад (`ticket-auto-closed`) и удаляет вложения, не привязанные к сообщению за 24 часа.

### Задачи
- `task/migrator` — единственный, кто меняет схему базы в staging и production.
- `task/seed` — начальные регионы, скидки, образы ОС, дополнения и тарифы; повторный запуск безопасен (существующее не меняет).

### Проверка и выкладка (spec `delivery`)
- Проверка — `pnpm ci:local` на машине разработчика (Windows): сборка, `gitleaks`, `pnpm check`, миграции и e2e на чистых Postgres/Redis (`infra/ci/compose.yml`). Результат — статус `ci/local` у коммита; без него PR в `main` не сливается.
- Staging — сервер Ubuntu, `infra/staging/compose.yml` за Caddy. Выкладка — `pnpm deploy:staging` (только проверенный коммит `main`) → по SSH `infra/staging/deploy.sh <sha>`: сборка образов на сервере → `migrator` → перезапуск → ожидание `/healthz` до 2 минут → откат на версию из `/srv/ayon/current`.
- `GET /healthz` есть у всех приложений; `api` и диспетчеры (порт `HEALTH_PORT`) отдают ещё версию схемы и 503, если база недоступна или схема старая. При старте они сверяют схему (`assertSchemaVersion` из `core/db`) и не запускаются на старой.
- Секреты staging — `/etc/ayon/staging.env` на сервере; `DATABASE_URL` и `REDIS_URL` compose собирает из паролей. Копии базы — `infra/staging/backup.sh` (ежедневно, `age`, 14 дней; `--verify` раз в месяц).

## 3) Layer Ownership

| Слой | Что внутри | Может зависеть от | Не может |
|---|---|---|---|
| `app/*` | то, что запускается: API, диспетчеры, web, admin | core, provider, lib | другие app (исключения в `scripts/check-boundaries.mjs` с причиной) |
| `core/*` | домен: типы, схемы, база, репозитории, правила, порты, подписи, SDK | core, lib | app, provider, task |
| `provider/*` | реализации портов: ручные и автоматические | core (только `domain`, `types`), lib | `db`, `repository`, `schema` — провайдер не ходит в базу |
| `lib/*` | техника без слов о хостинге: ошибки, fetcher, шифрование, логгер, хранилище файлов | lib | всё остальное; переносится в другие проекты |
| `task/*` | разовые и плановые задачи | core, lib | app |

Правила проверяет `pnpm check:boundaries`. Имена файлов — только ASCII (`pnpm check:paths`).

### Пакеты core
- `types` — перечисления и общие типы: статусы, деньги, роли, capabilities, виды событий outbox.
- `schema` — zod-схемы API и карта `ApiSchemas`. Источник и для валидации в API, и для клиента в `sdk`.
- `db` — Drizzle-схема. Колонки `*Encrypted` и `*Hash` — только через `repository`.
- `repository` — доступ к данным; шифрование и аудит чувствительных действий внутри.
- `domain` — чистые правила (переходы статусов, цена) и **порты** `Provisioner`, `Registrar`, `PaymentGateway`.
- `dictionary` — подписи на ru/tg/en, тип не даст забыть перевод.
- `sdk` — `createAyonClient()`: типизированный клиент поверх `ApiSchemas`.
- `ui` — UI-кит: токены Tailwind 4 (`@theme`) со светлыми и тёмными значениями, компоненты на Radix, `formatMoney`, карта регионов. Зависит только от `types` и `dictionary`; подключают только `web` и `admin` (проверяет `check-boundaries`).

## 4) Data & Contract Flow

### Путь заказа (одинаковый на этапах 1 и 2)
1. Кабинет → `POST /v1/orders/vps` → заказ «ждёт оплаты», счёт, событие `invoice-created`.
2. Оплата: вебхук шлюза или подтверждение бухгалтера → `BillingRepository.recordPayment` (одна транзакция: платёж с защитой от повтора, запись в журнал и баланс; если баланса хватает — `settleInvoice`: списание, счёт «оплачен», заказ «выдаётся», услуги, задачи выдачи, события `order-paid` и `provisioning-task-created`).
3. `provisioning-dispatcher` → провайдер тарифа:
   - этап 1 `manual` → задача `waiting_human` в «Очереди выдачи»; срок — 2 ч от оплаты (`due_at` ставит `markPaidIn`);
   - этап 2 `proxmox` → ВМ создана сразу.
4. Инженер или провайдер передаёт доступы → услуга «работает», пароль зашифрован, capabilities провайдера, событие `service-provisioned` → письмо без пароля.

### Регистрация и вход клиента
1. `POST /v1/auth/otp/request` → challenge (код только как HMAC) и событие `sms-otp-requested` в одной транзакции; повтор не раньше чем через 3 минуты.
2. `notification-dispatcher` расшифровывает код, отправляет SMS через `providers.sms` и удаляет событие; истёкший или введённый код не отправляется.
3. `POST /v1/auth/otp/verify` → одноразовый токен регистрации (30 мин) → `POST /v1/auth/register`: пользователь, аккаунт (частное лицо с паспортом или компания с ИНН), пароль, cookie `ayon_sid`. 2FA включается потом в «Профиль → Безопасность».
4. Вход: `POST /v1/auth/login` (телефон или email + пароль) или код из Telegram (`telegram/request` → `telegram/verify`); при включённой 2FA — `login/totp` с кодом из приложения или резервным. SMS при входе не отправляется; сброс пароля — тем же SMS-кодом.
5. Модерация: новый аккаунт — `accounts.review_status = pending`. Клиент входит и видит статус, но маршруты с `@ApprovedAccount()` (заказ, оплата) отвечают 403 `account_not_approved`. Модератор или администратор в «Проверка клиентов» (`/v1/admin/reviews`) одобряет или возвращает с комментарием; решение — `UPDATE … WHERE review_status = 'pending'` + аудит, при возврате — событие `account-review-returned` → SMS «проверьте данные в личном кабинете» (комментарий только в кабинете). Клиент исправляет данные (`PUT /v1/accounts/current/profile`, в статусе `returned`) и отправляет снова (`POST /v1/accounts/current/submit`). Проверенный аккаунт меняет данные через «Профиль и компания» — правка возвращает его на проверку (`afterProfileEdit`), услуги не останавливаются; в статусе `pending` — 409 `profile_locked`.

### Вход сотрудника
Роли: инженер, бухгалтер, модератор (проверка данных клиентов), администратор. `POST /v1/admin/auth/login` → `next`: `change_password` (временный пароль) → `enroll` (подключить приложение) → `totp` → cookie `ayon_staff_sid`. Каждая попытка пишется в `audit_log`.

### Сессии
Непрозрачный токен в HttpOnly cookie, в базе — только SHA-256. Глобальный guard: нет сессии — 401, не та роль — 403, чужой аккаунт — 404. Изменяющий запрос с cookie требует `X-Requested-With: ayon` (его ставит `@ayon/sdk`).

### Профиль и компании (spec `account-profile`)
- `GET/PATCH /v1/profile` — имя и язык писем; смена почты — `POST /v1/profile/email` → письмо со ссылкой на новый адрес (`email_changes`, событие `email-change-requested`) → `POST /v1/profile/email/confirm`.
- `GET/POST /v1/accounts`, `GET/PATCH /v1/accounts/:id` — данные компании и банковские реквизиты (`accounts.bank_details_encrypted`, читать и писать только через `core/repository`); вторая компания — `POST /v1/accounts`, текущий аккаунт выбирается заголовком `X-Account-Id`. Реквизиты не отправляют аккаунт на проверку.
- SSH-ключи — `GET/POST/DELETE /v1/ssh-keys`, формат проверяет правило в `core/domain`.

### Регионы (spec `regions`)
- Статус региона — `live`, `build`, `plan`, `off`: заказ возможен только в `live`, `off` клиенту не показывается. Список для кабинета — `GET /v1/regions`, для админки — `GET /v1/admin/regions`.
- `PATCH /v1/admin/regions/:id` (администратор) меняет статус и заметку о запуске (до 60 символов, пустая — удаляется) и пишет событие `region-status-changed`.

### Каталог (spec `catalog`)
- Админка «Тарифы и цены» → `/v1/admin/catalog/*`: читают все сотрудники, меняет только администратор. Каждое изменение — `audit_log` с `meta { before, after }` (деньги в дирамах).
- Кабинет читает публичный `GET /v1/catalog` на сервере (`revalidate: 60`): только тарифы «Продаётся» и «Под заказ», только активные ОС.
- Цена фиксируется в заказе (`order_items`) и услуге (`services.price_monthly`, `renew_price`); смена цены в каталоге их не трогает. Тариф с заказами не удаляется, только снимается.
- При оформлении заказ вызывает `assertCheckout` из `core/domain`: снятый тариф — `409 plan_unavailable`, подорожание после показа цены — `409 price_changed`.

### Заказ (spec `ordering`)
- Цену считает только сервер: `POST /v1/orders/quote` (клиент, без записи); мастер «Новый VPS» и страница выделенного сервера показывают ответ, суммы — в сомони через `Money`.
- `POST /v1/orders/vps` и `/dedicated` (`@ApprovedAccount()`): `OrdersService` в одной транзакции проверяет тариф (`assertCheckout`), регион, ОС и дополнения (ошибка с `details.field` — шаг мастера) и вызывает `OrdersRepository.checkout`: заказ «ждёт оплаты», счёт `INV-<год>-<0042>` (последовательность `invoice_number_seq`) со сроком оплаты 3 дня, событие `invoice-created`.
- Счёт хранит снимок реквизитов клиента (`invoices.billing_snapshot`). Если баланса хватает на новый счёт, `checkout` сразу оплачивает его с баланса (`settleInvoice`), заказ уходит в выдачу, ответ — `invoice.paidFromBalance`.
- `OrdersRepository.markPaidIn(tx, orderId)` вызывает биллинг в транзакции оплаты: заказ → «выдаётся», услуги «ожидает выдачи», задачи `create`, событие `provisioning-task-created`.
- Выбор в мастере хранится в адресе страницы (и в `sessionStorage` вкладки для «Назад» браузера); черновик заказа в базе не хранится.

### Оплата (spec `billing`)
- Любой платёж идёт на баланс аккаунта (`ledger_entries` `payment`). Счёт закрывается, только когда баланса хватает на всю сумму (`canSettle` из `core/domain`): запись `charge`, счёт «оплачен», заказ в выдачу. Недоплата и переплата остаются на балансе.
- Кабинет: `GET /v1/invoices` (баланс и счета), `GET /v1/invoices/:id` (реквизиты AYON, назначение платежа, «К оплате» с учётом баланса), `GET /v1/invoices/:id/pdf` (pdfkit, шрифт Golos Text).
- Админка: `GET /v1/admin/invoices` («Платежи», неоплаченные сверху) и `GET /v1/admin/orders` («Заказы») — все сотрудники; `POST /v1/admin/invoices/:id/payments` — бухгалтер и администратор, шлюз `manual_invoice`, `external_id` = номер платёжки, аудит `billing.payment.confirmed`. Повтор платёжки → `alreadyRecorded`, второго зачисления нет.
- Реквизиты AYON — `COMPANY_*` в окружении; без них вне production показывается образец «ОБРАЗЕЦ», production не запускается.
- Корректировка — только в коде: `BillingRepository.adjust` (запись `adjustment` + аудит `billing.ledger.adjusted`).

### Выдача (spec `service-provisioning`)
- Срок задачи — `provisioningDueAt(paidAt)` из `core/domain` (`PROVISIONING_SLA_MINUTES = 120`), ставится в транзакции оплаты; `runTask` его не сдвигает.
- `ProvisioningService.finish`: задача и услуга под `FOR UPDATE`; задача уже `done` → 409 `provisioning_task_done`. Услугу `pending` инженер может выдать раньше диспетчера; `runTask` потом увидит `done` и выйдет.
- `ServicesRepository` (`core/repository/src/services`): услуги аккаунта с ходом заказа и очередь (`queued`, `running`, `waiting_human`, `failed` по сроку) — ОС и дополнения берутся из `order_items.config` через `order_items.service_id`.
- Кабинет: `GET /v1/services`, `GET /v1/services/:id` (чужая — 404 `service_not_found`), `POST /v1/services/:id/credentials/reveal` — единственное место с паролем, аудит `service.credentials.revealed`.
- Админка: `GET /v1/admin/provisioning-tasks` и `POST …/:id/complete` — `engineer`, `admin`.
- Кнопки управления сервером — по `services.capabilities`; у ручного провайдера список пуст. «Написать инженеру» — Telegram поддержки из `NEXT_PUBLIC_SUPPORT_TELEGRAM_URL` (вшивается в сборку кабинета).

### Домены (spec `domains`)
- Домен — услуга `services.kind = 'domain'` и строка `domains`; статус («Регистрируется», «Активен», «Скоро истекает», «Истёк», «Удалён из реестра», «Не зарегистрирован») не хранится, его считает `domainStatus` из `core/domain`. Зоны .tj и .com.tj — тарифы каталога `kind = 'domain'`.
- Поиск `GET /v1/domains/search`: лимит 10 в минуту на аккаунт; занятые у нас имена — без запроса к реестру; остальные — `registrar.checkAvailability` (WHOIS реестра, кэш 60 с, сбой → «проверим вручную»).
- Заказ `POST /v1/orders/domains`: несколько имён одним счётом, данные владельца шифруются в `order_items.config` (`sealRegistrant`). Оплата создаёт задачи `register`; занятое после оплаты имя — «Имя занято», сумма имени возвращается на баланс, заказ не отменяется.
- Задачи реестра (`register`, `renew`, `set_nameservers`) идут тем же путём, что выдача серверов: `runDomainTask` → регистратор; на этапе 1 ответ `waiting_human`, сотрудник закрывает задачу `POST /v1/admin/provisioning-tasks/:id/complete-domain`. Данные владельца — `GET …/:id/registrant`, аудит каждого показа.
- Продление: `POST /v1/domains/:id/renew` выставляет счёт `renewal` (повторный вызов возвращает тот же). Цикл продлений (`DomainsRepository.processRenewals`, правила в `renewal.rules.ts`): при автопродлении за 14 дней выставляет счёт и, если хватает баланса, оплачивает его (`domain-renewing`); пока продление не оплачено — напоминания `domain-expiring` за 30, 14 и 3 дня. Оплата счёта продления создаёт задачу `renew`.
- DNS: записи в `dns_records`, правила — `core/domain` (`dns-record.rules.ts`). Любое изменение пишет `dns-changed`; диспетчер собирает зону целиком и отдаёт порту `DnsProvider` (`dns-dev` — лог, `dns-powerdns` — полный `PATCH` rrsets и NOTIFY вторичному). Свои серверы имён скрывают записи и снимают зону; провайдер выбирает `DNS_PROVIDER`.
- «Удалён из реестра» — только администратор и только для истёкшего домена (`POST /v1/admin/domains/:id/delete`): имя освобождается, зона снимается.

### Обращения (spec `support`)
- Обращение — `tickets` с номером из `ticket_number_seq`, сообщения — `ticket_messages`; заметки сотрудников (`is_internal`) отсекаются в самом запросе `TicketsRepository` для клиента, чужое обращение — 404.
- Статусы и сроки — `core/domain` (`ticket-status.rules.ts`): ответ сотрудника → «Ждёт клиента», ответ клиента → «В работе»; клиент может ответить в решённое обращение 14 дней, через 7 дней после решения оно закрывается само.
- Вложения: `POST /v1/attachments` (до 5 файлов по 10 МБ; формат PNG, JPG, PDF, TXT, LOG определяется по содержимому) → `ticket_attachments` без сообщения; привязка — в транзакции сообщения. Скачивание — по подписанной ссылке на 10 минут, ответ `attachment` + `nosniff`.
- Файлы хранит `lib/storage` (`FileStorage`): `DiskStorage` для разработки, `S3Storage` для staging (SeaweedFS в compose); выбор — `STORAGE_PROVIDER`.
- Документы аккаунта (spec `identity-documents`) лежат там же, но зашифрованными (`FieldCrypto.encryptBytes`, ключ `identity/<uuid>`) и без ссылок: `GET /v1/admin/accounts/:id/documents/:documentId/file` только модератору и администратору, `GET /v1/accounts/:id/documents/:documentId/file` — владельцу аккаунта; показ — в `audit_log`. Загрузка идёт до отправки формы (`account_documents.account_id = NULL`), привязка — в транзакции формы, непривязанное удаляется через 24 часа.
- Уведомления — события `ticket-created`, `ticket-replied`, `ticket-overdue`, `ticket-auto-closed`: сотрудникам в Telegram, клиенту письмо без текста переписки.

### Клиенты в админке (spec `admin-clients`)
- Поиск `GET /v1/admin/accounts?q=`: телефон — по слепому индексу (9 цифр без кода считаются `+992`), ИНН и почта — точным совпадением, имя — `ILIKE` по `accounts.name` и имени участника через GIN-индексы `pg_trgm`. Пустой запрос — последние 50 аккаунтов.
- Колонки «Услуги», «Оплачено за год», «Баланс», «Долг» считаются в одном запросе `ClientsRepository` подзапросами по аккаунту.
- Карточка `GET /v1/admin/accounts/:id` отдаёт телефон только с маской. Полный номер и реквизиты — `POST …/reveal` (бухгалтер, администратор; правила `canRevealContacts`, `canSeeBankDetails` в `core/domain`); запись в `audit_log` — в той же транзакции, отказ — 403 без записи.
- Ограничение аккаунта — `accounts.blocked_at/blocked_reason/blocked_by`, `POST …/block|unblock` только администратор, с аудитом. Это не блокировка входа пользователя (`users`, spec `staff-auth`): вход, оплата и обращения работают, услуги не останавливаются.
- Маршруты с `@ActiveAccount()` (заказ VPS, выделенного сервера, доменов; показ пароля сервера) отвечают 403 `account_blocked`; проверка идёт раньше `@ApprovedAccount()`. Причину кабинет берёт из `/v1/auth/me` (`accounts[].blockedReason`) и показывает баннером.

### Второй фактор (spec `two-factor`)
- Шаг «Код» — сессия `mfa_pending` на 5 минут; истёкшая или неизвестная отвечает 401 `challenge_expired`. Поле одно: 6 цифр — код из приложения, иначе резервный код (`secondFactorKind`).
- Код из приложения проверяет `acceptTotpStep` (окно ±1 шаг) в `core/domain`; принятый шаг пишется в `users.totp_last_step` условным `UPDATE`, поэтому тот же код второй раз не проходит.
- Резервные коды — `backup_codes`, только HMAC (`blindIndex`); 10 штук выдаёт `totp/confirm` (клиент) и первое подключение сотрудника, перевыпуск — `POST …/backup-codes` с кодом из приложения. Использование — `UPDATE … WHERE used_at IS NULL`.
- Telegram: `telegram_links` (chat id зашифрован, поиск — слепой индекс), одноразовые токены привязки `telegram_link_tokens` (SHA-256, 15 минут), коды входа `telegram_login_codes` (HMAC, 5 минут, 5 попыток, не чаще раза в минуту). Webhook `POST /v1/telegram/webhook` проверяет `X-Telegram-Bot-Api-Secret-Token` против `TELEGRAM_WEBHOOK_SECRET` и понимает только `/start <токен>`; регистрируется один раз командой `pnpm --filter @ayon/api telegram:webhook`.
- Сброс администратором — `reset-totp { reason }` (правило `restrictReason`): одна транзакция очищает секрет и коды, закрывает сессии, пишет аудит с причиной и событие `two-factor-reset` → письмо пользователю. Привязка Telegram остаётся.

### Деньги
- Только целые дирамы. Журнал `ledger_entries` только пополняется; баланс = сумма записей (расхождения ищет `BillingRepository.findBalanceMismatches`).
- Платёж уникален по `(gateway, external_id)`.

### Контракт API (spec `api-contract`)
1. Схема в `core/schema`, запись в `ApiSchemas`.
2. Обработчик в `app/api` объявлен ключом той же карты: `@Route('PATCH /v1/admin/regions/:id')` (`src/contract/`), контроллер — `@Controller()` без префикса. Неизвестный ключ — ошибка типа.
3. `ContractInterceptor` (глобальный, после guard) разбирает `params`, `query`, `body` по схеме → `400 validation_failed` с `details.fields`; обработчик получает разобранное через `@In() i: RouteIn<'…'>`. Multipart-тело не проверяется (его разбирает `FileInterceptor` позже).
4. Ответ сверяется со схемой после JSON: несовпадение — `contract_response_mismatch` в журнале (маршрут, пути и коды, без значений); вне `NODE_ENV=production` — ещё и `500 internal`. PDF (`z.unknown()`) и ответы через `@Res()` не сверяются.
5. Служебные маршруты вне карты — `@ServiceRoute`: `/healthz`, вебхук Telegram, скачивание вложения. Тест `contract.e2e.test.js` следит, что у каждого маршрута есть одно из двух и каждый ключ карты подключён ровно раз.
6. Клиенты вызывают `ayon('GET /v1/services', {})` из `@ayon/sdk`.

## 5) Critical Invariants

1. Этап 1 и этап 2 различаются только провайдером тарифа (`plans.provisioner`). Никаких `if (manual)` вне `provider/*`.
2. Кнопки управления услугой рисуются по `services.capabilities`, а не по типу услуги.
3. Межпроцессное взаимодействие — только через outbox.
4. Пароли и персональные данные — только через `core/repository`, нигде не логируются. SMS-коды и токены сессий хранятся только как хеш.
5. Каждая новая функция — через OpenSpec-изменение; `openspec/specs` отражает текущее поведение.
6. Экраны не задают цвета и размеры значениями (`#0062d6`, `text-[13px]`) — только токены кита. Деньги — только `<Money>`/`formatMoney`, статусы — только `<StatusPill>`.

## 6) Change Playbooks

### A) Добавить провайдера (например, Proxmox)
1. `openspec/changes/add-<provider>/` — proposal, specs (что увидит клиент), design, tasks.
2. Пакет `packages/provider/<kind>-<name>`: класс реализует порт из `core/domain`; зависимости — только `domain`, `types`, `lib/*`.
3. Регистрация в `packages/app/api/src/composition/providers.ts`.
4. `capabilities()` возвращает реальные возможности — кнопки в кабинете появятся сами.
5. `pnpm check`.

### B) Перевести тариф с ручной выдачи на автомат
1. Провайдер готов и проверен на staging (playbook A).
2. Админка → «Тарифы и цены» → у тарифа `provisioner = '<id>'`.
3. Уже выданные услуги остаются на прежнем провайдере (требование `service-provisioning`).

### C) Добавить маршрут API
1. Схема в `core/schema/src/<область>/<область>.schemas.ts`, запись в `<область>.routes.ts` (попадает в `ApiSchemas`).
2. Обработчик в `packages/app/api/src/modules/<module>/` с `@Route('<тот же ключ>')` и `@In()`; `@Body()`/`@Param()`/`@Query()` и ручной разбор не нужны.
3. Если меняются данные — репозиторий в `core/repository`, событие в outbox при необходимости.

### D) Добавить уведомление
1. Вид события в `core/types` (`OutboxEventKind`) и подпись в `core/dictionary/src/notifications/notifications.labels.ts`. Событие забирает только один диспетчер: если вид уже забирает выдача, заведите отдельный вид для уведомления.
2. `OutboxRepository.enqueue(tx, kind, aggregateId)` в транзакции, которая меняет данные.
3. Обработчик `app/notification-dispatcher/src/handlers/<событие>.handler.ts`: возвращает список сообщений `{ channel, recipient, template, data }` и сам ничего не отправляет. В `data` — только то, что видно в письме: без паролей, кодов, телефонов и реквизитов. Подключить в `handlers/index.ts`, вид — в `NOTIFICATION_EVENT_KINDS` (`core/repository`).
4. Письмо — шаблон `src/templates/<шаблон>.template.ts` поверх `layout.template.ts`, тексты в `core/dictionary/src/notifications/notifications.texts.ts` на ru/tg/en (тема ≤ 60 символов); сообщение сотрудникам — `staff.template.ts`, на русском. Ссылки — только из `APP_URL` / `ADMIN_URL` и id.
5. Строка в таблице «События и сообщения» спеки `notifications`, unit-тест обработчика (кому, какой шаблон, нет секретов).
Отправку, журнал «не более одного раза», повторы и dead letter делает общий цикл `src/dispatch/dispatch.loop.ts` — его не трогать.

### E) Изменить схему базы
1. `core/db/src/schema/*.ts` → `pnpm db:generate` → миграция в `task/migrator/migrations`.
2. Повысить `EXPECTED_SCHEMA_VERSION` в `core/db/src/schema-version.ts` до номера новой миграции.
   Миграции только расширяющие (новые колонки допускают NULL), удаление — следующим релизом: так откат на staging безопасен.
3. Обновить репозитории и `Change Impact Checklist` в AGENTS.md.

### F) Добавить компонент в UI-кит
1. Сначала требование и сценарии в спеке `ui-kit` (доступность, языки, узкий экран), потом код.
2. Файл в `core/ui/src/components/`; интерактивный — с `'use client'` и на примитиве Radix, если такой есть.
3. Только токены из `tokens.css`; новый цвет — сначала токен для светлой и тёмной темы (`:root[data-theme=dark]`) с проверкой контраста (текст ≥ 4.5:1, рамки полей ≥ 3:1).
4. Подписи кнопок и сообщений — в `uiStrings` на трёх языках.
5. Экспорт в `core/ui/src/index.ts`, пример во всех состояниях на `/ui-kit`.
6. `pnpm --filter @ayon/ui build` и `next build` в `app/web`.

## 7) Known Pitfalls

1. Правки в `core/*` или `lib/*` «не видны», пока не пересобран пакет (`pnpm build`).
2. Повтор события outbox — норма, а не ошибка: обработчик обязан это выдерживать.
3. Ключи `FIELD_*` потеряны — пароли серверов не восстановить. Храните их в менеджере секретов с резервной копией.
4. Класс кита есть в коде, но не работает — в `globals.css` приложения нет `@source` на `core/ui/src`, и Tailwind его не сгенерировал.
5. Staging не стартует с `AUTH_DEV_OTP_CODE is set while NODE_ENV=production` — в `staging.env` нет `NODE_ENV=staging` (образы по умолчанию production).
6. Внутри контейнера `localhost` — сам контейнер: адреса сервисов staging — по имени (`postgres`, `redis`, `api`, `s3`).
7. multer отдаёт имя загруженного файла в latin1 — кириллица превращается в «кракозябры»; имя перекодирует `uploadedName()` в `support.service.ts`.
8. В шаблоне drizzle `sql` без join колонка `${accounts.id}` выводится без имени таблицы: в коррелированном подзапросе она связывается с внутренней таблицей, и агрегаты молча становятся нулями. Внутри подзапроса пишите `"accounts"."id"`.
9. Тест вводит `authenticator.generate(secret)` второй раз (после включения защиты или первого входа) и получает `totp_invalid` — это защита от повтора, а не ошибка. Берите код следующего шага: `totpCode(base32Decode(secret), totpStepAt(new Date()) + 1)` из `@ayon/domain`.
10. В Express 5 (NestJS 11) `req.query` только для чтения: разобранный вход живёт в `req.contractInput`, обработчик берёт его через `@In()`. Глобальный interceptor выполняется раньше `@UseInterceptors(FileInterceptor…)` маршрута — тела multipart в нём ещё нет.
