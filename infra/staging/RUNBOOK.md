# Staging: настройка и проверка сценариев этапа 1

Инструкция к задаче ITFORCE-477. Подготовка сервера — в [README.md](README.md). Здесь — что выставить после неё, в каком порядке проверять и как отмечать сценарии.

Как пользоваться:
- шаги 1–3 выполняются один раз;
- маршруты 4–15 идут по порядку: каждый следующий использует данные предыдущего (сотрудников, клиента, заказ);
- в приложении — полный список сценариев всех спек; отмечайте их по ходу маршрутов.

Сценарии с пометкой «(тест)» — отказы, гонки и проверка базы. Вручную их на staging не воспроизвести; их покрывают e2e в `pnpm ci:local`, поэтому они отмечаются по зелёному статусу `ci/local` у коммита, который выкачен.

## 1. Команды на сервере

Все команды — под пользователем `deploy`. Для краткости:

```bash
sudo -iu deploy
SHA=$(cat /srv/ayon/current)
dc() { TAG=$SHA docker compose -p ayon-staging --env-file /etc/ayon/staging.env -f /srv/ayon/src/$SHA/infra/staging/compose.yml "$@"; }
psql_ayon() { dc exec -T postgres psql -U ayon ayon "$@"; }
```

- журнал API: `dc logs -f api`;
- журнал уведомлений: `dc logs -f notification-dispatcher`;
- журнал выдачи: `dc logs -f provisioning-dispatcher`;
- версия: `curl -s http://127.0.0.1:4000/healthz` — номер коммита и версия схемы.

## 2. Настройка (один раз)

### 2.1 GitHub: защита `main` (add-ci-deploy 1.1)

GitHub → репозиторий → Settings → Rules (или Branches) → правило для `main`:
- слияние только через pull request, одно одобрение;
- обязательный статус `ci/local`;
- прямая запись и force push запрещены, в том числе для администраторов.

### 2.2 Telegram-бот и группа сотрудников (add-notifications 5.1)

Важно соблюдать порядок. Пока у бота установлен webhook (шаг 2.5), `getUpdates` не работает. Поэтому id группы получите до установки webhook.

1. Создайте бота в @BotFather (или возьмите существующий): токен → `TELEGRAM_BOT_TOKEN`, имя без `@` → `TELEGRAM_BOT_USERNAME`.
2. Добавьте бота в группу сотрудников и напишите в группе любое сообщение.
3. На своей машине выполните:
   ```bash
   curl -s "https://api.telegram.org/bot<токен>/getUpdates"
   ```
   В ответе `message.chat.id` группы — отрицательное число. Оно → `TELEGRAM_STAFF_CHAT_ID`.
4. Канал о выкладках и копиях (по желанию): тем же способом → `TELEGRAM_DEPLOY_CHAT_ID`.

### 2.3 Почта (add-notifications 5.2)

- `MAIL_PROVIDER=smtp`, `SMTP_URL`, `MAIL_FROM` в `/etc/ayon/staging.env`.
- Домен из `MAIL_FROM` должен разрешать этот SMTP-сервер:
  - SPF — запись TXT домена с `include:` сервера отправки;
  - DKIM — ключ, который выдаёт почтовый сервис, в TXT `<селектор>._domainkey`;
  - DMARC — `_dmarc` TXT, например `v=DMARC1; p=none; rua=mailto:<ящик>`.
- Через Gmail SMTP с адресом `no-reply@ayon.tj` DMARC не пройдёт: Gmail подписывает своим доменом. Для `ayon.tj` нужен сервис, который подписывает DKIM-ом этого домена, либо `MAIL_FROM` на домене самого SMTP-сервиса.
- Проверка: отправьте любое письмо (например, «Сменить почту» в профиле) на Gmail. В Gmail → «Показать оригинал» должно быть `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`.

### 2.4 Остальные переменные `/etc/ayon/staging.env`

| Переменная | Зачем | Без неё |
|---|---|---|
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | первый администратор (`seed.sh`) | администратор не создаётся |
| `SUPPORT_TELEGRAM_URL` | кнопка «Написать инженеру» на странице сервера | кнопки нет |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` (`openssl rand -hex 24`) | вложения обращений | загрузка файлов не работает |
| `PDNS_API_KEY` (`openssl rand -hex 24`) | DNS-записи доменов | публикация DNS не работает |
| `REGISTRY_WHOIS_HOST` | поиск доменов по WHOIS реестра .tj | «Проверим вручную» |
| `COMPANY_*` | реквизиты AYON в счетах | счета с пометкой «ОБРАЗЕЦ» |
| `CLIENT_CHAT_PROVIDER=telegram`, `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 32`) | вход клиента по коду из Telegram | маршрут 13 — только без Telegram |

`SUPPORT_TELEGRAM_URL` и `PUBLIC_API_URL` вшиваются в сборку кабинета: после их изменения нужна новая выкладка, а не просто перезапуск.

После правки: `pnpm deploy:staging` (на Windows) или на сервере `/srv/ayon/repo/infra/staging/deploy.sh <sha>`.

### 2.5 Webhook бота для входа по коду (add-2fa)

Telegram принимает webhook только по `https`. Пока API открыт по `http://<IP>:4000`, вход по коду из Telegram на staging не проверить.

1. Направьте домен на сервер, например `api.staging.ayon.tj` (запись A), и задайте `API_ADDRESS=api.staging.ayon.tj`. Caddy сам получит сертификат. После этого `PUBLIC_API_URL=https://api.staging.ayon.tj` и новая выкладка.
2. Установите webhook — один раз:
   ```bash
   dc exec -e API_URL=https://api.staging.ayon.tj api node packages/app/api/dist/scripts/telegram-webhook.js
   ```
   Ожидается `Webhook установлен: https://api.staging.ayon.tj/v1/telegram/webhook`.
3. Проверка: `curl -s "https://api.telegram.org/bot<токен>/getWebhookInfo"` → `url` совпадает, `last_error_message` пуст.

## 3. Первая выкладка и начальные данные

1. `pnpm deploy:staging` → в терминале и в канале команды — успешная выкладка; `/healthz` показывает новый коммит.
2. `sudo -u deploy /srv/ayon/repo/infra/staging/seed.sh` — регионы, скидки за срок и первый администратор.
3. Войдите в админку администратором из `SEED_ADMIN_*`: смена пароля → подключение приложения-аутентификатора → сохранить 10 резервных кодов.

## 4. Выкладка и копии — spec `delivery`

- [ ] PR с намеренно сломанной спекой → `pnpm ci:local` → статус `ci/local` = failure, кнопка слияния недоступна.
- [ ] Новый коммит в PR без запуска проверки → статус ожидается, слить нельзя.
- [ ] `git push origin main` → отказ сервера.
- [ ] Файл `.env` с `FIELD_ENCRYPTION_KEY` в PR → `ci:local` падает на `gitleaks` с файлом и строкой.
- [ ] `pnpm deploy:staging` при незелёном `main` → «<sha> не прошёл проверку ci/local — выкладка отменена».
- [ ] Две выкладки одновременно → вторая: «Выкладка уже идёт — попробуйте позже».
- [ ] Неверная переменная в `staging.env` (например, пустой `FIELD_ENCRYPTION_KEY`) → через 2 минуты откат на предыдущую версию и сообщение в канале. После проверки верните значение.
- [ ] Копии:
  - `ls /srv/ayon/backups` — есть копия за сегодня;
  - `infra/staging/backup.sh --verify` → «копия от <дата>: восстановлена, миграции ок (N миграций)».

## 5. Сотрудники — spec `admin-clients` (раздел «Сотрудники»), `staff-auth`

Администратор создаёт в «Сотрудники» четырёх человек с временными паролями: инженер, бухгалтер, модератор, второй администратор. Каждый входит в своём окне (инкогнито или другой браузер): смена пароля → аутентификатор → резервные коды.

Дальше маршруты ссылаются на эти роли.

## 6. Регионы — spec `regions`

- [ ] Администратор: «Регионы» — скрыть регион → в кабинете на карте входа его нет; в админке он виден.
- [ ] Худжанд: «Строится» с заметкой «Запуск весной 2027» → на карте кабинета заметка видна. «Работает» → заметки нет, регион доступен в мастере.
- [ ] Заметка длиной 61 символ → «Не длиннее 60 символов».
- [ ] Инженер открывает «Регионы» → нет доступа.
- [ ] Кабинет на таджикском → подписи статусов на таджикском.

## 7. Каталог — spec `catalog`

Администратор заводит тариф VPS в Душанбе, образ ОС, дополнение «Резервные копии», скидку за 3 месяца.
- [ ] Инженер пытается изменить цену → отказ; бухгалтер видит каталог только на чтение.
- [ ] Цена 0 или отрицательная, значение вне диапазона → текст ошибки под полем.
- [ ] Скидка выше лимита → отказ.
- [ ] Снять тариф, по которому есть заказ, → «снят с продажи», удаления нет. Тариф без заказов удаляется.
- [ ] Остальное — по ходу маршрута 8 (открытый мастер).

## 8. Клиент: регистрация и модерация — spec `client-onboarding`, `phone-verification`, `account-moderation`

SMS на staging не отправляются (`SMS_PROVIDER=dev`). Код из SMS смотрите в журнале: `dc logs api | grep sms-dev`.

- [ ] Регистрация компании (ИНН 9 цифр) → статус «На проверке»; заказ отклоняется с «Заказ доступен после проверки данных».
- [ ] Модератор: «Проверка клиентов» → вернуть с комментарием → клиент видит комментарий, исправляет ИНН, отправляет снова.
- [ ] ИНН «12345» → «ИНН должен состоять из 9 цифр».
- [ ] Модератор одобряет → в журнале аудита запись с модератором.
- [ ] Инженер открывает очередь проверки → нет доступа.
- [ ] Второй клиент — частное лицо (паспорт), его не одобряйте: он нужен для сценариев «не одобрен».

## 9. Заказ и оплата — spec `ordering`, `billing`

- [ ] Мастер «Новый VPS» на ширине 360 px (DevTools): 4 шага, «Назад» сохраняет выбор, цена на экране равна цене в счёте.
- [ ] Регион «Планируется» в мастере недоступен; ОС, несовместимая с тарифом, не предлагается.
- [ ] Пока мастер открыт, администратор поднимает цену → при оформлении — новая цена и предупреждение; снимает тариф → понятный текст, заказ не создан.
- [ ] Оформить 3 месяца с резервными копиями → счёт `INV-<год>-<номер>`, срок оплаты 3 дня, PDF скачивается, таджикское название компании в PDF читается.
- [ ] Бухгалтер: «Платежи» → подтвердить перевод суммой меньше счёта → предупреждение; затем доплата → счёт оплачен, заказ уходит в выдачу.
- [ ] Тот же номер платёжки второй раз → отказ, деньги не зачислены дважды.
- [ ] Переплата → остаток на балансе. Следующий заказ при достаточном балансе сразу уходит в выдачу («Balance covers the new order»).
- [ ] Клиент и инженер не могут подтвердить оплату. Чужой счёт по прямой ссылке → не найден.
- [ ] «Заказы» в админке: новый заказ виден, поиск по номеру счёта, фильтр по статусу.
- [ ] Просроченный счёт — вместо ожидания 3 дней:
  ```bash
  psql_ayon -c "UPDATE invoices SET due_at = now() - interval '1 minute' WHERE number = 42;"   # 42 — номер из INV-<год>-0042
  ```
  → в кабинете «Просрочен», клиенту письмо (маршрут 15).
- [ ] Продление после подорожания (`catalog` «Renewal after a price rise») → счёт продления по новой цене.

## 10. Выдача — spec `service-provisioning`

- [ ] После оплаты: в «Очереди выдачи» задача со сроком 2 часа от оплаты; клиент видит статус «Ожидает выдачи».
- [ ] Бухгалтер открывает очередь → нет доступа.
- [ ] Инженер вводит неверный IP → ошибка под полем; верный → сервер «Работает».
- [ ] Клиент: «Показать пароль» → пароль виден, в аудите запись. Пароль чужого сервера → не найден.
- [ ] Повторная выдача того же доступа → 409.
- [ ] Просрочка — `psql_ayon -c "UPDATE provisioning_tasks SET due_at = now() - interval '1 minute' WHERE id = '…';"` → задача подсвечена, сообщение в группе сотрудников.
- [ ] Кнопка «Написать инженеру» ведёт на `SUPPORT_TELEGRAM_URL`. Кнопок управления сервером нет: у ручного провайдера список возможностей пуст.

## 11. Домены и DNS — spec `domains`

- [ ] Поиск: `Example.TJ` → приводится к нижнему регистру; `-abc.tj` и неизвестная зона → текст ошибки; свободный и занятый домены. Если `REGISTRY_WHOIS_HOST` пуст → «Проверим вручную».
- [ ] Частое повторение поиска → «Слишком много проверок. Попробуйте через минуту».
- [ ] Неодобренный клиент, компания без ИНН и частное лицо без паспорта → заказ отклонён с текстом из спеки.
- [ ] Заказ двух имён → инженер регистрирует оба; одно «занято» → возврат на баланс.
- [ ] DNS: A, AAAA, CNAME, MX и TXT публикуются, проверка: `dig @<IP сервера> <имя> A`. CNAME на корне, MX без приоритета, неверный IPv4 или IPv6, длинный TXT → ошибки.
- [ ] Свои NS и возврат на NS AYON; один NS → отказ.
- [ ] Продление:
  ```bash
  psql_ayon -c "UPDATE domains SET expires_at = now() + interval '29 days' WHERE fqdn = 'example.tj';"
  ```
  → письмо-напоминание; счёт продления, повторный клик не создаёт второй счёт; с балансом — продлён сразу.

## 12. Обращения — spec `support`

Нужен S3: `S3_*` из шага 2.4.
- [ ] Новое обращение по домену с файлом PNG → в группе сотрудников сообщение, файл скачивается по ссылке. Ссылка через 10 минут → истекла.
- [ ] Тема короче минимума, файл больше 10 МБ, запрещённый тип, шестой файл → тексты ошибок.
- [ ] Инженер отвечает → письмо клиенту без текста переписки; заметка для сотрудников клиенту не видна.
- [ ] Назначение на коллегу; бухгалтер открывает очередь → нет доступа.
- [ ] Ожидание ответа больше 30 минут:
  ```bash
  psql_ayon -c "UPDATE tickets SET waiting_since = now() - interval '31 minutes' WHERE id = '…';"
  ```
  → одно напоминание в группе.
- [ ] «Решено» 7 дней назад → автозакрытие; ответ клиента в течение 14 дней снова открывает обращение, через 20 дней — нет. Время сдвигайте полем `resolved_at` или `last_staff_reply_at` в `tickets` — по тексту сценария.

## 13. Профиль, вход и двухфакторная защита — spec `account-profile`, `client-auth`, `two-factor`

- [ ] Профиль:
  - язык писем;
  - пустое имя → ошибка;
  - смена почты: письмо на новый адрес; ссылка повторно → «ссылка недействительна»; адрес занят → текст.
- [ ] Компания:
  - реквизиты меняются без повторной проверки;
  - после правки адреса проверенной компании аккаунт снова «На проверке»;
  - вторая компания и переключатель аккаунта;
  - счёт, выставленный до правки, остаётся со старыми реквизитами.
- [ ] SSH-ключи:
  - вставлен закрытый ключ → отказ;
  - короткий RSA → отказ;
  - дубликат → отказ;
  - верный ключ сохраняется.
- [ ] Смена пароля:
  - неверный текущий пароль 5 раз → «Слишком много попыток. Попробуйте через 15 минут»;
  - после смены пароля сессия на втором устройстве закрыта.
- [ ] Вход:
  - по телефону и по почте;
  - сотрудник в кабинете → отказ;
  - восстановление пароля по SMS.
- [ ] 2FA приложением (настоящий Google Authenticator или аналог):
  - включение → 10 кодов один раз;
  - вход с кодом;
  - тот же код второй раз → «Код не подошёл. Проверьте время на телефоне и введите новый код»;
  - резервный код → вход, осталось 9; тот же резервный код → «Этот код уже использован»;
  - через 5 минут на шаге кода → «Время на ввод кода вышло. Войдите снова»;
  - новый набор кодов заменяет старый.
- [ ] Telegram (после шага 2.5):
  - привязка по кнопке → бот отвечает;
  - ссылка через 15 минут → истекла;
  - «Получить код в Telegram» → код в боте → вход; при включённом приложении после кода из Telegram ещё шаг с кодом приложения;
  - неверный код 5 раз → новый код нужен;
  - повтор раньше чем через минуту → ожидание;
  - поддельный запрос на webhook без секрета → 401:
    ```bash
    curl -s -o /dev/null -w '%{http_code}' -X POST https://api.staging.ayon.tj/v1/telegram/webhook -H 'content-type: application/json' -d '{}'
    ```
- [ ] Сброс 2FA администратором: без причины → «Укажите причину»; с причиной → письмо пользователю, сессии закрыты.

## 14. Клиенты в админке — spec `admin-clients`

- [ ] Поиск по телефону (9 цифр без +992), ИНН, имени; запрос без совпадений — пустой список с пояснением.
- [ ] Карточка: долг и «Оплачено за год» совпадают со счетами; вкладка «Журнал».
- [ ] Инженер: телефон с маской, блока реквизитов нет. Бухгалтер: «Показать» телефон и реквизиты → запись в журнале.
- [ ] Ограничение: без причины → ошибка; не администратор → нет кнопки; с причиной → клиент видит баннер, заказ и показ пароля отклонены, оплата долга работает; снятие ограничения.

## 15. Уведомления — spec `notifications`

Письма проверяются в настоящем ящике, сообщения сотрудникам — в группе из шага 2.2.
- [ ] По ходу маршрутов 6–12 пришли: счёт создан, оплата получена, сервер готов (без пароля), новая задача выдачи, просрочка выдачи, просроченный счёт, смена статуса региона.
- [ ] Письмо клиенту с языком «Тоҷикӣ» — на таджикском.
- [ ] Имя сервера вида `example.com` в письме не превращается в ссылку.
- [ ] Неотправленные — неверный `SMTP_URL` и новое событие (например, счёт). После исчерпания повторов (до 6 часов) или сразу при ошибке адреса — на экране «Уведомления» в админке видна неудача. Вернуть `SMTP_URL`, нажать «Отправить снова» → письмо пришло один раз.
- [ ] Письмо читается в почтовом клиенте без HTML (текстовая часть).

## Когда всё пройдено

Отметьте пункты в ITFORCE-477. Если сценарий не прошёл — отдельная задача со ссылкой на ITFORCE-477, номером сценария из приложения и шагами. tasks.md в архиве не правятся: они фиксируют состояние на момент архива.

## Приложение: все сценарии спек

Собрано из `openspec/specs/*/spec.md`. Текст сценария (WHEN/THEN и точные тексты) — в спеке. «(тест)» — проверяется e2e в `pnpm ci:local`.

### `delivery`

- Merge gate
  - [ ] Failing check
  - [ ] Check was not run
  - [ ] Direct push
- Local CI check
  - [ ] Integration tests on a clean database (тест)
  - [ ] Uncommitted changes
- Staging deploy
  - [ ] Successful deploy
  - [ ] Commit without check
  - [ ] Migration fails (тест)
  - [ ] Deploy already running
- Health check and rollback
  - [ ] New version does not start
  - [ ] Schema mismatch (тест)
- Secrets outside the repository
  - [ ] Key committed by mistake
- Database backups
  - [ ] Monthly restore check (тест)

### `regions`

- Region status gates ordering
  - [ ] Order in a live region
  - [ ] Order in a region under construction
- Region visibility for clients
  - [ ] Hidden region
  - [ ] Planned region in the picker
- Admin changes region status
  - [ ] Opening a new region
  - [ ] Staff member without admin role
  - [ ] Admin sees hidden regions
- Launch note for upcoming regions
  - [ ] Note on a region under construction
  - [ ] Note hidden after launch
  - [ ] Note too long
- Region labels in three languages
  - [ ] Tajik interface

### `catalog`

- Plan statuses
  - [ ] Withdraw a plan with active services
  - [ ] Delete a plan with orders
  - [ ] Delete a plan without orders
  - [ ] Plan on request
- Price changes do not touch existing orders and services
  - [ ] Price raised while an invoice is unpaid
  - [ ] Renewal after a price rise
- Price and availability are checked at checkout
  - [ ] Price raised while the wizard is open
  - [ ] Price lowered while the wizard is open
  - [ ] Plan withdrawn while the wizard is open
  - [ ] Plan withdrawn after checkout
- Server plan configuration
  - [ ] Invalid price
  - [ ] Value out of range
- Domain zone configuration
  - [ ] Zone without renewal price
- OS compatibility
  - [ ] Image switched off
  - [ ] Image not compatible with a plan
- Period discounts
  - [ ] Discount shown in the wizard
  - [ ] Discount above the limit
- Public catalog
  - [ ] New plan appears
  - [ ] Withdrawn plan is hidden
- Catalog changes are restricted and audited
  - [ ] Engineer tries to change a price
  - [ ] Accountant views the catalog
  - [ ] Price history

### `client-onboarding`

- Registration starts with phone confirmation
  - [ ] New number confirmed
  - [ ] Registration form left open too long
  - [ ] Number already registered
- Private person registration data
  - [ ] Missing passport
  - [ ] Under 18
- Company registration data
  - [ ] Wrong tax id
- Email is required and unique
  - [ ] Email already used
  - [ ] Invalid email
- Password at registration
  - [ ] Short password
- Offer acceptance
  - [ ] Offer not accepted
- Account creation
  - [ ] Company registers
  - [ ] Double submit
- Optional two-factor setup after registration
  - [ ] Client enables 2FA
  - [ ] Client skips 2FA
- Personal data protection
  - [ ] Database inspection (тест)
  - [ ] Admin finds client by phone
  - [ ] Engineer opens client card

### `phone-verification`

- Phone number format
  - [ ] Number with spaces
  - [ ] Foreign number
- One-time code
  - [ ] Code requested
  - [ ] Old code after resend
  - [ ] Expired code
- Resend interval
  - [ ] Resend too early
  - [ ] Resend after three minutes
  - [ ] IP limit
- Code attempt limit
  - [ ] Wrong code
  - [ ] Attempts exhausted
- Development test code
  - [ ] Developer registers any number
  - [ ] Production
  - [ ] Test code enabled in production config
- Code secrecy
  - [ ] Database inspection (тест)

### `account-moderation`

- New account goes to moderation
  - [ ] Company registers
- Ordering requires approval
  - [ ] Pending client tries to order
  - [ ] Pending client logs in
  - [ ] Approved client orders
- Moderation queue
  - [ ] Moderator opens queue
  - [ ] Moderator opens private person
  - [ ] Engineer opens queue
- Moderator approves account
  - [ ] Approve
- Moderator returns account with a comment
  - [ ] Return with comment
  - [ ] Empty comment
- Client fixes data and resubmits
  - [ ] Resubmit
  - [ ] Wrong tax id on resubmit
  - [ ] Edit while pending
  - [ ] Email in correction form
- Only one decision per submission
  - [ ] Two moderators at once (тест)
- Moderation is audited
  - [ ] Decision recorded
- Approved account data change
  - [ ] Approved account edits data
  - [ ] Nothing changed

### `ordering`

- Price quote in somoni
  - [ ] Three months with a backup addon
  - [ ] Price shown equals price charged
  - [ ] Price raised after the quote
  - [ ] Price in the request is ignored (тест)
- Checkout validates account, plan, region and OS
  - [ ] Account not approved yet
  - [ ] Region not live
  - [ ] OS not compatible
- Order lifecycle
  - [ ] Skipping payment
- Invoice on checkout
  - [ ] Checkout
  - [ ] Two checkouts at once (тест)
  - [ ] Client details change after checkout
- Paid order creates services
  - [ ] Two servers in one order
  - [ ] Failure during processing (тест)
- Order wizard
  - [ ] Going back keeps choices
  - [ ] Plan withdrawn while the wizard is open
  - [ ] No plans on sale
- Dedicated server order
  - [ ] Build on request
- Checkout pays from balance
  - [ ] Balance covers the new order

### `billing`

- Payment idempotency
  - [ ] Duplicate bank notification (тест)
  - [ ] Accountant enters the same payment order twice
- Append-only ledger
  - [ ] Correction of a mistake
  - [ ] Balance matches the ledger (тест)
- Manual transfer confirmation
  - [ ] Accountant confirms a transfer
  - [ ] Client cannot confirm
  - [ ] Engineer cannot confirm
  - [ ] Invoice is already paid
- Balance closes the invoice
  - [ ] Paid less than the invoice
  - [ ] Remainder paid later
  - [ ] Overpayment
  - [ ] Failure in the middle (тест)
- Transfer details on the invoice
  - [ ] Client opens an unpaid invoice
  - [ ] Partially paid invoice
  - [ ] Overdue invoice
  - [ ] Invoice is paid while the page is open
  - [ ] Someone else's invoice
- Invoice PDF
  - [ ] Download invoice PDF
  - [ ] Tajik company name
- Client invoices list
  - [ ] Unpaid invoice in the list
  - [ ] No invoices
- Admin payments screen
  - [ ] Search by invoice number
  - [ ] Smaller amount warning
- Admin orders list
  - [ ] New order appears
  - [ ] Filter by status

### `service-provisioning`

- Provider chosen by plan
  - [ ] Plan switched to automation (тест)
- Manual provisioning queue
  - [ ] Paid VPS waits for an engineer
  - [ ] Overdue task
  - [ ] Accountant opens the queue
- Engineer sees what to build
  - [ ] Engineer opens a task
- Completing provisioning
  - [ ] Engineer issues access
  - [ ] Invalid address
  - [ ] Two engineers complete the same task (тест)
- Credential storage
  - [ ] Database leak (тест)
- Password reveal
  - [ ] Owner reveals the password
  - [ ] Another account
- Actions follow provider capabilities
  - [ ] Manually provisioned server
- At-least-once dispatch without duplicates
  - [ ] Dispatcher restarts mid-task (тест)
- Client sees provisioning progress
  - [ ] Server is being prepared
  - [ ] Engineer missed the deadline
- Client services list
  - [ ] Active server in the list
  - [ ] No services yet
- Domain tasks in the queue
  - [ ] Mixed queue
- Completing a domain task
  - [ ] Date in the past
  - [ ] Two engineers close the same task (тест)

### `domains`

- Domain name rules
  - [ ] Name with uppercase and zone
  - [ ] Leading hyphen
  - [ ] Unknown zone
- Availability search
  - [ ] Free and taken
  - [ ] Registry does not answer
  - [ ] Zone not on sale
- Search rate limit
  - [ ] Too many searches
- Registrant data
  - [ ] Company without TIN
  - [ ] Person without passport
  - [ ] Account not approved
- Registrant data storage
  - [ ] Engineer opens a registration task
  - [ ] Company renamed after registration
- Registration order
  - [ ] Two names in one order
  - [ ] Name taken by another AYON client during checkout
- Registration after payment
  - [ ] Domain registered
- Name taken after payment
  - [ ] One of two names taken
- Domain lifecycle
  - [ ] Expiring soon
  - [ ] Deleted from registry
- Manual renewal
  - [ ] Renewal invoice
  - [ ] Second click
  - [ ] Renewal completed
- Auto-renewal from balance
  - [ ] Enough balance
  - [ ] Not enough balance
  - [ ] Auto-renewal switched off
- Renewal reminders
  - [ ] Reminder at 30 days
  - [ ] Already renewed
- DNS records
  - [ ] CNAME on the root
  - [ ] CNAME next to another record
  - [ ] Invalid IPv4
  - [ ] Invalid IPv6
  - [ ] MX without priority
  - [ ] TXT too long
- DNS publication
  - [ ] Record published
  - [ ] Name server briefly down (тест)
- Custom nameservers
  - [ ] Switch to own nameservers
  - [ ] Only one nameserver
  - [ ] Back to AYON
- Domain access by account
  - [ ] Another account

### `support`

- Create a ticket
  - [ ] New ticket about a domain
  - [ ] Subject too short
  - [ ] Someone else's service
- Attachments
  - [ ] File too large
  - [ ] Forbidden type
  - [ ] Sixth file
  - [ ] Link expired
- Conversation and statuses
  - [ ] Engineer replies
  - [ ] Client answers
- Internal notes
  - [ ] Note hidden from client
- Reopen and auto-close
  - [ ] Reply within 14 days
  - [ ] Reply after 20 days
  - [ ] Client silent for a week
- Staff queue
  - [ ] Waiting too long
  - [ ] Waiting clients first
- Overdue reminder
  - [ ] One reminder per wait
- Assignment
  - [ ] Assign to a colleague
- Staff learn about tickets
  - [ ] New ticket in Telegram
  - [ ] Reply email has no text
- Access to tickets
  - [ ] Foreign ticket
  - [ ] Accountant opens the queue
- Ticket data storage
  - [ ] File name in storage (тест)

### `account-profile`

- Personal details
  - [ ] Change email language
  - [ ] Empty name
  - [ ] Company contact renames
- Email change request
  - [ ] Request sent
  - [ ] Address taken
  - [ ] Same address
  - [ ] Wrong password
- Email change confirmation
  - [ ] Confirmed change
  - [ ] Expired or used link
  - [ ] Address taken meanwhile
- Company details
  - [ ] Invalid TIN
  - [ ] Approved company changes address
- Bank details
  - [ ] Change bank account
- Bank details storage and display
  - [ ] Database inspection (тест)
  - [ ] Another client's account
- Issued invoices keep details
  - [ ] Details changed after invoice
- Additional company
  - [ ] Add company
- Account switching
  - [ ] Switch account
  - [ ] Ordering for unapproved company
- SSH key format
  - [ ] Private key pasted
  - [ ] Short RSA key
  - [ ] Not a key
- SSH key list
  - [ ] Key added
  - [ ] Duplicate key
  - [ ] Too many keys
  - [ ] Empty list

### `client-auth`

- Client login with password
  - [ ] Login by phone
  - [ ] Login by email
  - [ ] Wrong password
  - [ ] Unknown login
  - [ ] Blocked client
  - [ ] Staff in client cabinet
- Client login lockout
  - [ ] Too many attempts
- Client two-factor login
  - [ ] 2FA enabled
  - [ ] Wrong app code
- Client manages two-factor protection
  - [ ] Enable later
  - [ ] Disable without code
  - [ ] Lost authenticator
- Password reset by SMS
  - [ ] Reset password
  - [ ] Unknown number
  - [ ] Reset with 2FA
- Password change
  - [ ] Wrong current password
  - [ ] Too many wrong current passwords
  - [ ] Other sessions closed
- Client secrets protection
  - [ ] Database inspection (тест)

### `staff-auth`

- Staff login with password and TOTP
  - [ ] Successful login
  - [ ] Wrong password
  - [ ] Unknown email
  - [ ] Wrong TOTP code
- TOTP enrollment on first login
  - [ ] First login
- Staff login lockout
  - [ ] Too many attempts
- Staff are created only by an administrator
  - [ ] Admin creates engineer
  - [ ] Admin creates moderator
  - [ ] Engineer tries to create staff
  - [ ] Short password
- Temporary password must be changed
  - [ ] First login password change
- Administrator resets and blocks staff
  - [ ] Reset TOTP
  - [ ] Block staff
  - [ ] Last administrator
- Staff secrets protection
  - [ ] Database inspection (тест)
- Staff login is audited
  - [ ] Failed login recorded

### `auth-sessions`

- Client session lifetime
  - [ ] Active client on remembered device
  - [ ] Idle client
  - [ ] Device not remembered
- Staff session lifetime
  - [ ] End of shift
- Logout
  - [ ] Logout then reuse token
- Session revocation on block
  - [ ] Blocked during session
- Session token secrecy
  - [ ] Database leak (тест)
- Authentication required
  - [ ] Anonymous order
  - [ ] Public regions
- Role-based access
  - [ ] Client calls admin route
  - [ ] Engineer confirms payment
- Account membership
  - [ ] Another client's server

### `two-factor`

- Backup codes issued on enable
  - [ ] Codes shown once
  - [ ] New set replaces the old
  - [ ] Codes left
- Backup code at sign-in
  - [ ] Backup code accepted
  - [ ] Used backup code
- App code is not accepted twice
  - [ ] Replayed code
- Sign-in step expires
  - [ ] Step expired
- Telegram linking
  - [ ] Link
  - [ ] Expired link
  - [ ] Chat already linked
- Telegram sign-in
  - [ ] Code from bot
  - [ ] Telegram not linked
  - [ ] Wrong code five times
  - [ ] Telegram with app protection
- Bot accepts only genuine updates
  - [ ] Forged update
- Administrator reset requires a reason
  - [ ] Admin resets 2FA
  - [ ] Reset without reason
- Second-factor secrets storage
  - [ ] Database inspection (тест)

### `admin-clients`

- Client search
  - [ ] Search by phone
  - [ ] Search by tax id
  - [ ] Nothing found
- Client list columns
  - [ ] Debt in the list
  - [ ] Paid for the year
- Client card
  - [ ] Open a card
  - [ ] Unknown account
- Client audit tab
  - [ ] Audit tab
- Phone visibility by role
  - [ ] Engineer opens a card
  - [ ] Accountant reveals phone
  - [ ] Engineer requests reveal directly
- Bank details visibility by role
  - [ ] Accountant reveals bank details
  - [ ] Engineer has no bank block
- Reveal is audited
  - [ ] Phone reveal in audit
- Account restriction by administrator
  - [ ] Restrict without reason
  - [ ] Not an administrator
  - [ ] Lift restriction
- Restricted account for the client
  - [ ] Restrict for non-payment
  - [ ] Password reveal in restricted account
- Restriction keeps services running
  - [ ] Pay debt while restricted
  - [ ] Other account of the same person

### `notifications`

- Event to message mapping
  - [ ] Server is ready
  - [ ] Invoice created
  - [ ] Payment received
  - [ ] Region status changed
- Staff learn about provisioning work
  - [ ] New provisioning task
  - [ ] Task overdue
  - [ ] Automatic provisioning (тест)
- Overdue invoice reminder
  - [ ] Invoice not paid in time
  - [ ] Invoice paid before the due date
- No secrets in messages
  - [ ] Server ready email
- Links only to AYON
  - [ ] Hostname looks like a link
- Recipient language
  - [ ] Tajik client
- Send at most once
  - [ ] Dispatcher restarted after sending (тест)
  - [ ] One of two recipients failed (тест)
- Retry on temporary failures
  - [ ] SMTP down for two hours
- Failed deliveries are visible
  - [ ] Wrong address
- Admin retries failed notifications
  - [ ] Admin retries after fixing SMTP
  - [ ] Nothing failed
  - [ ] Engineer opens the screen
- Email format
  - [ ] Text-only mail client
- Personal data in the delivery log
  - [ ] Admin looks at a failed email

### `api-contract`

- Request checked against the contract
  - [ ] Field too long
  - [ ] Required field missing
  - [ ] Wrong id in the path
- Access checked before the contract
  - [ ] Not signed in
  - [ ] Wrong role
- Internal errors do not leak
  - [ ] Database error text hidden (тест)
  - [ ] Known error keeps its code
- Response checked against the contract
  - [ ] Mismatch on staging (тест)
  - [ ] Mismatch on production (тест)
- Contract mismatch log contains no data
  - [ ] Mismatch in a client card (тест)
