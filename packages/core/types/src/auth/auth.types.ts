import { z } from 'zod';

export const Role = z.enum(['client', 'engineer', 'accountant', 'moderator', 'admin']);
export type Role = z.infer<typeof Role>;

export const StaffRole = z.enum(['engineer', 'accountant', 'moderator', 'admin']);
export type StaffRole = z.infer<typeof StaffRole>;

/** client — кабинет, staff — админка, mfa_pending — пароль верен, ждём код из приложения. */
export const SessionKind = z.enum(['client', 'staff', 'mfa_pending']);
export type SessionKind = z.infer<typeof SessionKind>;

/** Для чего запрошен SMS-код: код одной цели не подходит для другой. */
export const OtpPurpose = z.enum(['register', 'reset']);
export type OtpPurpose = z.infer<typeof OtpPurpose>;

/** Вид аккаунта: частное лицо или компания. */
export const AccountKind = z.enum(['person', 'company']);
export type AccountKind = z.infer<typeof AccountKind>;
