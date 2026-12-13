import type { Locale } from '@ayon/types';
import type { IdentityDocument } from '../users/users.types';

/** Данные аккаунта из регистрации, которые клиент меняет после возврата или в проверенном аккаунте; email — отдельно, с подтверждением. */
export interface AccountProfileInput {
  fullName: string;
  person?: IdentityDocument;
  company?: { name: string; taxId: string; legalAddress: string };
}

/** Расшифрованное событие account-review-returned: куда и на каком языке отправить SMS. */
export interface ReviewSms { phone: string; locale: Locale }
