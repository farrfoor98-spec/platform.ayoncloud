/**
 * Каталог для мастера заказа и страницы доменов (change add-catalog-admin, spec catalog). Только для сервера:
 * браузер API каталога не вызывает. Изменения видны клиентам не позже чем через 60 с (revalidate), Cache-Control API не ставит.
 */
import type { DiskType, OsGroup, PlanStatus, ProductKind } from '@ayon/types';

/** Ответ GET /v1/catalog (CatalogDto в @ayon/schema). Цены — дирамы; у домена priceMonthly — регистрация за год. */
export interface CatalogPlan {
  id: string; kind: ProductKind; code: string; name: string; status: PlanStatus; priceMonthly: number;
  specs: { cpu?: number; ramGb?: number; diskGb?: number; cpuModel?: string; disks?: { type: DiskType; sizeGb: number }[]; tld?: string; renewPrice?: number };
  regionIds: string[]; osIds: string[];
}
export interface Catalog {
  plans: CatalogPlan[];
  os: { id: string; name: string; group: OsGroup; isActive: boolean }[];
  addons: { id: string; code: string; name: string; priceMonthly: number }[];
  discounts: { months: number; percent: number }[];
}

/** Внутри контейнера staging API — по имени сервиса (API_INTERNAL_URL=http://api:4000), локально — адрес для браузера. */
const API_URL = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** null — API недоступен: страница показывает ошибку загрузки, а не пустой каталог. */
export async function loadCatalog(): Promise<Catalog | null> {
  try {
    const res = await fetch(`${API_URL}/v1/catalog`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    return (await res.json()) as Catalog;
  } catch {
    return null;
  }
}
