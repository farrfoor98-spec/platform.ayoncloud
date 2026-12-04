export interface PaymentIntent { redirectUrl?: string; qrPayload?: string; instructions?: string }
export interface VerifiedWebhook { externalId: string; invoiceNumber: number; amount: number; succeeded: boolean; raw: unknown }
/** Порт платёжного шлюза. Реализации: payment-manual-invoice (этап 1), payment-<банк> (после договора). */
export interface PaymentGateway {
  readonly id: string;
  createIntent(invoice: { number: number; total: number; accountId: string }): Promise<PaymentIntent>;
  /** Проверяет подпись. Неверная подпись — исключение, платёж не записывается. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string>): Promise<VerifiedWebhook>;
}
