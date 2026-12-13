import { z } from 'zod';
import { ProvisionResult } from '@ayon/types';
import { IdParams } from '../shared/shared.schemas';
import { ProvisionedServiceDto, ProvisioningTaskDto, RevealedCredentialsDto, ServiceDto, ServiceListItemDto } from './services.schemas';
import { CompleteDomainTaskBody, CompleteDomainTaskDto, RegistrantDto } from '../domains/domains.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const servicesRoutes = {
  'GET /v1/services': { response: z.array(ServiceListItemDto) },
  'GET /v1/services/:id': { params: IdParams, response: ServiceDto },
  /** Пароль отдаётся отдельным запросом и фиксируется в аудите. */
  'POST /v1/services/:id/credentials/reveal': { params: IdParams, response: RevealedCredentialsDto },
  'GET /v1/admin/provisioning-tasks': { response: z.array(ProvisioningTaskDto) },
  'POST /v1/admin/provisioning-tasks/:id/complete': { params: IdParams, body: ProvisionResult, response: ProvisionedServiceDto },
  // --- задачи по доменам (change add-domain-ordering): данные владельца — отдельным запросом, с аудитом
  'GET /v1/admin/provisioning-tasks/:id/registrant': { params: IdParams, response: RegistrantDto },
  'POST /v1/admin/provisioning-tasks/:id/complete-domain': { params: IdParams, body: CompleteDomainTaskBody, response: CompleteDomainTaskDto },
} as const;
