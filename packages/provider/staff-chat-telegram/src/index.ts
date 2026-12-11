/**
 * Сообщения сотрудникам через Telegram-бота (change add-notifications, решение 4).
 * Bot API sendMessage без parse_mode: имена серверов и аккаунтов не нужно экранировать.
 * 429, 5xx и сеть — временная ошибка (диспетчер повторит); 400/401/403/404 — постоянная (бот не в группе, неверный chat id).
 * Токен не попадает ни в текст ошибки, ни в лог.
 */
import { ChannelError, type StaffChatGateway } from '@ayon/domain';

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) =>
  Promise<{ status: number; json(): Promise<unknown> }>;

export interface TelegramConfig {
  botToken: string;
  chatId: string;
  /** Подмена fetch для тестов. */
  fetch?: FetchLike;
  timeoutMs?: number;
}

interface TelegramReply { ok?: boolean; description?: string; result?: { message_id?: number } }

export class TelegramStaffChatGateway implements StaffChatGateway {
  readonly id = 'telegram';

  constructor(private readonly cfg: TelegramConfig) {}

  async send(m: { text: string }): Promise<{ messageId: string }> {
    if (!this.cfg.botToken || !this.cfg.chatId) throw new ChannelError('Telegram не настроен: TELEGRAM_BOT_TOKEN и TELEGRAM_STAFF_CHAT_ID', true);
    const doFetch = this.cfg.fetch ?? (fetch as unknown as FetchLike);
    let res: { status: number; json(): Promise<unknown> };
    try {
      res = await doFetch(`https://api.telegram.org/bot${this.cfg.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: this.cfg.chatId, text: m.text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 10_000),
      });
    } catch (e) {
      throw new ChannelError(`Telegram недоступен: ${e instanceof Error ? e.name : 'network error'}`, false);
    }
    const body = (await res.json().catch(() => ({}))) as TelegramReply;
    if (res.status >= 200 && res.status < 300 && body.ok) return { messageId: String(body.result?.message_id ?? '') };
    const reason = `Telegram ${res.status}: ${body.description ?? 'ошибка'}`;
    throw new ChannelError(reason, isPermanentStatus(res.status));
  }
}

/** 429 и 5xx — временные; остальные 4xx — постоянные. */
export function isPermanentStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 429;
}
