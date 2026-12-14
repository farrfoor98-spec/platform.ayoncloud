/**
 * Личные сообщения клиенту в Telegram для разработки (change add-2fa): пишет в лог вместо бота.
 * Последние сообщения хранятся в sent — по ним e2e-тесты берут код входа.
 * В production не работает — прод не запустится без CLIENT_CHAT_PROVIDER=telegram.
 */
import { randomUUID } from 'node:crypto';
import type { ClientChatGateway } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';

export class DevClientChatGateway implements ClientChatGateway {
  readonly id = 'dev';
  readonly sent: { chatId: string; text: string }[] = [];
  private readonly log = createLogger('client-chat-dev');

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async sendToChat(m: { chatId: string; text: string }): Promise<{ messageId: string }> {
    if (this.env.NODE_ENV === 'production') throw new Error('client-chat-dev cannot be used in production: set CLIENT_CHAT_PROVIDER=telegram');
    this.sent.push(m);
    if (this.sent.length > 50) this.sent.shift();
    this.log.info(`[client-chat-dev] chat ${m.chatId}: ${m.text}`);
    return { messageId: `dev-${randomUUID()}` };
  }
}
