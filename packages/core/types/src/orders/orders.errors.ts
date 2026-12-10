import { z } from 'zod';

/**
 * Коды ошибок оформления заказа (change add-vps-ordering). Текст для человека — в @ayon/dictionary (orderErrorText).
 * plan_unavailable, price_changed — в CatalogErrorCode, region_unavailable — в RegionErrorCode.
 */
export const OrderErrorCode = z.enum(['os_unavailable', 'addon_unavailable', 'hostname_invalid']);
export type OrderErrorCode = z.infer<typeof OrderErrorCode>;
