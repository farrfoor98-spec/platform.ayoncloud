/**
 * Диспетчер уведомлений: письма клиентам, сообщения сотрудникам в Telegram и SMS-коды (change add-notifications).
 * API сам ничего не отправляет — он только кладёт событие в outbox в той же транзакции, что и изменение.
 * Кому и что — обработчики в handlers/ (таблица «События и сообщения» в design.md); отправка — dispatch/dispatch.loop.ts.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { join } from 'node:path';
import { AppModule, DB, FIELD_CRYPTO, PROVIDERS, serveHealth, type Providers } from '@ayon/api';
import { assertSchemaVersion } from '@ayon/db';
import {
  AccountDocumentsRepository, AttachmentsRepository, BillingRepository, ModerationRepository, NOTIFICATION_EVENT_KINDS, NotificationsRepository, OtpRepository, OutboxRepository, ServicesRepository,
  TicketsRepository,
} from '@ayon/repository';
import { assertNoDevOtpInProduction } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';
import { sendOtpSms, sendReviewReturnedSms } from './sms';
import { dispatchEvent, type DispatchDeps } from './dispatch/dispatch.loop';
import { checkOverdue, OVERDUE_INTERVAL_MS } from './dispatch/overdue.loop';

const log = createLogger('notification-dispatcher');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  assertNoDevOtpInProduction();
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const db = app.get(DB);
  await assertSchemaVersion(db);
  serveHealth(app, 'notification-dispatcher', join(__dirname, '..'));
  const outbox = new OutboxRepository(db);
  const otp = app.get(OtpRepository, { strict: false });
  const moderation = app.get(ModerationRepository, { strict: false });
  const { sms, mail, staffChat, storage } = app.get<symbol, Providers>(PROVIDERS);
  const notifications = new NotificationsRepository(db, app.get(FIELD_CRYPTO)); // crypto — токен ссылки смены почты
  const deps: DispatchDeps = {
    log: notifications, data: notifications, mail, staffChat,
    urls: { app: process.env.APP_URL ?? 'http://localhost:3000', admin: process.env.ADMIN_URL ?? 'http://localhost:3001' },
  };
  const overdue = {
    services: new ServicesRepository(db), billing: new BillingRepository(db),
    tickets: new TicketsRepository(db), attachments: new AttachmentsRepository(db), storage,
    documents: new AccountDocumentsRepository(db, app.get(FIELD_CRYPTO)),
  };
  let nextOverdueCheck = 0;

  for (;;) {
    if (Date.now() >= nextOverdueCheck) {
      nextOverdueCheck = Date.now() + OVERDUE_INTERVAL_MS;
      try {
        const r = await checkOverdue(overdue);
        if (r.tasks || r.invoices || r.tickets || r.autoClosed || r.orphans || r.documents) log.info('overdue', { ...r });
      } catch (e) {
        log.error('overdue check failed', { error: e instanceof Error ? e.message : String(e) });
      }
    }

    const batch = await outbox.claim(NOTIFICATION_EVENT_KINDS, 50);
    for (const ev of batch) {
      try {
        if (ev.kind === 'sms-otp-requested') {
          const sent = await sendOtpSms(ev, otp, sms);
          log.info('sms', { challengeId: ev.aggregateId, sent }); // без номера и кода
          await outbox.complete(ev.id);
          continue;
        }
        if (ev.kind === 'account-review-returned') {
          const sent = await sendReviewReturnedSms(ev, moderation, sms);
          log.info('sms', { accountId: ev.aggregateId, kind: ev.kind, sent }); // без номера
          await outbox.complete(ev.id);
          continue;
        }
        const r = await dispatchEvent(ev, deps);
        if (r.outcome === 'done') {
          log.info('notify', { kind: ev.kind, eventId: ev.id, sent: r.sent, skipped: r.skipped }); // без адресов и текста
          await outbox.complete(ev.id);
        } else if (r.outcome === 'dead') {
          log.error('notify dead', { kind: ev.kind, eventId: ev.id, error: r.error });
          await outbox.kill(ev, r.error);
        } else {
          log.info('notify retry', { kind: ev.kind, eventId: ev.id, attempts: ev.attempts, error: r.error });
          await outbox.fail(ev, r.error);
        }
      } catch (e) {
        await outbox.fail(ev, e instanceof Error ? e.message : String(e));
      }
    }
    if (batch.length === 0) await sleep(2000);
  }
}
if (require.main === module) main().catch((e) => { log.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
