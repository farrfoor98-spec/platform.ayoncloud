import { CheckoutDto, CreateDedicatedOrderBody, CreateVpsOrderBody, QuoteBody, QuoteDto } from './orders.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const ordersRoutes = {
  'POST /v1/orders/quote': { body: QuoteBody, response: QuoteDto },
  'POST /v1/orders/vps': { body: CreateVpsOrderBody, response: CheckoutDto },
  'POST /v1/orders/dedicated': { body: CreateDedicatedOrderBody, response: CheckoutDto },
} as const;
