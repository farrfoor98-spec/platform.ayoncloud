/**
 * Чат сотрудников для разработки: пишет сообщение в лог вместо Telegram.
 * В production не работает — прод не запустится без STAFF_CHAT_PROVIDER=telegram.
 */
import { randomUUID } from 'node:crypto';
import type { StaffChatGateway } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';

export class DevStaffChatGateway implements StaffChatGateway {
  readonly id = 'dev';
  private readonly log = createLogger('staff-chat-dev');

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async send(m: { text: string }): Promise<{ messageId: string }> {
    if (this.env.NODE_ENV === 'production') throw new Error('staff-chat-dev cannot be used in production: set STAFF_CHAT_PROVIDER=telegram');
    this.log.info(`[staff-chat-dev] ${m.text}`);
    return { messageId: `dev-${randomUUID()}` };
  }
}
