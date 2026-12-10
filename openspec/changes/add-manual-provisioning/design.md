# Design

## Context

- Готово в `add-phase1-order-flow`: порт `Provisioner`, `provisioner-manual` (всегда `waiting_human`), заготовка `provisioner-proxmox`, `ProvisioningService.runTask/completeByHuman`, диспетчер выдачи на outbox, `CredentialsRepository.save/reveal` с аудитом показа.
- Проверка версии схемы при старте уже есть: `assertSchemaVersion` вызывают `app/api` и оба диспетчера.
- После `add-manual-billing` оплата вызывает `OrdersRepository.markPaidIn`: услуга `pending`, задача `create`, событие `provisioning-task-created`.
- Маршруты `services` описаны в `core/schema`, но контроллеров нет; `ServiceDto` не содержит ни тарифа, ни хода заказа.
- Срок задачи сейчас ставит `runTask` как «сейчас + 2 часа», то есть от обработки диспетчером, а не от оплаты.
- ОС, дополнения и имя сервера лежат только в `order_items.config`; у услуги их нет, связь — `order_items.service_id`.
- Исходный текст спеки — документ «Спека add-manual-provisioning» в ITFORCE-423; в репозитории папки не было, изменение заведено по нему с решениями ниже. Спека `service-provisioning` и задачи 1.5, 5.3–5.5 и экраны выдачи перенесены сюда из `add-phase1-order-flow`.

## Goals / Non-Goals

**Goals:** повтор события и повторное нажатие не создают вторых доступов; пароль виден только владельцу и только по явному действию; инженер видит всё для сборки в одной строке очереди; путь не меняется на этапе 2.

**Non-Goals:** консоль, снимки, перезагрузка из кабинета (появятся с Proxmox через `capabilities`); продление, приостановка и удаление услуг; назначение задачи на конкретного инженера; письма и Telegram.

## Decisions

1. **Идемпотентность.** `runTask` выходит, если задача `done`; `finish` блокирует задачу и услугу (`FOR UPDATE`). Добавляю явную проверку: задача уже `done` → 409 `provisioning_task_done` («Доступ по этой задаче уже выдан»), до любых записей. Сейчас второй вызов падает на переходе статуса услуги с общей ошибкой.
2. **Срок — 2 часа от оплаты.** Константа `PROVISIONING_SLA_MINUTES = 120` переезжает в `core/domain/src/services`; `markPaidIn` ставит `due_at` при создании задачи в транзакции оплаты, `runTask` его не переписывает. Так срок верен, даже если диспетчер обработал событие позже, и клиент видит его сразу после оплаты.
3. **Чужая услуга → 404**, а не 403, чтобы не раскрывать существование чужих ID. Код `service_not_found`.
4. **Пароль только через `reveal`.** `GET /v1/services/:id` никогда не содержит пароля; `POST …/credentials/reveal` возвращает его и пишет аудит `service.credentials.revealed`. Пользователь, логин, порт и IP — не секрет, они в `GET /v1/services/:id` (вкладка «Доступ» показывает их и команду `ssh`).
5. **Новая область `services` в `core/repository`.** `ServicesRepository`: `listForAccount`, `getForAccount` (тариф, регион, ОС из `order_items.config`, номер заказа, `paidAt`, `dueAt` открытой задачи), `listQueue` (задачи `queued`, `waiting_human`, `failed` с клиентом, заказом, тарифом с характеристиками, регионом, ОС, дополнениями и именем). `queued` в очереди тоже: если диспетчер стоит, инженер всё равно видит оплаченный заказ; `runTask` после ручной выдачи увидит `done` и выйдет.
6. **Очередь** — `GET /v1/admin/provisioning-tasks` для `engineer` и `admin`, без страниц (очередь короткая), сортировка `due_at`, затем `created_at`. Выдача — `POST …/:id/complete` для тех же ролей. Выполненные задачи в очереди не показываются.
7. **Пароль в форме инженера обязателен**, ≥ 12 символов, кнопка «Сгенерировать» (16 символов из `crypto.getRandomValues`, без похожих символов). На этапе 1 SSH-ключей у клиента нет (`add-account-profile`), без пароля клиент не войдёт. В `ProvisionResult` пароль остаётся необязательным — Proxmox на этапе 2 может выдать доступ по ключу.
8. **Ход заказа** — `OrderProgress` «Заказ → Оплата → Установка → Доступ»; для услуги `pending`/`provisioning` текущий шаг «Установка», ориентир — `dueAt` в часах и минутах Душанбе. `dueAt` прошёл или услуга `failed` — текст «Готовим дольше обычного — инженер уже занимается».
9. **Раздел кабинета «Серверы»** (`/servers`, артборд `F-VPSList`) — VPS и выделенные серверы вместе, со столбцом «Тип» (решение владельца задачи 2026-12-10). Домены появятся в `add-domain-ordering` своим разделом.
10. **Кнопки управления — только из `capabilities`.** Компонент страницы сервера рисует «Перезагрузить», «Переустановить ОС», «Консоль» по наличию `power`, `reinstall`, `console`; у ручного провайдера список пуст, кнопок нет. Сами действия появятся с Proxmox.
11. **«Написать инженеру»** — ссылка на Telegram поддержки из `NEXT_PUBLIC_SUPPORT_TELEGRAM_URL` (`app/web`), открывается в новой вкладке; переменной нет — кнопки нет (решение владельца задачи 2026-12-10). С `add-support-tickets` (ITFORCE-427) кнопка начнёт открывать обращение по этому серверу.
12. **Слои:** выдача — `app/api` (`ProvisioningService`) + `provider/*`; доступы и списки — `core/repository`; срок — `core/domain`; экраны — `app/web`, `app/admin`. Модуль API `services`: `ServicesController` (`/v1/services`) и `AdminProvisioningController` (`/v1/admin/provisioning-tasks`).

### API

| Маршрут | Доступ | Ответ |
|---|---|---|
| `GET /v1/services` | клиент | услуги аккаунта: имя, тип, тариф, регион, статус, IP, ход заказа |
| `GET /v1/services/:id` | клиент, владелец | услуга + ОС, номер заказа, `paidAt`, `dueAt`, логин и порт (без пароля), `capabilities`; чужая → 404 |
| `POST /v1/services/:id/credentials/reveal` | клиент, владелец | `{ username, sshPort, password }`, аудит; чужая → 404 |
| `GET /v1/admin/provisioning-tasks` | `engineer`, `admin` | задачи `queued`/`waiting_human`/`failed` по сроку, всё для сборки |
| `POST /v1/admin/provisioning-tasks/:id/complete` | `engineer`, `admin` | услуга; задача уже выполнена → 409 `provisioning_task_done` |

### Экраны

| Экран | Макет | Компоненты | Состояния |
|---|---|---|---|
| Кабинет → «Обзор» | `F-Dashboard` | `OrderProgress` в «Требует внимания», `Table` услуг | нет услуг — `EmptyState` «Здесь появятся ваши серверы и домены» с кнопкой «Новый VPS» |
| Кабинет → «Серверы» | `F-VPSList` | `Table`, `StatusPill kind=service`, `CodeLine` IP | пусто — `EmptyState` |
| Кабинет → сервер | `F-Service` | `Tabs` «Обзор / Доступ», `SecretField`, `CodeLine` ssh | выдаётся — `OrderProgress` вместо доступа; кнопки только из `capabilities` |
| Админка → «Очередь выдачи» | `F-Admin` | `Table` по сроку, `Dialog` с полями IP, логин, порт, пароль, заметка | просрочено — `Badge tone=bad`; пусто — «Очередь пуста» |

## Risks / Trade-offs

- [Инженер вводит слабый пароль] → поле требует ≥ 12 символов, кнопка «Сгенерировать».
- [Один инженер не успевает за 2 часа] → сортировка по сроку, подсветка просроченных; Telegram-алерт — в `add-notifications` по событию.
- [Два инженера берут одну задачу] → вторая выдача отклоняется (решение 1); назначения на инженера нет, договариваются в чате.
- [ОС и дополнения только в `order_items.config`] → читаю через `order_items.service_id`; колонку у услуги не добавляю, пока она нужна только очереди и странице сервера.

## Open Questions

- **Адрес Telegram поддержки** для `NEXT_PUBLIC_SUPPORT_TELEGRAM_URL` не назван. Сейчас код: в `.env.example` пусто, кнопки «Написать инженеру» нет, пока адрес не задан.

## Перенос из add-phase1-order-flow

Спека `service-provisioning` и незакрытые задачи выдачи перенесены сюда; `add-phase1-order-flow` архивирован без синхронизации спек (решение владельца задачи 2026-12-10): его оплата ушла в `add-manual-billing`, заказ — в `add-vps-ordering`, регионы — в `add-regions`, UI-кит — в `add-ui-kit`.
