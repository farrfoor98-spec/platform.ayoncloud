/**
 * Диспетчер уведомлений: письма и Telegram. API сам ничего не отправляет —
 * он только кладёт событие в outbox в той же транзакции, что и изменение.
 * Обработчики добавляются по сценарию «Добавить уведомление» (ARCHITECTURE.md §6).
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule, DB } from '@ayon/api';
import { OutboxRepository } from '@ayon/repository';
import type { OutboxEventKind } from '@ayon/types';
import { createLogger } from '@ayon/lib-logger';

const log = createLogger('notification-dispatcher');
const HANDLED: OutboxEventKind[] = ['service-provisioned', 'invoice-created', 'invoice-overdue'];

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const outbox = new OutboxRepository(app.get(DB));
  for (;;) {
    const batch = await outbox.claim(HANDLED, 50);
    for (const ev of batch) {
      try {
        log.info('notify', { kind: ev.kind, aggregateId: ev.aggregateId }); // TODO(change add-notifications): письмо + Telegram
        await outbox.complete(ev.id);
      } catch (e) {
        await outbox.fail(ev, e instanceof Error ? e.message : String(e));
      }
    }
    if (batch.length === 0) await new Promise((r) => setTimeout(r, 2000));
  }
}
main();
