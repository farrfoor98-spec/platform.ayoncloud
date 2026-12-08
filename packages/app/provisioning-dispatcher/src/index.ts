/**
 * Диспетчер выдачи. Забирает события provisioning-task-created из outbox и выполняет задачи.
 * Можно запускать в нескольких копиях: claim() использует FOR UPDATE SKIP LOCKED и аренду.
 * Этап 1: ManualProvisioner сразу отдаёт задачу инженеру. Этап 2: Proxmox создаёт ВМ. Код здесь не меняется.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { join } from 'node:path';
import { AppModule, ProvisioningService, DB, serveHealth } from '@ayon/api';
import { assertSchemaVersion } from '@ayon/db';
import { OutboxRepository } from '@ayon/repository';
import { assertNoDevOtpInProduction } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';

const log = createLogger('provisioning-dispatcher');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  assertNoDevOtpInProduction();
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  await assertSchemaVersion(app.get(DB));
  serveHealth(app, 'provisioning-dispatcher', join(__dirname, '..'));
  const outbox = new OutboxRepository(app.get(DB));
  const provisioning = app.get(ProvisioningService);
  for (;;) {
    const batch = await outbox.claim(['provisioning-task-created'], 20);
    for (const ev of batch) {
      try {
        await provisioning.runTask(ev.aggregateId);
        await outbox.complete(ev.id);
      } catch (e) {
        log.error('task failed', { eventId: ev.id, taskId: ev.aggregateId, attempts: ev.attempts });
        await outbox.fail(ev, e instanceof Error ? e.message : String(e));
      }
    }
    if (batch.length === 0) await sleep(1000);
  }
}
main().catch((e) => { log.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
