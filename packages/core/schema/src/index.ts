/**
 * Схемы API и карта маршрутов ApiSchemas.
 * Карта — единый источник: по ней NestJS валидирует запросы, а @ayon/sdk строит типизированный клиент.
 * Новый маршрут = схема здесь + запись в ApiSchemas + контроллер в packages/app/api.
 */
import { z } from 'zod';
import { OrderStatus, ServiceStatus, RegionStatus, Capability, ProvisionResult, OtpPurpose, AccountKind, AccountReviewStatus, Locale, Role, StaffRole, SessionKind } from '@ayon/types';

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

// ---- Вход и регистрация (change add-auth). Смысловые проверки полей (формат телефона, возраст, ИНН) — в API,
// чтобы вернуть точный код ошибки по каждому полю (validation_failed → details.fields).

export const OtpRequestBody = z.object({ phone: z.string().max(40), purpose: OtpPurpose, locale: Locale.default('ru') });
export const OtpVerifyBody = z.object({ phone: z.string().max(40), purpose: OtpPurpose, code: z.string().max(10) });
export const OtpVerifyResponse = z.object({ token: z.string() });

export const PersonData = z.object({
  passportNumber: z.string().max(40), issuedBy: z.string().max(200),
  issuedAt: z.string().max(10), birthDate: z.string().max(10), // YYYY-MM-DD
});
export const CompanyData = z.object({ name: z.string().max(200), taxId: z.string().max(20), legalAddress: z.string().max(300) });

export const RegisterBody = z.object({
  registrationToken: z.string().max(200),
  phone: z.string().max(40),
  kind: AccountKind,
  fullName: z.string().max(200),
  email: z.string().max(200),
  password: z.string().max(200),
  acceptTerms: z.boolean(),
  locale: Locale.default('ru'),
  person: PersonData.optional(),
  company: CompanyData.optional(),
});

export const LoginBody = z.object({ login: z.string().max(200), password: z.string().max(200), remember: z.boolean().default(false) });
export const LoginResponse = z.discriminatedUnion('status', [
  z.object({ status: z.literal('logged_in') }),
  z.object({ status: z.literal('totp'), mfaToken: z.string() }),
]);
export const LoggedIn = z.object({ status: z.literal('logged_in') });
export const MfaTokenBody = z.object({ mfaToken: z.string().max(200) });
export const MfaCodeBody = z.object({ mfaToken: z.string().max(200), code: z.string().max(10) });
export const TotpCodeBody = z.object({ code: z.string().max(10) });
export const TotpSetupResponse = z.object({ otpauthUrl: z.string(), secret: z.string() });
export const PasswordResetBody = z.object({ resetToken: z.string().max(200), phone: z.string().max(40), newPassword: z.string().max(200) });
export const PasswordChangeBody = z.object({ currentPassword: z.string().max(200), newPassword: z.string().max(200) });

export const MeDto = z.object({
  id: z.string().uuid(), role: Role, kind: SessionKind, email: z.string(), fullName: z.string(), locale: z.string(),
  phone: z.string().nullable(), totpEnabled: z.boolean(), passwordChangedAt: z.coerce.date(), mustChangePassword: z.boolean(),
  accounts: z.array(z.object({ id: z.string().uuid(), kind: AccountKind, name: z.string(), memberRole: z.string(), reviewStatus: AccountReviewStatus, reviewComment: z.string().nullable() })),
});
export const IdentityDocumentDto = PersonData;

export const StaffLoginBody = z.object({ email: z.string().max(200), password: z.string().max(200) });
export const StaffNextResponse = z.object({ next: z.enum(['totp', 'enroll', 'change_password']), mfaToken: z.string() });
export const StaffPasswordBody = z.object({ mfaToken: z.string().max(200), newPassword: z.string().max(200) });
export const CreateStaffBody = z.object({ fullName: z.string().max(200), email: z.string().max(200), role: StaffRole, tempPassword: z.string().max(200) });
export const StaffDto = z.object({ id: z.string().uuid(), fullName: z.string(), email: z.string(), role: Role, blocked: z.boolean(), totpEnabled: z.boolean() });
export const ClientDto = z.object({
  id: z.string().uuid(), fullName: z.string(), email: z.string(), phone: z.string().nullable(), blocked: z.boolean(), totpEnabled: z.boolean(),
  accounts: z.array(z.object({ id: z.string().uuid(), kind: AccountKind, name: z.string(), taxId: z.string().nullable(), reviewStatus: AccountReviewStatus })),
});

// ---- Модерация аккаунтов (spec account-moderation)

/** Исправление данных после возврата: как шаг 2 регистрации, без телефона, пароля и вида аккаунта. */
export const AccountProfileBody = z.object({
  fullName: z.string().max(200), email: z.string().max(200),
  person: PersonData.optional(), company: CompanyData.optional(),
});
export const AccountProfileDto = z.object({
  id: z.string().uuid(), kind: AccountKind, reviewStatus: AccountReviewStatus, reviewComment: z.string().nullable(),
  submittedAt: z.coerce.date(), reviewedAt: z.coerce.date().nullable(),
  fullName: z.string(), email: z.string(), phone: z.string().nullable(),
  company: CompanyData.nullable(), person: PersonData.nullable(),
});
export const ReviewQueueItemDto = z.object({
  id: z.string().uuid(), kind: AccountKind, name: z.string(), taxId: z.string().nullable(), submittedAt: z.coerce.date(),
  owner: z.object({ fullName: z.string(), email: z.string(), phone: z.string().nullable() }),
});
export const ReturnReviewBody = z.object({ comment: z.string().max(2000) });

/** Тело ошибки API: { code, message, details? }; details.fields — коды ошибок по полям формы. */
export const ApiErrorBody = z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() });

export const ApiSchemas = {
  'GET /v1/regions': { response: z.array(RegionDto) },
  'POST /v1/orders/vps': { body: CreateVpsOrderBody, response: OrderDto },
  'GET /v1/services': { response: z.array(ServiceDto) },
  'GET /v1/services/:id': { params: IdParams, response: ServiceDto },
  /** Пароль отдаётся отдельным запросом и фиксируется в аудите. */
  'POST /v1/services/:id/credentials/reveal': { params: IdParams, response: z.object({ username: z.string(), sshPort: z.number(), password: z.string().nullable() }) },
  // --- вход и регистрация (change add-auth)
  'POST /v1/auth/otp/request': { body: OtpRequestBody, response: z.undefined() },
  'POST /v1/auth/otp/verify': { body: OtpVerifyBody, response: OtpVerifyResponse },
  'POST /v1/auth/register': { body: RegisterBody, response: LoggedIn },
  'POST /v1/auth/login': { body: LoginBody, response: LoginResponse },
  'POST /v1/auth/login/totp': { body: MfaCodeBody, response: LoggedIn },
  'POST /v1/auth/password/reset': { body: PasswordResetBody, response: z.undefined() },
  'POST /v1/auth/password/change': { body: PasswordChangeBody, response: z.undefined() },
  'POST /v1/auth/totp/setup': { response: TotpSetupResponse },
  'POST /v1/auth/totp/confirm': { body: TotpCodeBody, response: z.undefined() },
  'POST /v1/auth/totp/disable': { body: TotpCodeBody, response: z.undefined() },
  'POST /v1/auth/logout': { response: z.undefined() },
  'GET /v1/auth/me': { response: MeDto },
  /** Паспорт частного лица — только владельцу аккаунта; показ пишется в аудит. */
  'GET /v1/accounts/:id/identity': { params: IdParams, response: IdentityDocumentDto.nullable() },
  /** Данные текущего аккаунта (X-Account-Id) для формы исправления; показ паспорта пишется в аудит. */
  'GET /v1/accounts/current/profile': { response: AccountProfileDto },
  'PUT /v1/accounts/current/profile': { body: AccountProfileBody, response: z.undefined() },
  'POST /v1/accounts/current/submit': { response: z.undefined() },
  // --- админка: вход и пользователи
  'POST /v1/admin/auth/login': { body: StaffLoginBody, response: StaffNextResponse },
  'POST /v1/admin/auth/password': { body: StaffPasswordBody, response: StaffNextResponse },
  'POST /v1/admin/auth/totp/enroll': { body: MfaTokenBody, response: TotpSetupResponse },
  'POST /v1/admin/auth/totp': { body: MfaCodeBody, response: LoggedIn },
  'POST /v1/admin/auth/logout': { response: z.undefined() },
  'GET /v1/admin/auth/me': { response: MeDto },
  'GET /v1/admin/staff': { response: z.array(StaffDto) },
  'POST /v1/admin/staff': { body: CreateStaffBody, response: z.object({ id: z.string().uuid() }) },
  'POST /v1/admin/staff/:id/role': { params: IdParams, body: z.object({ role: StaffRole }), response: z.undefined() },
  'POST /v1/admin/users/:id/reset-password': { params: IdParams, body: z.object({ tempPassword: z.string().max(200) }), response: z.undefined() },
  'POST /v1/admin/users/:id/reset-totp': { params: IdParams, response: z.undefined() },
  'POST /v1/admin/users/:id/block': { params: IdParams, response: z.undefined() },
  'POST /v1/admin/users/:id/unblock': { params: IdParams, response: z.undefined() },
  'GET /v1/admin/clients': { query: z.object({ q: z.string().max(200).default('') }), response: z.array(ClientDto) },
  'GET /v1/admin/accounts/:id/identity': { params: IdParams, response: IdentityDocumentDto.nullable() },
  // --- админка: проверка клиентов (модератор, администратор)
  'GET /v1/admin/reviews': { response: z.array(ReviewQueueItemDto) },
  'GET /v1/admin/reviews/:id': { params: IdParams, response: AccountProfileDto },
  'POST /v1/admin/reviews/:id/approve': { params: IdParams, response: z.undefined() },
  'POST /v1/admin/reviews/:id/return': { params: IdParams, body: ReturnReviewBody, response: z.undefined() },
  // --- админка
  'GET /v1/admin/provisioning-tasks': { query: z.object({ state: z.enum(['waiting_human', 'failed']).optional() }), response: z.array(z.object({ id: z.string().uuid(), serviceId: z.string().uuid(), action: z.string(), dueAt: z.string().datetime().nullable() })) },
  'POST /v1/admin/provisioning-tasks/:id/complete': { params: IdParams, body: ProvisionResult, response: ServiceDto },
  'PATCH /v1/admin/regions/:id': { params: z.object({ id: z.string() }), body: z.object({ status: RegionStatus, launchNote: z.string().nullable().optional() }), response: RegionDto },
} as const;
export type ApiSchemas = typeof ApiSchemas;
