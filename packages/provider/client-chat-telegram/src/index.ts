/**
 * Личные сообщения клиенту через Telegram-бота (change add-2fa, решение 6): коды входа и ответы при привязке.
 * Тот же бот, что у сотрудников (TELEGRAM_BOT_TOKEN). Bot API sendMessage без parse_mode.
 * 429, 5xx и сеть — временная ошибка; 400/401/403/404 — постоянная (клиент заблокировал бота, неверный chat id).
 * Токен не попадает ни в текст ошибки, ни в лог.
 */
import { ChannelError, type ClientChatGateway } from '@ayon/domain';

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) =>
  Promise<{ status: number; json(): Promise<unknown> }>;

export interface TelegramClientChatConfig {
  botToken: string;
  /** Подмена fetch для тестов. */
  fetch?: FetchLike;
  timeoutMs?: number;
}

interface TelegramReply { ok?: boolean; description?: string; result?: { message_id?: number } }

export class TelegramClientChatGateway implements ClientChatGateway {
  readonly id = 'telegram';

  constructor(private readonly cfg: TelegramClientChatConfig) {}

  async sendToChat(m: { chatId: string; text: string }): Promise<{ messageId: string }> {
    if (!this.cfg.botToken) throw new ChannelError('Telegram не настроен: TELEGRAM_BOT_TOKEN', true);
    const doFetch = this.cfg.fetch ?? (fetch as unknown as FetchLike);
    let res: { status: number; json(): Promise<unknown> };
    try {
      res = await doFetch(`https://api.telegram.org/bot${this.cfg.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: m.chatId, text: m.text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 10_000),
      });
    } catch (e) {
      throw new ChannelError(`Telegram недоступен: ${e instanceof Error ? e.name : 'network error'}`, false);
    }
    const body = (await res.json().catch(() => ({}))) as TelegramReply;
    if (res.status >= 200 && res.status < 300 && body.ok) return { messageId: String(body.result?.message_id ?? '') };
    throw new ChannelError(`Telegram ${res.status}: ${body.description ?? 'ошибка'}`, res.status >= 400 && res.status < 500 && res.status !== 429);
  }
}
