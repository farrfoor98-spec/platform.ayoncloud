import type { DiskType, OsGroup, PlanStatus, ProductKind } from '@ayon/types';

export interface PlanSpecs {
  cpu?: number; ramGb?: number; diskGb?: number; cpuModel?: string;
  disks?: { type: DiskType; sizeGb: number }[]; tld?: string; renewPrice?: number;
}

/** Тариф в публичном каталоге (change add-catalog-admin). priceMonthly у домена — за год. */
export interface CatalogPlan {
  id: string; kind: ProductKind; code: string; name: string; status: PlanStatus;
  priceMonthly: number; specs: PlanSpecs; regionIds: string[]; osIds: string[];
}

/** Тариф в админке: + провайдер, активные услуги и можно ли удалить. */
export interface AdminPlan extends CatalogPlan { provisioner: string; activeServices: number; canDelete: boolean }

export interface OsImage { id: string; name: string; group: OsGroup; isActive: boolean }
export interface Addon { id: string; code: string; name: string; priceMonthly: number }
export interface PeriodDiscount { months: number; percent: number }

export interface Catalog { plans: CatalogPlan[]; os: OsImage[]; addons: Addon[]; discounts: PeriodDiscount[] }

/** Создание и правка тарифа: полное тело. У домена нет регионов. */
export interface PlanInput {
  kind: ProductKind; code: string; name: string; status: PlanStatus; priceMonthly: number;
  provisioner: string; regionIds?: string[]; specs: PlanSpecs;
}
export interface OsInput { id: string; name: string; group: OsGroup; isActive: boolean }
export interface AddonInput { code: string; name: string; priceMonthly: number }
