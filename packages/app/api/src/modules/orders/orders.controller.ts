/**
 * Заказ сервера (change add-vps-ordering, spec ordering): расчёт цены для клиента и оформление для одобренного аккаунта.
 */
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CreateDedicatedOrderBody, CreateDomainOrderBody, CreateVpsOrderBody, QuoteBody } from '@ayon/schema';
import { AppError } from '@ayon/lib-errors';
import { ActiveAccount, ApprovedAccount, Auth, Client, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { OrdersService } from './orders.service';

@Controller('v1/orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** Без записи в базу; вызывается мастером на каждое изменение выбора. */
  @Client() @Post('quote') @HttpCode(200)
  quote(@Body() body: unknown) {
    return this.orders.quote(parse(QuoteBody, body));
  }

  @Client() @ActiveAccount() @ApprovedAccount() @Post('vps')
  vps(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.orders.checkout('vps', parse(CreateVpsOrderBody, body), account(a), a.userId);
  }

  @Client() @ActiveAccount() @ApprovedAccount() @Post('dedicated')
  dedicated(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.orders.checkout('dedicated', parse(CreateDedicatedOrderBody, body), account(a), a.userId);
  }

  /** Домены (change add-domain-ordering): несколько имён — один заказ и счёт. */
  @Client() @ActiveAccount() @ApprovedAccount() @Post('domains')
  domains(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.orders.checkoutDomains(parse(CreateDomainOrderBody, body), account(a), a.userId);
  }
}

/** @ApprovedAccount() уже отказал без аккаунта; проверка — для типов. */
function account(a: AuthContext): string {
  if (!a.accountId) throw new AppError('account_not_approved', 'account not approved', 403);
  return a.accountId;
}
