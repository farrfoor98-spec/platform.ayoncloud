/**
 * Схемы API и карта маршрутов ApiSchemas.
 * Карта — единый источник: по ней NestJS валидирует запросы, а @ayon/sdk строит типизированный клиент.
 * Раскладка: src/<область>/<область>.schemas.ts (схемы) и <область>.routes.ts (маршруты области), общее — в shared/.
 * Новый маршрут = схема и запись в <область>.routes.ts + контроллер в packages/app/api.
 */
import { regionsRoutes } from './regions';
import { catalogRoutes } from './catalog';
import { ordersRoutes } from './orders';
import { billingRoutes } from './billing';
import { servicesRoutes } from './services';
import { authRoutes } from './auth';
import { moderationRoutes } from './moderation';
import { notificationsRoutes } from './notifications';
import { accountDocumentRoutes, accountsRoutes } from './accounts';
import { domainsRoutes } from './domains';
import { supportRoutes } from './support';
import { clientsRoutes } from './clients';
import { twoFactorRoutes } from './two-factor';

export * from './shared';
export * from './regions';
export * from './catalog';
export * from './orders';
export * from './billing';
export * from './services';
export * from './auth';
export * from './moderation';
export * from './notifications';
export * from './accounts';
export * from './domains';
export * from './support';
export * from './clients';
export * from './two-factor';

export const ApiSchemas = {
  ...regionsRoutes,
  ...catalogRoutes,
  ...ordersRoutes,
  ...billingRoutes,
  ...servicesRoutes,
  ...authRoutes,
  ...moderationRoutes,
  ...notificationsRoutes,
  ...accountsRoutes,
  ...accountDocumentRoutes,
  ...domainsRoutes,
  ...supportRoutes,
  ...clientsRoutes,
  ...twoFactorRoutes,
} as const;
export type ApiSchemas = typeof ApiSchemas;
