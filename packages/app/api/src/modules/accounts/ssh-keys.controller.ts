/** SSH-ключи выбранного аккаунта, X-Account-Id (spec account-profile → SSH key format, SSH key list). */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { NotFoundError } from '@ayon/lib-errors';
import { Auth, Client, type AuthContext } from '../auth/auth.guard';

import { AccountsService } from './accounts.service';

/** Аккаунт из X-Account-Id (членство проверил AuthGuard) или единственный. */
function accountOf(a: AuthContext): string {
  if (!a.accountId) throw new NotFoundError('account');
  return a.accountId;
}

@Controller()
export class SshKeysController {
  constructor(private readonly svc: AccountsService) {}

  @Client() @Route('GET /v1/ssh-keys')
  list(@Auth() a: AuthContext) {
    return this.svc.listKeys(accountOf(a));
  }

  @Client() @Route('POST /v1/ssh-keys')
  add(@In() i: RouteIn<'POST /v1/ssh-keys'>, @Auth() a: AuthContext) {
    return this.svc.addKey(accountOf(a), a.userId, i.body);
  }

  @Client() @Route('DELETE /v1/ssh-keys/:id') @HttpCode(204)
  async remove(@In() i: RouteIn<'DELETE /v1/ssh-keys/:id'>, @Auth() a: AuthContext) {
    await this.svc.removeKey(accountOf(a), a.userId, i.params.id);
  }
}
