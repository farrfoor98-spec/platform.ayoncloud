/**
 * Диспетчер выдачи. Забирает из outbox события provisioning-task-created (выполняет задачи) и dns-changed (публикует зоны доменов).
 * Можно запускать в нескольких копиях: claim() использует FOR UPDATE SKIP LOCKED и аренду.
 * Этап 1: ManualProvisioner и ManualRegistrar сразу отдают задачу инженеру. Этап 2: Proxmox и EPP. Код здесь не меняется.
 * Раз в час — проверка продлений доменов (renewals.loop.ts).
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { join } from 'node:path';
import { AppModule, ProvisioningService, DB, FIELD_CRYPTO, PROVIDERS, serveHealth, type Providers } from '@ayon/api';
import { assertSchemaVersion } from '@ayon/db';
import { DomainsRepository, OutboxRepository } from '@ayon/repository';
import { assertNoDevOtpInProduction } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';
import { syncDomainZone } from './dns.sync';
import { startRenewalsLoop } from './renewals.loop';

const log = createLogger('provisioning-dispatcher');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  assertNoDevOtpInProduction();
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  await assertSchemaVersion(app.get(DB));
  serveHealth(app, 'provisioning-dispatcher', join(__dirname, '..'));
  const outbox = new OutboxRepository(app.get(DB));
  const provisioning = app.get(ProvisioningService);
  const domains = new DomainsRepository(app.get(DB), app.get(FIELD_CRYPTO));
  const dns = app.get<Providers>(PROVIDERS).dns;
  startRenewalsLoop(domains, (e) => log.error('domain renewals failed', { error: e instanceof Error ? e.message : String(e) }));
  for (;;) {
    const batch = await outbox.claim(['provisioning-task-created', 'dns-changed'], 20);
    for (const ev of batch) {
      try {
        if (ev.kind === 'dns-changed') await syncDomainZone(domains, dns, ev.aggregateId);
        else await provisioning.runTask(ev.aggregateId);
        await outbox.complete(ev.id);
      } catch (e) {
        log.error(ev.kind === 'dns-changed' ? 'zone sync failed' : 'task failed', { eventId: ev.id, aggregateId: ev.aggregateId, attempts: ev.attempts });
        await outbox.fail(ev, e instanceof Error ? e.message : String(e));
      }
    }
    if (batch.length === 0) await sleep(1000);
  }
}
main().catch((e) => { log.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
