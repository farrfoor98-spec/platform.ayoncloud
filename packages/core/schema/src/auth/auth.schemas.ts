import { z } from 'zod';
import { OtpPurpose, AccountKind, AccountReviewStatus, Locale, Role, StaffRole, SessionKind } from '@ayon/types';
import { AccountDocumentsInput } from '../accounts/account-document.schemas';

// ---- Вход и регистрация (change add-auth). Смысловые проверки полей (формат телефона, возраст, ИНН) — в API,
// чтобы вернуть точный код ошибки по каждому полю (validation_failed → details.fields).

export const OtpRequestBody = z.object({ phone: z.string().max(40), purpose: OtpPurpose, locale: Locale.default('ru') });
export const OtpVerifyBody = z.object({ phone: z.string().max(40), purpose: OtpPurpose, code: z.string().max(10) });
export const OtpVerifyResponse = z.object({ token: z.string() });

export const PersonData = z.object({
  passportNumber: z.string().max(40),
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
  documents: AccountDocumentsInput.default({}),
});

export const LoginBody = z.object({ login: z.string().max(200), password: z.string().max(200), remember: z.boolean().default(false) });
export const LoginResponse = z.discriminatedUnion('status', [
  z.object({ status: z.literal('logged_in') }),
  z.object({ status: z.literal('totp'), mfaToken: z.string() }),
]);
export const LoggedIn = z.object({ status: z.literal('logged_in') });
export const MfaTokenBody = z.object({ mfaToken: z.string().max(200) });
/** code — 6 цифр из приложения или резервный код «xxxxx-xxxxx» (change add-2fa). */
export const MfaCodeBody = z.object({ mfaToken: z.string().max(200), code: z.string().max(20) });
export const TotpCodeBody = z.object({ code: z.string().max(10) });
export const TotpSetupResponse = z.object({ otpauthUrl: z.string(), secret: z.string() });
export const PasswordResetBody = z.object({ resetToken: z.string().max(200), phone: z.string().max(40), newPassword: z.string().max(200) });
export const PasswordChangeBody = z.object({ currentPassword: z.string().max(200), newPassword: z.string().max(200) });

export const MeDto = z.object({
  id: z.string().uuid(), role: Role, kind: SessionKind, email: z.string(), fullName: z.string(), locale: z.string(),
  phone: z.string().nullable(), totpEnabled: z.boolean(), passwordChangedAt: z.coerce.date(), mustChangePassword: z.boolean(),
  // change add-2fa: null — защита выключена; Telegram — только у клиентов
  backupCodesLeft: z.number().int().nullable(), telegramLinked: z.boolean(),
  accounts: z.array(z.object({ id: z.string().uuid(), kind: AccountKind, name: z.string(), memberRole: z.string(), reviewStatus: AccountReviewStatus, reviewComment: z.string().nullable(),
    // ограничение аккаунта администратором (change add-admin-clients): не null — баннер в кабинете, заказ и показ паролей недоступны
    blockedReason: z.string().nullable() })),
});
/** issuedBy — только у аккаунтов, зарегистрированных до change add-identity-documents. */
export const IdentityDocumentDto = PersonData.extend({ issuedBy: z.string().optional() });

export const StaffLoginBody = z.object({ email: z.string().max(200), password: z.string().max(200) });
export const StaffNextResponse = z.object({ next: z.enum(['totp', 'enroll', 'change_password']), mfaToken: z.string() });
export const StaffPasswordBody = z.object({ mfaToken: z.string().max(200), newPassword: z.string().max(200) });
export const CreateStaffBody = z.object({ fullName: z.string().max(200), email: z.string().max(200), role: StaffRole, tempPassword: z.string().max(200) });
export const StaffDto = z.object({ id: z.string().uuid(), fullName: z.string(), email: z.string(), role: Role, blocked: z.boolean(), totpEnabled: z.boolean() });
