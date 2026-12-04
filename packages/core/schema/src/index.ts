/**
 * Схемы API и карта маршрутов ApiSchemas.
 * Карта — единый источник: по ней NestJS валидирует запросы, а @ayon/sdk строит типизированный клиент.
 * Новый маршрут = схема здесь + запись в ApiSchemas + контроллер в packages/app/api.
 */
import { z } from 'zod';
import { OrderStatus, ServiceStatus, RegionStatus, Capability, ProvisionResult } from '@ayon/types';

export const RegionDto = z.object({ id: z.string(), name: z.string(), lat: z.number(), lon: z.number(), status: RegionStatus, launchNote: z.string().nullable() });

export const CreateVpsOrderBody = z.object({
  planId: z.string().uuid(),
  regionId: z.string().min(1),
  osTemplateId: z.string().min(1),
  periodMonths: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
  hostname: z.string().regex(/^[a-z0-9-]{1,63}$/),
  addonIds: z.array(z.string().uuid()).default([]),
  sshKeyId: z.string().uuid().optional(),
});

export const OrderDto = z.object({
  id: z.string().uuid(), number: z.number().int(), status: OrderStatus,
  total: z.number().int(), invoiceNumber: z.number().int().nullable(),
});

export const ServiceDto = z.object({
  id: z.string().uuid(), name: z.string(), kind: z.enum(['vps', 'dedicated', 'domain']),
  status: ServiceStatus, regionId: z.string().nullable(), ipv4: z.string().nullable(),
  paidUntil: z.string().datetime().nullable(), capabilities: z.array(Capability),
});

export const IdParams = z.object({ id: z.string().uuid() });

export const ApiSchemas = {
  'GET /v1/regions': { response: z.array(RegionDto) },
  'POST /v1/orders/vps': { body: CreateVpsOrderBody, response: OrderDto },
  'GET /v1/services': { response: z.array(ServiceDto) },
  'GET /v1/services/:id': { params: IdParams, response: ServiceDto },
  /** Пароль отдаётся отдельным запросом и фиксируется в аудите. */
  'POST /v1/services/:id/credentials/reveal': { params: IdParams, response: z.object({ username: z.string(), sshPort: z.number(), password: z.string().nullable() }) },
  // --- админка
  'GET /v1/admin/provisioning-tasks': { query: z.object({ state: z.enum(['waiting_human', 'failed']).optional() }), response: z.array(z.object({ id: z.string().uuid(), serviceId: z.string().uuid(), action: z.string(), dueAt: z.string().datetime().nullable() })) },
  'POST /v1/admin/provisioning-tasks/:id/complete': { params: IdParams, body: ProvisionResult, response: ServiceDto },
  'PATCH /v1/admin/regions/:id': { params: z.object({ id: z.string() }), body: z.object({ status: RegionStatus, launchNote: z.string().nullable().optional() }), response: RegionDto },
} as const;
export type ApiSchemas = typeof ApiSchemas;
