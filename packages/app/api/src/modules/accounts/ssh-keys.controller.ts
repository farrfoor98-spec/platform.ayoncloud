/** SSH-ключи выбранного аккаунта, X-Account-Id (spec account-profile → SSH key format, SSH key list). */
import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { IdParams, SshKeyBody } from '@ayon/schema';
import { NotFoundError } from '@ayon/lib-errors';
import { Auth, Client, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { AccountsService } from './accounts.service';

/** Аккаунт из X-Account-Id (членство проверил AuthGuard) или единственный. */
function accountOf(a: AuthContext): string {
  if (!a.accountId) throw new NotFoundError('account');
  return a.accountId;
}

@Controller('v1/ssh-keys')
export class SshKeysController {
  constructor(private readonly svc: AccountsService) {}

  @Client() @Get()
  list(@Auth() a: AuthContext) {
    return this.svc.listKeys(accountOf(a));
  }

  @Client() @Post()
  add(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.svc.addKey(accountOf(a), a.userId, parse(SshKeyBody, body));
  }

  @Client() @Delete(':id') @HttpCode(204)
  async remove(@Param() params: unknown, @Auth() a: AuthContext) {
    await this.svc.removeKey(accountOf(a), a.userId, parse(IdParams, params).id);
  }
}
