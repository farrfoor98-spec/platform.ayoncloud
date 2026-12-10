/**
 * Счета и оплата (change add-manual-billing, spec billing): счета клиента в кабинете,
 * «Платежи» и «Заказы» в админке. Подтверждает оплату только бухгалтер или администратор.
 */
import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AdminInvoicesQuery, AdminOrdersQuery, ConfirmPaymentBody, InvoiceIdParams } from '@ayon/schema';
import { STAFF_ROLES } from '@ayon/domain';
import { Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { BillingService } from './billing.service';

@Controller('v1/invoices')
export class InvoicesController {
  constructor(private readonly billing: BillingService) {}

  @Client() @Get()
  list(@Auth() a: AuthContext) {
    return this.billing.list(a.accountId);
  }

  @Client() @Get(':id')
  get(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.billing.get(a.accountId, parse(InvoiceIdParams, params).id);
  }

  @Client() @Get(':id/pdf')
  async pdf(@Param() params: unknown, @Auth() a: AuthContext, @Res() res: Response) {
    const { filename, body } = await this.billing.pdf(a.accountId, parse(InvoiceIdParams, params).id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(body);
  }
}

@Controller('v1/admin')
export class AdminBillingController {
  constructor(private readonly billing: BillingService) {}

  @Staff(...STAFF_ROLES) @Get('invoices')
  invoices(@Query() query: unknown) {
    return this.billing.adminInvoices(parse(AdminInvoicesQuery, query));
  }

  @Staff('accountant', 'admin') @Post('invoices/:id/payments') @HttpCode(200)
  confirm(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    return this.billing.confirm(parse(InvoiceIdParams, params).id, parse(ConfirmPaymentBody, body), a.userId);
  }

  @Staff(...STAFF_ROLES) @Get('orders')
  orders(@Query() query: unknown) {
    return this.billing.adminOrders(parse(AdminOrdersQuery, query));
  }
}
