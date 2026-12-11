/**
 * Корень композиции провайдеров. ЕДИНСТВЕННОЕ место, где приложение знает о конкретных реализациях.
 * Этап 2 = новая строка здесь + plans.provisioner = '<id>' в админке.
 */
import type { Provisioner, Registrar, PaymentGateway, SmsGateway, MailGateway, StaffChatGateway } from '@ayon/domain';
import { NotFoundError } from '@ayon/lib-errors';
import { ManualProvisioner } from '@ayon/provisioner-manual';
import { ProxmoxProvisioner } from '@ayon/provisioner-proxmox';
import { ManualRegistrar } from '@ayon/registrar-manual';
import { ManualInvoiceGateway } from '@ayon/payment-manual-invoice';
import { DevSmsGateway } from '@ayon/sms-dev';
import { DevMailGateway } from '@ayon/mail-dev';
import { SmtpMailGateway } from '@ayon/mail-smtp';
import { DevStaffChatGateway } from '@ayon/staff-chat-dev';
import { TelegramStaffChatGateway } from '@ayon/staff-chat-telegram';

function registry<T extends { id: string }>(kind: string, items: T[]) {
  const map = new Map(items.map((i) => [i.id, i]));
  return { get(id: string): T { const v = map.get(id); if (!v) throw new NotFoundError(`${kind} "${id}"`); return v; }, ids: [...map.keys()] };
}

export function buildProviders(env: NodeJS.ProcessEnv = process.env) {
  const sms = registry<SmsGateway>('sms gateway', [new DevSmsGateway(env)]);
  const mail = registry<MailGateway>('mail gateway', [
    new DevMailGateway(env),
    new SmtpMailGateway({ smtpUrl: env.SMTP_URL ?? '', mailFrom: env.MAIL_FROM ?? '' }),
  ]);
  const staffChat = registry<StaffChatGateway>('staff chat', [
    new DevStaffChatGateway(env),
    new TelegramStaffChatGateway({ botToken: env.TELEGRAM_BOT_TOKEN ?? '', chatId: env.TELEGRAM_STAFF_CHAT_ID ?? '' }),
  ]);
  return {
    provisioners: registry<Provisioner>('provisioner', [
      new ManualProvisioner(),
      new ProxmoxProvisioner({ apiUrl: env.PROXMOX_API_URL ?? '', tokenId: env.PROXMOX_TOKEN_ID ?? '', tokenSecret: env.PROXMOX_TOKEN_SECRET ?? '', node: env.PROXMOX_NODE ?? '' }),
    ]),
    registrars: registry<Registrar>('registrar', [new ManualRegistrar()]),
    gateways: registry<PaymentGateway>('payment gateway', [new ManualInvoiceGateway()]),
    /** SMS-оператор выбирается переменной SMS_PROVIDER (по умолчанию dev — пишет в лог). */
    sms: sms.get(env.SMS_PROVIDER ?? 'dev'),
    /** Письма клиентам: MAIL_PROVIDER = dev (лог) | smtp (change add-notifications). */
    mail: mail.get(env.MAIL_PROVIDER ?? 'dev'),
    /** Сообщения сотрудникам: STAFF_CHAT_PROVIDER = dev (лог) | telegram. */
    staffChat: staffChat.get(env.STAFF_CHAT_PROVIDER ?? 'dev'),
  };
}
export type Providers = ReturnType<typeof buildProviders>;
