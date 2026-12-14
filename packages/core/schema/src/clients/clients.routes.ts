import { z } from 'zod';
import { IdParams } from '../shared/shared.schemas';
import { ClientAuditEntryDto, ClientCardDto, ClientListItemDto, ClientRevealBody, ClientRevealDto, ClientSearchQuery, RestrictAccountBody } from './clients.schemas';

/** Маршруты «Клиентов» (change add-admin-clients). Доступ — design.md → API. */
export const clientsRoutes = {
  'GET /v1/admin/accounts': { query: ClientSearchQuery, response: z.array(ClientListItemDto) },
  'GET /v1/admin/accounts/:id': { params: IdParams, response: ClientCardDto },
  'GET /v1/admin/accounts/:id/audit': { params: IdParams, response: z.array(ClientAuditEntryDto) },
  'POST /v1/admin/accounts/:id/reveal': { params: IdParams, body: ClientRevealBody, response: ClientRevealDto },
  'POST /v1/admin/accounts/:id/block': { params: IdParams, body: RestrictAccountBody, response: z.undefined() },
  'POST /v1/admin/accounts/:id/unblock': { params: IdParams, response: z.undefined() },
} as const;
