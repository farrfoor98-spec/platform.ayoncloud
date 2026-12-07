import type { Locale } from '@ayon/types';
import type { IdentityDocument } from '../users/users.types';

/** Данные аккаунта, которые клиент указал при регистрации и исправляет после возврата. */
export interface AccountProfileInput {
  fullName: string; email: string;
  person?: IdentityDocument;
  company?: { name: string; taxId: string; legalAddress: string };
}

/** Расшифрованное событие account-review-returned: куда и на каком языке отправить SMS. */
export interface ReviewSms { phone: string; locale: Locale }
