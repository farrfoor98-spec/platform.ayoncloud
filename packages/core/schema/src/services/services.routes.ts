import { z } from 'zod';
import { ProvisionResult } from '@ayon/types';
import { IdParams } from '../shared/shared.schemas';
import { ProvisionedServiceDto, ProvisioningTaskDto, RevealedCredentialsDto, ServiceDto, ServiceListItemDto } from './services.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const servicesRoutes = {
  'GET /v1/services': { response: z.array(ServiceListItemDto) },
  'GET /v1/services/:id': { params: IdParams, response: ServiceDto },
  /** Пароль отдаётся отдельным запросом и фиксируется в аудите. */
  'POST /v1/services/:id/credentials/reveal': { params: IdParams, response: RevealedCredentialsDto },
  'GET /v1/admin/provisioning-tasks': { response: z.array(ProvisioningTaskDto) },
  'POST /v1/admin/provisioning-tasks/:id/complete': { params: IdParams, body: ProvisionResult, response: ProvisionedServiceDto },
} as const;
