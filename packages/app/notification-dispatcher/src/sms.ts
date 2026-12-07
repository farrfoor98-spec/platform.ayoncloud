/**
 * Отправка SMS-кода (spec phone-verification). Истёкший, погашенный или уже введённый код не отправляется;
 * событие удаляется из outbox после отправки — расшифрованный код больше нигде не лежит.
 */
import type { ModerationRepository, OtpRepository } from '@ayon/repository';
import type { SmsGateway } from '@ayon/domain';
import { at } from '@ayon/dictionary';

export interface SmsEvent { id: string; aggregateId: string; payload: unknown }

/** true — SMS отправлено, false — код уже не нужен. Событие в обоих случаях можно удалять. */
export async function sendOtpSms(ev: SmsEvent, otp: Pick<OtpRepository, 'readSmsEvent'>, sms: SmsGateway): Promise<boolean> {
  const m = await otp.readSmsEvent(ev.aggregateId, ev.payload);
  if (!m) return false;
  await sms.send(m.phone, at('smsOtpMessage', m.locale, { code: m.code }));
  return true;
}

/**
 * SMS о возврате данных на исправление (spec account-moderation). Комментарий модератора в SMS не попадает —
 * клиент читает его в кабинете. false — события без номера (нечего отправлять).
 */
export async function sendReviewReturnedSms(ev: SmsEvent, moderation: Pick<ModerationRepository, 'readSmsEvent'>, sms: SmsGateway): Promise<boolean> {
  const m = moderation.readSmsEvent(ev.payload);
  if (!m) return false;
  await sms.send(m.phone, at('smsReviewReturned', m.locale));
  return true;
}
