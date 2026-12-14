/**
 * Счета и оплата (change add-manual-billing, spec billing): счета клиента в кабинете,
 * «Платежи» и «Заказы» в админке. Подтверждает оплату только бухгалтер или администратор.
 */
import { Controller, HttpCode, Res } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import type { Response } from 'express';
import { STAFF_ROLES } from '@ayon/domain';
import { Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';

import { BillingService } from './billing.service';

@Controller()
export class InvoicesController {
  constructor(private readonly billing: BillingService) {}

  @Client() @Route('GET /v1/invoices')
  list(@Auth() a: AuthContext) {
    return this.billing.list(a.accountId);
  }

  @Client() @Route('GET /v1/invoices/:id')
  get(@In() i: RouteIn<'GET /v1/invoices/:id'>, @Auth() a: AuthContext) {
    return this.billing.get(a.accountId, i.params.id);
  }

  @Client() @Route('GET /v1/invoices/:id/pdf')
  async pdf(@In() i: RouteIn<'GET /v1/invoices/:id/pdf'>, @Auth() a: AuthContext, @Res() res: Response) {
    const { filename, body } = await this.billing.pdf(a.accountId, i.params.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(body);
  }
}

@Controller()
export class AdminBillingController {
  constructor(private readonly billing: BillingService) {}

  @Staff(...STAFF_ROLES) @Route('GET /v1/admin/invoices')
  invoices(@In() i: RouteIn<'GET /v1/admin/invoices'>) {
    return this.billing.adminInvoices(i.query);
  }

  @Staff('accountant', 'admin') @Route('POST /v1/admin/invoices/:id/payments') @HttpCode(200)
  confirm(@In() i: RouteIn<'POST /v1/admin/invoices/:id/payments'>, @Auth() a: AuthContext) {
    return this.billing.confirm(i.params.id, i.body, a.userId);
  }

  @Staff(...STAFF_ROLES) @Route('GET /v1/admin/orders')
  orders(@In() i: RouteIn<'GET /v1/admin/orders'>) {
    return this.billing.adminOrders(i.query);
  }
}
