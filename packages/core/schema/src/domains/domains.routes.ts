import { z } from 'zod';
import { IdParams } from '../shared/shared.schemas';
import {
  DnsRecordBody, DnsRecordDto, DomainDto, ExpiredDomainDto, DomainPatchBody, DomainRecordParams, DomainRenewDto, DomainSearchDto, DomainSearchQuery,
  NameserversBody, NameserversDto,
} from './domains.schemas';

/**
 * Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts).
 * Заказ — в orders.routes.ts, задачи по доменам в очереди — в services.routes.ts.
 */
export const domainsRoutes = {
  'GET /v1/domains/search': { query: DomainSearchQuery, response: DomainSearchDto },
  'GET /v1/domains': { response: z.array(DomainDto) },
  'GET /v1/domains/:id': { params: IdParams, response: DomainDto },
  'PATCH /v1/domains/:id': { params: IdParams, body: DomainPatchBody, response: DomainDto },
  'POST /v1/domains/:id/renew': { params: IdParams, response: DomainRenewDto },
  'PUT /v1/domains/:id/nameservers': { params: IdParams, body: NameserversBody, response: NameserversDto },
  'GET /v1/domains/:id/records': { params: IdParams, response: z.array(DnsRecordDto) },
  'POST /v1/domains/:id/records': { params: IdParams, body: DnsRecordBody, response: DnsRecordDto },
  'PATCH /v1/domains/:id/records/:recordId': { params: DomainRecordParams, body: DnsRecordBody, response: DnsRecordDto },
  'DELETE /v1/domains/:id/records/:recordId': { params: DomainRecordParams, response: z.undefined() },
  /** Сотрудник: истёкшие домены и «Удалён из реестра» (только истёкший, только администратор). */
  'GET /v1/admin/domains/expired': { response: z.array(ExpiredDomainDto) },
  'POST /v1/admin/domains/:id/delete': { params: IdParams, response: z.undefined() },
} as const;
