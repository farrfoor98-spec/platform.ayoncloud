import { z } from 'zod';

/** Статус тарифа (change add-catalog-admin). Хранится двумя флагами plans.isPublic / plans.inStock, см. planStatus в @ayon/domain. */
export const PlanStatus = z.enum(['on_sale', 'on_request', 'withdrawn']);
export type PlanStatus = z.infer<typeof PlanStatus>;

export const DiskType = z.enum(['nvme', 'ssd', 'hdd']);
export type DiskType = z.infer<typeof DiskType>;

export const OsGroup = z.enum(['os', 'panel', 'app']);
export type OsGroup = z.infer<typeof OsGroup>;

/** Сущности каталога в audit_log.entity. */
export const CatalogEntity = z.enum(['plan', 'os_template', 'addon', 'period_discount']);
export type CatalogEntity = z.infer<typeof CatalogEntity>;

/** Действия в audit_log.action; meta — { before, after } с изменёнными полями. */
export const CatalogAuditAction = z.enum([
  'catalog.plan.created', 'catalog.plan.updated', 'catalog.plan.status_changed', 'catalog.plan.os_changed', 'catalog.plan.deleted',
  'catalog.os_template.created', 'catalog.os_template.updated',
  'catalog.addon.created', 'catalog.addon.updated',
  'catalog.period_discount.updated',
]);
export type CatalogAuditAction = z.infer<typeof CatalogAuditAction>;
