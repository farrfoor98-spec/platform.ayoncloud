import type { ServiceStatus } from '@ayon/types';
import { InvalidTransitionError } from '@ayon/lib-errors';

/** Разрешённые переходы услуги. Одна таблица на этапы 1 и 2. */
export const serviceTransitions: Record<ServiceStatus, readonly ServiceStatus[]> = {
  pending: ['provisioning', 'terminated'],
  provisioning: ['active', 'failed'],
  active: ['suspended', 'terminated'],
  suspended: ['active', 'terminated'],
  failed: ['provisioning', 'terminated'],
  terminated: [],
};

export function assertServiceTransition(from: ServiceStatus, to: ServiceStatus): void {
  if (!serviceTransitions[from].includes(to)) throw new InvalidTransitionError('service', from, to);
}

/** Срок ручной выдачи — 2 часа от оплаты (spec service-provisioning «Manual provisioning queue»). */
export const PROVISIONING_SLA_MINUTES = 120;

/** Срок задачи выдачи, созданной в момент оплаты. */
export const provisioningDueAt = (paidAt: Date): Date => new Date(paidAt.getTime() + PROVISIONING_SLA_MINUTES * 60_000);
