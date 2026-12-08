/**
 * Диспетчер уведомлений: письма, Telegram и SMS-коды. API сам ничего не отправляет —
 * он только кладёт событие в outbox в той же транзакции, что и изменение.
 * Обработчики добавляются по сценарию «Добавить уведомление» (ARCHITECTURE.md §6).
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { join } from 'node:path';
import { AppModule, DB, PROVIDERS, serveHealth, type Providers } from '@ayon/api';
import { assertSchemaVersion } from '@ayon/db';
import { ModerationRepository, OtpRepository, OutboxRepository } from '@ayon/repository';
import type { OutboxEventKind } from '@ayon/types';
import { assertNoDevOtpInProduction } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';
import { sendOtpSms, sendReviewReturnedSms } from './sms';

const log = createLogger('notification-dispatcher');
const HANDLED: OutboxEventKind[] = ['service-provisioned', 'invoice-created', 'invoice-overdue', 'sms-otp-requested', 'account-review-returned'];

async function main() {
  assertNoDevOtpInProduction();
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  await assertSchemaVersion(app.get(DB));
  serveHealth(app, 'notification-dispatcher', join(__dirname, '..'));
  const outbox = new OutboxRepository(app.get(DB));
  const otp = app.get(OtpRepository, { strict: false });
  const moderation = app.get(ModerationRepository, { strict: false });
  const { sms } = app.get<symbol, Providers>(PROVIDERS);
  for (;;) {
    const batch = await outbox.claim(HANDLED, 50);
    for (const ev of batch) {
      try {
        if (ev.kind === 'sms-otp-requested') {
          const sent = await sendOtpSms(ev, otp, sms);
          log.info('sms', { challengeId: ev.aggregateId, sent }); // без номера и кода
        } else if (ev.kind === 'account-review-returned') {
          const sent = await sendReviewReturnedSms(ev, moderation, sms);
          log.info('sms', { accountId: ev.aggregateId, kind: ev.kind, sent }); // без номера
        } else {
          log.info('notify', { kind: ev.kind, aggregateId: ev.aggregateId }); // TODO(change add-notifications): письмо + Telegram
        }
        await outbox.complete(ev.id);
      } catch (e) {
        await outbox.fail(ev, e instanceof Error ? e.message : String(e));
      }
    }
    if (batch.length === 0) await new Promise((r) => setTimeout(r, 2000));
  }
}
if (require.main === module) main().catch((e) => { log.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
