import { z } from 'zod';
import { StaffRole } from '@ayon/types';
import { IdParams } from '../shared/shared.schemas';
import { BackupCodesDto } from '../two-factor/two-factor.schemas';
import { OtpRequestBody, OtpVerifyBody, OtpVerifyResponse, RegisterBody, LoggedIn, LoginBody, LoginResponse, MfaCodeBody, MfaTokenBody, PasswordResetBody, PasswordChangeBody, TotpSetupResponse, TotpCodeBody, MeDto, IdentityDocumentDto, StaffLoginBody, StaffNextResponse, StaffPasswordBody, StaffDto, CreateStaffBody } from './auth.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const authRoutes = {
  // --- вход и регистрация (change add-auth)
  'POST /v1/auth/otp/request': { body: OtpRequestBody, response: z.undefined() },
  'POST /v1/auth/otp/verify': { body: OtpVerifyBody, response: OtpVerifyResponse },
  'POST /v1/auth/register': { body: RegisterBody, response: LoggedIn },
  'POST /v1/auth/login': { body: LoginBody, response: LoginResponse },
  'POST /v1/auth/login/totp': { body: MfaCodeBody, response: LoggedIn },
  'POST /v1/auth/password/reset': { body: PasswordResetBody, response: z.undefined() },
  'POST /v1/auth/password/change': { body: PasswordChangeBody, response: z.undefined() },
  'POST /v1/auth/totp/setup': { response: TotpSetupResponse },
  /** Включение → 10 резервных кодов, показываются один раз (change add-2fa). */
  'POST /v1/auth/totp/confirm': { body: TotpCodeBody, response: BackupCodesDto },
  'POST /v1/auth/totp/disable': { body: TotpCodeBody, response: z.undefined() },
  'POST /v1/auth/logout': { response: z.undefined() },
  'GET /v1/auth/me': { response: MeDto },
  /** Паспорт частного лица — только владельцу аккаунта; показ пишется в аудит. */
  'GET /v1/accounts/:id/identity': { params: IdParams, response: IdentityDocumentDto.nullable() },
  // --- админка: вход и пользователи
  'POST /v1/admin/auth/login': { body: StaffLoginBody, response: StaffNextResponse },
  'POST /v1/admin/auth/password': { body: StaffPasswordBody, response: StaffNextResponse },
  'POST /v1/admin/auth/totp/enroll': { body: MfaTokenBody, response: TotpSetupResponse },
  /** При первом подключении приложения сотрудником — ещё и резервные коды (change add-2fa). */
  'POST /v1/admin/auth/totp': { body: MfaCodeBody, response: LoggedIn.extend({ backupCodes: z.array(z.string()).optional() }) },
  'POST /v1/admin/auth/logout': { response: z.undefined() },
  'GET /v1/admin/auth/me': { response: MeDto },
  'GET /v1/admin/staff': { response: z.array(StaffDto) },
  'POST /v1/admin/staff': { body: CreateStaffBody, response: z.object({ id: z.string().uuid() }) },
  'POST /v1/admin/staff/:id/role': { params: IdParams, body: z.object({ role: StaffRole }), response: z.undefined() },
  'POST /v1/admin/users/:id/reset-password': { params: IdParams, body: z.object({ tempPassword: z.string().max(200) }), response: z.undefined() },
  'POST /v1/admin/users/:id/block': { params: IdParams, response: z.undefined() },
  'POST /v1/admin/users/:id/unblock': { params: IdParams, response: z.undefined() },
  'GET /v1/admin/accounts/:id/identity': { params: IdParams, response: IdentityDocumentDto.nullable() },
} as const;
