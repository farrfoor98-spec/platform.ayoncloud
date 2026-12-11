import { z } from 'zod';
import { IdParams } from '../shared/shared.schemas';
import {
  AccountDetailsDto, AccountListItemDto, AccountPatchBody, AccountPatchResponse, CreateCompanyBody, EmailChangeBody, EmailConfirmBody,
  EmailConfirmResponse, PendingEmailChangeDto, ProfileDto, ProfilePatchBody, SshKeyBody, SshKeyDto,
} from './accounts.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const accountsRoutes = {
  // --- личные данные и почта
  'GET /v1/profile': { response: ProfileDto },
  'PATCH /v1/profile': { body: ProfilePatchBody, response: z.undefined() },
  'POST /v1/profile/email': { body: EmailChangeBody, response: PendingEmailChangeDto },
  /** Публичный: ссылка из письма открывается без входа. */
  'POST /v1/profile/email/confirm': { body: EmailConfirmBody, response: EmailConfirmResponse },
  // --- аккаунты пользователя (переключатель) и реквизиты
  'GET /v1/accounts': { response: z.array(AccountListItemDto) },
  'POST /v1/accounts': { body: CreateCompanyBody, response: z.object({ id: z.string().uuid() }) },
  'GET /v1/accounts/:id': { params: IdParams, response: AccountDetailsDto },
  'PATCH /v1/accounts/:id': { params: IdParams, body: AccountPatchBody, response: AccountPatchResponse },
  // --- SSH-ключи выбранного аккаунта (X-Account-Id)
  'GET /v1/ssh-keys': { response: z.array(SshKeyDto) },
  'POST /v1/ssh-keys': { body: SshKeyBody, response: SshKeyDto },
  'DELETE /v1/ssh-keys/:id': { params: IdParams, response: z.undefined() },
} as const;
