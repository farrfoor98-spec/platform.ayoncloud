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
