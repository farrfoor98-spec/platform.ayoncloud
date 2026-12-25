import type { AccountKind, Role } from '@ayon/types';

/** Паспорт частного лица. Хранится зашифрованным в accounts. */
/** issuedBy — только у аккаунтов до change add-identity-documents: теперь «Кем выдан» видно на фото паспорта. */
export interface IdentityDocument { passportNumber: string; issuedBy?: string; issuedAt: string; birthDate: string }

/** Пользователь для проверки входа: хеш пароля, 2FA, счётчик неудач, блокировки. */
export interface LoginUser {
  id: string; role: Role; email: string; fullName: string; passwordHash: string; totpEnabled: boolean;
  mustChangePassword: boolean; failedLoginCount: number; lockedUntil: Date | null; blockedAt: Date | null;
  /** ru | tg | en — язык сообщений бота (change add-2fa). */
  locale: string;
}

/** Данные регистрации клиента: пользователь + аккаунт частного лица или компании. */
export interface RegisterClientInput {
  phone: string; kind: AccountKind; fullName: string; email: string; password: string; locale?: string; now?: Date;
  person?: IdentityDocument;
  company?: { name: string; taxId: string; legalAddress: string };
}
