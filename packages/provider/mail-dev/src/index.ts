/**
 * Почтовый провайдер для разработки: не отправляет письмо, а пишет тему и текстовую версию в лог, без адреса получателя.
 * В production не работает — прод не запустится без настоящей почты (MAIL_PROVIDER=smtp).
 */
import { randomUUID } from 'node:crypto';
import type { MailGateway, MailMessage } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';

export class DevMailGateway implements MailGateway {
  readonly id = 'dev';
  private readonly log = createLogger('mail-dev');

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async send(m: MailMessage): Promise<{ messageId: string }> {
    if (this.env.NODE_ENV === 'production') throw new Error('mail-dev cannot be used in production: set MAIL_PROVIDER=smtp');
    const messageId = `dev-${randomUUID()}`;
    this.log.info(`[mail-dev] ${m.subject}\n${m.text}`);
    return { messageId };
  }
}
