/**
 * Заказ сервера (change add-vps-ordering, spec ordering): расчёт цены для клиента и оформление для одобренного аккаунта.
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { AppError } from '@ayon/lib-errors';
import { ActiveAccount, ApprovedAccount, Auth, Client, type AuthContext } from '../auth/auth.guard';

import { OrdersService } from './orders.service';

@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** Без записи в базу; вызывается мастером на каждое изменение выбора. */
  @Client() @Route('POST /v1/orders/quote') @HttpCode(200)
  quote(@In() i: RouteIn<'POST /v1/orders/quote'>) {
    return this.orders.quote(i.body);
  }

  @Client() @ActiveAccount() @ApprovedAccount() @Route('POST /v1/orders/vps')
  vps(@In() i: RouteIn<'POST /v1/orders/vps'>, @Auth() a: AuthContext) {
    return this.orders.checkout('vps', i.body, account(a), a.userId);
  }

  @Client() @ActiveAccount() @ApprovedAccount() @Route('POST /v1/orders/dedicated')
  dedicated(@In() i: RouteIn<'POST /v1/orders/dedicated'>, @Auth() a: AuthContext) {
    return this.orders.checkout('dedicated', i.body, account(a), a.userId);
  }

  /** Домены (change add-domain-ordering): несколько имён — один заказ и счёт. */
  @Client() @ActiveAccount() @ApprovedAccount() @Route('POST /v1/orders/domains')
  domains(@In() i: RouteIn<'POST /v1/orders/domains'>, @Auth() a: AuthContext) {
    return this.orders.checkoutDomains(i.body, account(a), a.userId);
  }
}

/** @ApprovedAccount() уже отказал без аккаунта; проверка — для типов. */
function account(a: AuthContext): string {
  if (!a.accountId) throw new AppError('account_not_approved', 'account not approved', 403);
  return a.accountId;
}
