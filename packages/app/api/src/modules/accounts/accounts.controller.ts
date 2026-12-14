/** Аккаунты пользователя и реквизиты (spec account-profile → Company details, Bank details, Additional company). */
import { Controller } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { Auth, Client, type AuthContext } from '../auth/auth.guard';

import { AccountsService } from './accounts.service';

/** /v1/accounts/:id/identity и /v1/accounts/current/* — в модулях auth и moderation. */
@Controller()
export class AccountDetailsController {
  constructor(private readonly svc: AccountsService) {}

  @Client() @Route('GET /v1/accounts')
  list(@Auth() a: AuthContext) {
    return this.svc.listAccounts(a.userId);
  }

  @Client() @Route('POST /v1/accounts')
  create(@In() i: RouteIn<'POST /v1/accounts'>, @Auth() a: AuthContext) {
    return this.svc.createCompany(a.userId, i.body);
  }

  /** Чужой аккаунт — 404, не раскрывая, существует ли он. */
  @Client() @Route('GET /v1/accounts/:id')
  details(@In() i: RouteIn<'GET /v1/accounts/:id'>, @Auth() a: AuthContext) {
    return this.svc.details(i.params.id, a.userId);
  }

  @Client() @Route('PATCH /v1/accounts/:id')
  update(@In() i: RouteIn<'PATCH /v1/accounts/:id'>, @Auth() a: AuthContext) {
    return this.svc.updateAccount(i.params.id, a.userId, i.body);
  }
}
