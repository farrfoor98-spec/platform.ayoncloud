/**
 * Порт отправки писем (change add-notifications). Реализации: mail-dev (пишет в лог), mail-smtp (nodemailer).
 * Выбор — переменная MAIL_PROVIDER в packages/app/api/src/composition/providers.ts.
 */
export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface MailGateway {
  readonly id: string;
  /** Ошибка — ChannelError: permanent=true — повторять бесполезно (адрес отклонён), иначе диспетчер повторит. */
  send(message: MailMessage): Promise<{ messageId: string }>;
}

/** Ошибка канала доставки. permanent — сразу в dead letter, без повторов (design add-notifications, решение 4). */
export class ChannelError extends Error {
  constructor(message: string, readonly permanent: boolean) {
    super(message);
    this.name = 'ChannelError';
  }
}

/** Постоянная ли ошибка. Любая не-ChannelError считается временной. Проверка по имени — на случай двух копий пакета. */
export function isPermanentChannelError(e: unknown): boolean {
  const err = e as { name?: unknown; permanent?: unknown } | null;
  return err?.name === 'ChannelError' && err.permanent === true;
}
