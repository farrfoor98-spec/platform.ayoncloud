/**
 * Письма через SMTP (change add-notifications, решение 4). Настройки: SMTP_URL (smtps://логин:пароль@хост:465), MAIL_FROM.
 * Отправитель всегда «AYON cloud» (spec notifications → Email format); адрес берётся из MAIL_FROM.
 * Ответ SMTP 5xx (адрес отклонён, вход не принят) — постоянная ошибка; 4xx, таймаут и сеть — временная.
 */
import nodemailer from 'nodemailer';
import { ChannelError, type MailGateway, type MailMessage } from '@ayon/domain';

export const SENDER_NAME = 'AYON cloud';

/** Минимум транспорта nodemailer, нужный провайдеру; в тестах подменяется. */
export interface SmtpTransport {
  sendMail(m: { from: { name: string; address: string }; to: string; subject: string; html: string; text: string }): Promise<{ messageId?: string }>;
}

export interface SmtpConfig {
  smtpUrl: string;
  mailFrom: string;
  /** Подмена транспорта для тестов. */
  transport?: SmtpTransport;
}

export class SmtpMailGateway implements MailGateway {
  readonly id = 'smtp';
  private transport: SmtpTransport | null;
  private readonly from: { name: string; address: string } | null;

  constructor(private readonly cfg: SmtpConfig) {
    this.from = parseFromAddress(cfg.mailFrom);
    this.transport = cfg.transport ?? null;
  }

  async send(m: MailMessage): Promise<{ messageId: string }> {
    if (!this.cfg.smtpUrl || !this.from) throw new ChannelError('Почта не настроена: SMTP_URL и MAIL_FROM', true);
    this.transport ??= nodemailer.createTransport(this.cfg.smtpUrl, { connectionTimeout: 15_000, socketTimeout: 30_000 }) as unknown as SmtpTransport;
    try {
      const info = await this.transport.sendMail({ from: this.from, to: m.to, subject: m.subject, html: m.html, text: m.text });
      return { messageId: info.messageId ?? '' };
    } catch (e) {
      throw classifySmtpError(e);
    }
  }
}

/** «AYON cloud <no-reply@ayon.tj>» или «no-reply@ayon.tj» → адрес; имя отправителя всегда SENDER_NAME. */
export function parseFromAddress(mailFrom: string): { name: string; address: string } | null {
  const raw = mailFrom.trim().replace(/^"|"$/g, '');
  const m = raw.match(/<([^<>\s]+@[^<>\s]+)>/) ?? raw.match(/^([^<>\s]+@[^<>\s]+)$/);
  return m ? { name: SENDER_NAME, address: m[1] } : null;
}

/** Ошибка nodemailer → ChannelError. Пароль из SMTP_URL в текст ошибки не попадает: берём только код ответа и команду. */
export function classifySmtpError(e: unknown): ChannelError {
  const err = (e ?? {}) as { responseCode?: number; code?: string; command?: string };
  if (typeof err.responseCode === 'number') {
    const permanent = err.responseCode >= 500;
    return new ChannelError(`SMTP ${err.responseCode}${err.command ? ` на ${err.command}` : ''}${permanent ? ' — адрес или вход отклонён почтовым сервером' : ''}`, permanent);
  }
  return new ChannelError(`SMTP недоступен: ${err.code ?? 'ошибка сети'}`, false);
}
