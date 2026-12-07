/**
 * SMS-провайдер для разработки: не отправляет SMS, а пишет текст в лог с замаскированным номером.
 * В production не работает — так прод не запустится без настоящего SMS-оператора.
 */
import { maskPhone, type SmsGateway } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';

export class DevSmsGateway implements SmsGateway {
  readonly id = 'dev';
  private readonly log = createLogger('sms-dev');

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async send(phone: string, text: string): Promise<void> {
    if (this.env.NODE_ENV === 'production') throw new Error('sms-dev cannot be used in production: set SMS_PROVIDER to a real operator');
    this.log.info(`[sms-dev] ${maskPhone(phone)}: ${text}`);
  }
}
