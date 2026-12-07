/**
 * Порт отправки SMS. Реализации: sms-dev (разработка, пишет в лог), sms-<оператор> (production, отдельное изменение).
 * Выбор — переменная SMS_PROVIDER в packages/app/api/src/composition/providers.ts.
 */
export interface SmsGateway {
  readonly id: string;
  /** phone — в формате +992XXXXXXXXX. Ошибка — исключение; диспетчер повторит событие. */
  send(phone: string, text: string): Promise<void>;
}
