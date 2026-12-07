import type { Locale, OtpPurpose } from '@ayon/types';

/** Расшифрованное событие sms-otp-requested — что отправит диспетчер уведомлений. */
export interface SmsToSend { challengeId: string; phone: string; code: string; purpose: OtpPurpose; locale: Locale }
