import type { PaymentGateway, PaymentIntent, VerifiedWebhook } from '@ayon/domain';
import { AppError } from '@ayon/lib-errors';

/** Перевод по счёту. Вебхука нет: платёж подтверждает бухгалтер в админке. */
export class ManualInvoiceGateway implements PaymentGateway {
  readonly id = 'manual_invoice';
  async createIntent(invoice: { number: number }): Promise<PaymentIntent> {
    return { instructions: `Счёт №${invoice.number}. Реквизиты придут в PDF на почту.` };
  }
  async verifyWebhook(): Promise<VerifiedWebhook> {
    throw new AppError('no_webhooks', 'manual_invoice has no webhooks', 400);
  }
}
