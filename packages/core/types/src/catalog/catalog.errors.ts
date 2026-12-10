import { z } from 'zod';

/**
 * Коды ошибок каталога (change add-catalog-admin). Текст для человека — в @ayon/dictionary (catalogErrorText).
 * plan_in_use, price_changed, plan_unavailable — ответы API; остальные — коды полей в validation_failed.
 */
export const CatalogErrorCode = z.enum([
  'plan_in_use', 'price_changed', 'plan_unavailable', 'code_taken',
  'price_positive', 'cpu_out_of_range', 'ram_out_of_range', 'disk_out_of_range', 'disks_count',
  'discount_out_of_range', 'tld_invalid', 'kind_locked',
]);
export type CatalogErrorCode = z.infer<typeof CatalogErrorCode>;
