/**
 * Webhook бота Telegram (change add-2fa, spec two-factor → Bot accepts only genuine updates).
 * Telegram присылает заголовок X-Telegram-Bot-Api-Secret-Token — тот, что передан в setWebhook (pnpm --filter @ayon/api telegram:webhook).
 * Без верного секрета — 401. Обрабатывается только «/start <токен>» в личном чате; остальное — 200 без действий,
 * иначе Telegram будет повторять обновление.
 */
import { Body, Controller, Headers, HttpCode, Inject } from '@nestjs/common';
import { ServiceRoute } from '../../contract';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Locale } from '@ayon/types';
import { twoFactorText } from '@ayon/dictionary';
import { TwoFactorRepository, UsersRepository } from '@ayon/repository';
import { AppError } from '@ayon/lib-errors';
import { createLogger } from '@ayon/lib-logger';
import { PROVIDERS } from '../../composition/tokens';
import type { Providers } from '../../composition/providers';
import { Public } from '../auth/auth.guard';

interface TelegramUpdate { message?: { text?: string; chat?: { id?: number | string; type?: string }; from?: { language_code?: string } } }

const digest = (s: string) => createHash('sha256').update(s).digest();
const log = createLogger('telegram-webhook');

/** Сравнение секрета за постоянное время; пустой TELEGRAM_WEBHOOK_SECRET — webhook закрыт. */
export function webhookSecretValid(got: string | undefined, expected: string | undefined): boolean {
  if (!expected || !got) return false;
  return timingSafeEqual(digest(got), digest(expected));
}

@Controller()
export class TelegramController {
  constructor(
    private readonly twoFactor: TwoFactorRepository,
    private readonly users: UsersRepository,
    @Inject(PROVIDERS) private readonly providers: Providers,
  ) {}

  @Public() @ServiceRoute('POST', '/v1/telegram/webhook') @HttpCode(200)
  async webhook(@Headers('x-telegram-bot-api-secret-token') secret: string | undefined, @Body() body: unknown) {
    if (!webhookSecretValid(secret, process.env.TELEGRAM_WEBHOOK_SECRET)) throw new AppError('unauthenticated', 'bad webhook secret', 401);
    const m = (body as TelegramUpdate | null)?.message;
    const start = /^\/start\s+([A-Za-z0-9_-]{16,128})$/.exec(m?.text?.trim() ?? '');
    if (!start || m?.chat?.type !== 'private' || m.chat.id === undefined) return { ok: true };
    const chatId = String(m.chat.id);
    const userId = await this.twoFactor.consumeLinkToken(start[1], chatId);
    const locale = (userId ? (await this.users.findById(userId))?.locale : undefined) ?? 'ru';
    const text = twoFactorText(userId ? 'botLinked' : 'botLinkExpired', locale as Locale);
    await this.providers.clientChat.sendToChat({ chatId, text }).catch((e: unknown) => log.warn(`bot reply failed: ${e instanceof Error ? e.message : 'error'}`));
    return { ok: true };
  }
}
