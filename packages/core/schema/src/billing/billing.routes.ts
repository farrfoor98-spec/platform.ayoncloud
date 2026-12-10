import { z } from 'zod';
import {
  AdminInvoicesDto, AdminInvoicesQuery, AdminOrdersDto, AdminOrdersQuery, ConfirmPaymentBody, ConfirmPaymentDto,
  InvoiceDto, InvoiceIdParams, InvoicesDto,
} from './billing.schemas';

/** Маршруты счетов и оплаты (change add-manual-billing). Объединяются в ApiSchemas (src/index.ts). */
export const billingRoutes = {
  'GET /v1/invoices': { response: InvoicesDto },
  'GET /v1/invoices/:id': { params: InvoiceIdParams, response: InvoiceDto },
  /** application/pdf, имя файла INV-<год>-<номер>.pdf. */
  'GET /v1/invoices/:id/pdf': { params: InvoiceIdParams, response: z.unknown() },
  'GET /v1/admin/invoices': { query: AdminInvoicesQuery, response: AdminInvoicesDto },
  'POST /v1/admin/invoices/:id/payments': { params: InvoiceIdParams, body: ConfirmPaymentBody, response: ConfirmPaymentDto },
  'GET /v1/admin/orders': { query: AdminOrdersQuery, response: AdminOrdersDto },
} as const;
