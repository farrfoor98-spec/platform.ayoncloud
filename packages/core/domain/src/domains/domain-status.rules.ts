/**
 * Статус домена для клиента (spec domains → Domain lifecycle). Не хранится, а считается: «Скоро истекает» и «Истёк»
 * наступают сами по времени (design, решение 2).
 */
import type { DomainStatus, ServiceStatus } from '@ayon/types';
import { DAY } from '../shared/time';

/** «Скоро истекает» — до окончания меньше 30 дней. */
export const DOMAIN_EXPIRING_DAYS = 30;

/** Целых дней до окончания, с округлением вверх: 20,3 дня → 21; прошедшая дата → 0 или меньше. */
export function daysUntil(expiresAt: Date, now: Date): number {
  return Math.ceil((expiresAt.getTime() - now.getTime()) / DAY);
}

export function domainStatus(d: { serviceStatus: ServiceStatus; expiresAt: Date | null }, now: Date): DomainStatus {
  switch (d.serviceStatus) {
    case 'pending':
    case 'provisioning':
      return 'registering';
    case 'failed':
      return 'not_registered';
    case 'terminated':
      return 'deleted';
    default: {
      if (!d.expiresAt) return 'registering';
      const ms = d.expiresAt.getTime() - now.getTime();
      if (ms <= 0) return 'expired';
      return ms <= DOMAIN_EXPIRING_DAYS * DAY ? 'expiring' : 'active';
    }
  }
}

/** Продлить можно «Активен», «Скоро истекает» и «Истёк» (до удаления из реестра). */
export const canRenewDomain = (s: DomainStatus) => s === 'active' || s === 'expiring' || s === 'expired';
/** Записи DNS есть у зарегистрированного домена, пока он не удалён из реестра. */
export const canEditDns = (s: DomainStatus) => s === 'active' || s === 'expiring' || s === 'expired';
