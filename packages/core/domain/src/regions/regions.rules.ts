/**
 * Регионы (change add-regions, spec regions). Чистые правила без базы.
 */
import type { RegionStatus } from '@ayon/types';
import { AppError } from '@ayon/lib-errors';

/** Заметка о запуске («Запуск весной 2027»): не длиннее 60 символов. */
export const LAUNCH_NOTE_MAX = 60;

/** Порядок для клиентов: сначала работающие, затем строящиеся, затем планируемые. Скрытые клиентам не отдаются. */
export const CLIENT_REGION_ORDER: readonly RegionStatus[] = ['live', 'build', 'plan'];

export function isRegionVisibleToClients(status: RegionStatus): boolean {
  return status !== 'off';
}

/** Заметка видна клиенту только у регионов «строится» и «планируется». */
export function clientLaunchNote(status: RegionStatus, note: string | null): string | null {
  return status === 'build' || status === 'plan' ? note : null;
}

/** Пустая заметка хранится как null. */
export function normalizeLaunchNote(note: string | null | undefined): string | null {
  const n = (note ?? '').trim();
  return n ? n : null;
}

export function isRegionOrderable(region: { status: RegionStatus }): boolean {
  return region.status === 'live';
}

/** Заказ сервера — только в работающем регионе. Вызывает сервис заказа (add-vps-ordering), а не контроллер. */
export function assertRegionOrderable(region: { status: RegionStatus } | null): void {
  if (!region || !isRegionOrderable(region)) throw new AppError('region_unavailable', 'Регион пока недоступен для заказа', 422);
}
