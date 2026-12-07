import { z } from 'zod';
import { ProvisionResult } from '@ayon/types';
import { IdParams } from '../shared/shared.schemas';
import { ServiceDto } from './services.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const servicesRoutes = {
  'GET /v1/services': { response: z.array(ServiceDto) },
  'GET /v1/services/:id': { params: IdParams, response: ServiceDto },
  /** Пароль отдаётся отдельным запросом и фиксируется в аудите. */
  'POST /v1/services/:id/credentials/reveal': { params: IdParams, response: z.object({ username: z.string(), sshPort: z.number(), password: z.string().nullable() }) },
  'GET /v1/admin/provisioning-tasks': { query: z.object({ state: z.enum(['waiting_human', 'failed']).optional() }), response: z.array(z.object({ id: z.string().uuid(), serviceId: z.string().uuid(), action: z.string(), dueAt: z.string().datetime().nullable() })) },
  'POST /v1/admin/provisioning-tasks/:id/complete': { params: IdParams, body: ProvisionResult, response: ServiceDto },
} as const;
