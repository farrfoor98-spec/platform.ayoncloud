import { CreateVpsOrderBody, OrderDto } from './orders.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const ordersRoutes = {
  'POST /v1/orders/vps': { body: CreateVpsOrderBody, response: OrderDto },
} as const;
