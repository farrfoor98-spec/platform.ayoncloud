# Proposal

## Why

Клиент узнаёт о счёте, оплате и готовности сервера только из кабинета, а инженер и бухгалтер — только из админки. Задача выдачи ждёт инженера не дольше 2 часов, но о ней никто не сообщает. Сейчас `notification-dispatcher` отправляет только SMS-коды, а события `invoice-created` и `service-provisioned` пишет в лог (`TODO(change add-notifications)`).

## What Changes

- Письма клиентам по событиям outbox: счёт выставлен, оплата получена, сервер готов, счёт просрочен. Письмо приходит на языке профиля (ru / tg / en), в HTML и в текстовом виде, без паролей.
- Сообщения сотрудникам в Telegram-группу через бота: новая задача выдачи, просрочена задача выдачи, новый счёт, событие не обработано после всех повторов.
- Каждое сообщение отправляется не больше одного раза на получателя и канал, даже если событие обработано повторно.
- Ошибки доставки видны: повторы с растущей паузой, затем «Неотправленные» в админке с кнопкой «Отправить снова» и сообщение в Telegram.
- Два новых вида события: `provisioning-task-waiting` (задача ждёт инженера) и `provisioning-task-overdue`, а также `outbox-event-dead`. Событие `invoice-overdue` уже объявлено, но его никто не ставит — теперь его ставит проверка просроченных счетов.
- Не входит:
  - письма о подтверждении почты и восстановлении пароля: вход и восстановление идут по телефону и SMS-коду (`phone-verification`), такие события не нужны;
  - Telegram для клиентов и вход по коду (`add-2fa`), SMS сверх уже существующих;
  - события профиля, доменов, обращений, сотрудников и 2FA: обработчик и шаблон добавляет то изменение, которое порождает событие;
  - рассылки, маркетинг, настройка «какие письма получать» (все письма транзакционные), конструктор шаблонов в админке.

## Capabilities

### New Capabilities
- `notifications`: какие события приводят к каким сообщениям, кому, на каком языке, без каких данных и с какими гарантиями доставки; экран неотправленных в админке.

### Modified Capabilities
<!-- нет: требования service-provisioning и billing не меняются, сообщения — новая способность поверх их событий -->

## Impact

- `core/types`: виды событий `provisioning-task-waiting`, `provisioning-task-overdue`, `outbox-event-dead`.
- `core/db`: таблица `notification_log`; колонки `provisioning_tasks.overdue_notified_at`, `invoices.overdue_notified_at`; миграция.
- `core/domain`: порты `MailGateway` и `StaffChatGateway`.
- `provider/*`: `mail-dev`, `mail-smtp`, `staff-chat-dev`, `staff-chat-telegram`; выбор в `app/api/src/composition/providers.ts`.
- `core/repository`: область `notifications` (журнал отправок, неотправленные, повтор); `OutboxRepository.fail` ставит `outbox-event-dead`; поиск просроченных задач и счетов.
- `app/api`: `ProvisioningService.runTask` ставит `provisioning-task-waiting`; модуль `notifications` для админки.
- `app/notification-dispatcher`: обработчики, шаблоны писем, периодическая проверка просрочек.
- `core/dictionary`, `core/schema`, `app/admin`: тексты на 3 языках, маршруты, экран «Уведомления».
- `core/ui`: `formatMoney` переезжает в `core/dictionary`, кит реэкспортирует его (поведение не меняется).
- Переменные окружения: `MAIL_PROVIDER`, `SMTP_URL`, `MAIL_FROM`, `STAFF_CHAT_PROVIDER`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_STAFF_CHAT_ID`, `APP_URL`, `ADMIN_URL`.
- Новая зависимость: `nodemailer` (в `provider/mail-smtp`).
- Этап 2 не меняет этот код: при выдаче через Proxmox провайдер не возвращает `waiting_human`, поэтому сообщений инженерам о новой задаче нет.
