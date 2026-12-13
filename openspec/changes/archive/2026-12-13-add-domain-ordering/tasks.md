# Tasks

## 1. Данные и правила

- [x] 1.1 Схема: `domains.account_id`, `reminded_at_days`, индекс `expires_at` в `core/db/src/schema/support.ts`; типы `dns_records` только A/AAAA/CNAME/MX/TXT; `invoices.period_end` в `billing.ts`; действие `set_nameservers` в `orders.ts`; `pnpm db:generate`, миграция закоммичена, `pnpm db:migrate` проходит на чистой базе
- [x] 1.2 `core/types/src/domains/domains.types.ts` (`DomainStatus`, `DnsRecordType`, `DnsTtl`, `DnsRecordInvalidReason`) и `domains.errors.ts` (`domain_name_invalid`, `domain_zone_unsupported`, `domain_search_limited`, `domain_taken`, `registrant_incomplete`, `domain_not_renewable`, `domain_not_expired`, `domain_expiry_invalid`, `dns_record_invalid`, `dns_external_ns`, `dns_nameservers_invalid`, `task_already_done`); виды outbox `dns-changed`, `domain-expiring`, `domain-renewing`, `domain-registration-failed`; подписи и тексты ru/tg/en в `core/dictionary/src/domains/*`; `pnpm check` проходит
- [x] 1.3 `core/domain/src/domains/domain-name.rules.ts` (`normalizeDomainName`) и `domain-status.rules.ts` (`domainStatus`); unit-тесты по сценариям «Name with uppercase and zone», «Leading hyphen», «Unknown zone», «Expiring soon» и таблице статусов из design (решение 2)
- [x] 1.4 `core/domain/src/domains/dns-record.rules.ts` (`validateRecord`, `isValidNameservers`); unit-тесты: все сценарии требования «DNS records», TTL вне 300/3600/86400, 1 и 5 серверов имён
- [x] 1.5 `core/domain/src/domains/registrant.rules.ts` (`registrantContact`) и `renewal.rules.ts` (порог напоминания 30/14/3, нужно ли автопродление); unit-тесты: компания без ИНН, частное лицо без паспорта, порог 20 дней → 30, 14 → 14, уже напомнено на 14 → ничего
- [x] 1.6 Порт `core/domain/src/ports/dns-provider.ts` (`DnsProvider`, `DnsZone`) и реэкспорт; `pnpm build` для `@ayon/domain` проходит
- [x] 1.7 `core/repository/src/domains/domains.repository.ts` + `domains.types.ts`: создание домена при оплате (копия контакта с шифрованием, конфликт `fqdn` → признак «занято»), список и карточка по аккаунту, автопродление, NS, данные владельца для задачи, удаление (`#deleted`), `dueRenewals`; тест на реальной базе: в `registrant_contact_encrypted` нет открытого текста, чужой аккаунт не находит домен, удалённое имя можно создать снова
- [x] 1.8 `core/repository/src/domains/dns-records.repository.ts`: список, добавление, изменение, удаление в транзакции с событием `dns-changed`; тест на базе: событие ставится вместе с записью, при откате нет ни записи, ни события

## 2. Провайдеры

- [x] 2.1 `provider/registrar-manual`: `checkAvailability` через WHOIS (TCP 43, `REGISTRY_WHOIS_HOST`, таймаут 5 с, кэш 60 с), чистая `parseWhoisAvailability`; тесты: «No match» → свободен, ответ с данными → занят, таймаут и пустой хост → `unknown`
- [x] 2.2 `provider/dns-dev` (лог) и `provider/dns-powerdns` (`syncZone` — полный `PATCH` rrsets с созданием зоны, `deleteZone`, точка на конце имён); тест `dns-powerdns` с поддельным HTTP: тело запроса для A, CNAME, MX, TXT, повторный вызов даёт тот же запрос; подключение в `app/api/src/composition/providers.ts` по `DNS_PROVIDER`
- [x] 2.3 PowerDNS на staging в `infra/staging` (два экземпляра, первичный и вторичный по AXFR, своя база) и переменные в `.env.example`; проверка: `dig` к обоим отвечает по тестовой зоне

## 3. API

- [x] 3.1 `core/schema/src/domains/domains.schemas.ts`, `domains.routes.ts`, `POST /v1/orders/domains` в `orders.routes.ts`, маршруты админки в `services.routes.ts`; записи в `ApiSchemas`; методы в `core/sdk/src/client/`; `pnpm check` проходит
- [x] 3.2 `app/api/src/modules/domains/domains.service.ts` + `domains.controller.ts`: поиск (нормализация, зоны из каталога, занятые у AYON, регистратор, лимит 10 в минуту на аккаунт); e2e: 11-й поиск → 429, имя клиента AYON → «Занят» без вызова регистратора
- [x] 3.3 Заказ доменов в `app/api/src/modules/orders/orders.service.ts`: проверки аккаунта и данных владельца, цена зоны, `config.domainName`, оплата с баланса; `OrdersRepository.markPaidIn` создаёт строки `domains`, занятое имя проводит по «Имя занято»; e2e: два имени → один счёт на 245,00 сомони, компания без ИНН → `registrant_incomplete`, две оплаты одного имени → вторая уходит на баланс
- [x] 3.4 `app/api/src/modules/provisioning/provisioning.service.ts`: выбор `Registrar` для `kind = 'domain'`, `finishDomain` (`registered`/`renewed`/`ns_set`/`taken`, условие `state <> 'done'`, возврат на баланс, `dns-changed`, события), маршруты `complete-domain` и `registrant` с аудитом; e2e: «Domain registered», «One of two names taken» (баланс +95,00 сомони, заказ не `refunded`), «Two engineers close the same task», «Date in the past»
- [x] 3.5 Мои домены, карточка, «Продлить» (счёт `renewal` с `period_end`, повторный клик → тот же счёт, оплата с баланса), автопродление, NS (задача `set_nameservers`), удаление сотрудником; ветка `renewal` в `BillingRepository.settleInvoice`; e2e: «Renewal invoice», «Second click», «Switch to own nameservers», чужой домен → 404
- [x] 3.6 `app/api/src/modules/domains/dns.controller.ts`: записи с `validateRecord`, `dns_external_ns` при своих NS, записи «Регистрируется» недоступны; e2e: CNAME на `@` → `dns_record_invalid` с `reason = cname_root`, после возврата на DNS AYON записи на месте
- [x] 3.7 `app/provisioning-dispatcher/src/index.ts`: обработка `dns-changed` (`syncZone`/`deleteZone`) и цикл `checkDomainRenewals` раз в час (`renewals.loop.ts`); тест цикла на базе: «Enough balance» (205,00 сомони на балансе, задача, `domain-renewing`), «Not enough balance» (счёт на 95,00 сомони), «Auto-renewal switched off», повторный запуск не даёт второго списания и второго письма. Сценарии на базе проверяют `DomainsRepository.processRenewals` в `core/repository/test/domains.db.test.js`, обвязку диспетчера — `provisioning-dispatcher/test/dispatcher.test.js`
- [x] 3.8 `app/notification-dispatcher`: `handlers/domain-expiring.handler.ts`, `domain-renewing.handler.ts`, `domain-registration-failed.handler.ts`, шаблоны в `templates/`, тексты ru/tg/en, тип задачи в Telegram для доменов; тесты обработчиков: ссылки только на `APP_URL`, в `data` нет данных владельца, «Already renewed» не шлёт письмо

## 4. Экраны

- [x] 4.1 `app/web/app/(cabinet)/domains/page.tsx`: поиск и выбор по `F-Domains` (скелеты, статусы зон, лимит, нижняя панель, «Оформить» → «Заказ оформлен», подсказка о данных владельца); пункт «Домены» в меню; проверка на ширине 360 px
- [x] 4.2 «Мои домены» на той же странице: таблица, `Switch` автопродления, «Продлить» → страница счёта, «Перенести к нам», пустое состояние и ошибка загрузки
- [x] 4.3 `app/web/app/(cabinet)/domains/[id]/page.tsx`: «DNS-записи» и «Серверы имён» по `F-DNS` (диалог записи с ошибками у полей, удаление с подтверждением, свои NS скрывают таблицу, «Регистрируется»)
- [x] 4.4 Блок «Требует внимания» на `(cabinet)/page.tsx` для доменов «Скоро истекает» и «Истёк»
- [x] 4.5 `app/admin/app/(panel)/provisioning/`: строки задач по доменам, диалог «Зарегистрирован» / «Имя занято» с датой и подтверждением суммы, «Показать данные владельца», задача NS с «Готово», «Удалён из реестра» для истёкших

## 5. Проверка

- [x] 5.1 `pnpm check` и `pnpm build` проходят; `openspec validate add-domain-ordering --strict` проходит
- [ ] 5.2 Сценарии из `specs/domains` и `specs/service-provisioning` пройдены на staging: поиск, заказ двух имён, регистрация и «Имя занято», продление, автопродление (дату окончания сдвинуть в базе staging), `dig shop.<домен> @ns1.ayon.tj` не позже чем через 2 минуты после добавления записи, свои NS и возврат

## Workflow follow-up

- После слияния — `/openspec-archive-change add-domain-ordering`.
- Поправить статусы ITFORCE-424, 425 и 426 в Linear и обновить документ спеки в ITFORCE-426 по итоговым файлам изменения.
