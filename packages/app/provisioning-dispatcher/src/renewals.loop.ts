/**
 * Ежечасная проверка продлений доменов (change add-domain-ordering, решение 9): автопродление за 14 дней и напоминания 30/14/3.
 * Вся логика и защита от дублей — в DomainsRepository.processRenewals (FOR UPDATE SKIP LOCKED, счёт на срок); здесь — расписание.
 */
import type { RenewalRun } from '@ayon/repository';

export const RENEWALS_INTERVAL_MS = 60 * 60 * 1000;

export interface RenewalSource { processRenewals(now?: Date): Promise<RenewalRun> }

export async function checkDomainRenewals(domains: RenewalSource, now = new Date()): Promise<RenewalRun> {
  return domains.processRenewals(now);
}

/** Первый прогон — сразу при старте, дальше раз в час. Ошибка одного прогона не останавливает цикл. */
export function startRenewalsLoop(domains: RenewalSource, onError: (e: unknown) => void, intervalMs = RENEWALS_INTERVAL_MS): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await checkDomainRenewals(domains);
    } catch (e) {
      onError(e);
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
