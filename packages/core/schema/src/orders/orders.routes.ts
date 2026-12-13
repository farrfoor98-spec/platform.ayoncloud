import { CheckoutDto, CreateDedicatedOrderBody, CreateVpsOrderBody, QuoteBody, QuoteDto } from './orders.schemas';
import { CreateDomainOrderBody } from '../domains/domains.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const ordersRoutes = {
  'POST /v1/orders/quote': { body: QuoteBody, response: QuoteDto },
  'POST /v1/orders/vps': { body: CreateVpsOrderBody, response: CheckoutDto },
  'POST /v1/orders/dedicated': { body: CreateDedicatedOrderBody, response: CheckoutDto },
  /** Регистрация доменов на 1 год, несколько имён — один заказ и один счёт (change add-domain-ordering). */
  'POST /v1/orders/domains': { body: CreateDomainOrderBody, response: CheckoutDto },
} as const;
