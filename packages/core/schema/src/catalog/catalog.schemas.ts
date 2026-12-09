import { z } from 'zod';
import { DiskType, OsGroup, PlanStatus, ProductKind } from '@ayon/types';

/**
 * Каталог (change add-catalog-admin, spec catalog). Цены — целые дирамы.
 * Ошибка поля — код из сообщения (price_positive, cpu_out_of_range, …), текст — в @ayon/dictionary.
 */
const price = z.number({ message: 'price_positive' }).int('price_positive').positive('price_positive');
const intRange = (min: number, max: number, code: string) => z.number({ message: code }).int(code).min(min, code).max(max, code);
const ramGb = intRange(1, 2048, 'ram_out_of_range');
const sizeGb = intRange(10, 100000, 'disk_out_of_range');

export const PlanCode = z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/, 'field_required');
const name = z.string().trim().min(1).max(80);
const provisioner = z.string().trim().min(1).max(40);
const regionIds = z.array(z.string().min(1).max(40)).max(20);

export const VpsSpecs = z.object({ cpu: intRange(1, 128, 'cpu_out_of_range'), ramGb, diskGb: sizeGb });
export const DedicatedSpecs = z.object({
  cpuModel: z.string().trim().min(1).max(80),
  ramGb,
  disks: z.array(z.object({ type: DiskType, sizeGb })).min(1, 'disks_count').max(24, 'disks_count'),
});
export const DomainSpecs = z.object({ tld: z.string().regex(/^\.[a-z]{2,}(\.[a-z]{2,})*$/, 'tld_invalid'), renewPrice: price });

const common = { code: PlanCode, name, status: PlanStatus, priceMonthly: price };

/** Создание и правка тарифа (PATCH — полное тело; тип тарифа менять нельзя → kind_locked). */
export const PlanBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('vps'), ...common, provisioner, regionIds, specs: VpsSpecs }),
  z.object({ kind: z.literal('dedicated'), ...common, provisioner, regionIds, specs: DedicatedSpecs }),
  z.object({ kind: z.literal('domain'), ...common, provisioner, specs: DomainSpecs }),
]);
export type PlanBody = z.infer<typeof PlanBody>;

export const PlanSpecsDto = z.object({
  cpu: z.number().optional(), ramGb: z.number().optional(), diskGb: z.number().optional(), cpuModel: z.string().optional(),
  disks: z.array(z.object({ type: DiskType, sizeGb: z.number() })).optional(), tld: z.string().optional(), renewPrice: z.number().optional(),
});

/** Тариф в публичном каталоге. */
export const CatalogPlanDto = z.object({
  id: z.string(), kind: ProductKind, code: z.string(), name: z.string(), status: PlanStatus,
  priceMonthly: z.number(), specs: PlanSpecsDto, regionIds: z.array(z.string()), osIds: z.array(z.string()),
});

/** Тариф в админке: + провайдер, число активных услуг и можно ли удалить. */
export const AdminPlanDto = CatalogPlanDto.extend({ provisioner: z.string(), activeServices: z.number(), canDelete: z.boolean() });

export const OsDto = z.object({ id: z.string(), name: z.string(), group: OsGroup, isActive: z.boolean() });
export const AddonDto = z.object({ id: z.string(), code: z.string(), name: z.string(), priceMonthly: z.number() });
export const DiscountDto = z.object({ months: z.number(), percent: z.number() });

export const CatalogDto = z.object({
  plans: z.array(CatalogPlanDto), os: z.array(OsDto), addons: z.array(AddonDto), discounts: z.array(DiscountDto),
});

export const PlanIdParams = z.object({ id: z.string().uuid() });
export const OsIdParams = z.object({ id: z.string().min(1).max(40) });

export const PlanOsBody = z.object({ osIds: z.array(z.string().min(1).max(40)).max(100) });

export const OsBody = z.object({ id: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,39}$/, 'field_required'), name, group: OsGroup, isActive: z.boolean() });
export const PatchOsBody = OsBody.omit({ id: true });

export const AddonBody = z.object({ code: PlanCode, name, priceMonthly: price });

/** Скидки 3/6/12 месяцев, целые проценты 0–50. */
export const DiscountsBody = z.object({
  discounts: z.array(z.object({
    months: z.union([z.literal(3), z.literal(6), z.literal(12)]),
    percent: z.number({ message: 'discount_out_of_range' }).int('discount_out_of_range').min(0, 'discount_out_of_range').max(50, 'discount_out_of_range'),
  })).min(1).max(3),
});
