/** Аккаунты пользователя и реквизиты (spec account-profile → Company details, Bank details, Additional company). */
import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AccountPatchBody, CreateCompanyBody, IdParams } from '@ayon/schema';
import { Auth, Client, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { AccountsService } from './accounts.service';

/** /v1/accounts/:id/identity и /v1/accounts/current/* — в модулях auth и moderation. */
@Controller('v1/accounts')
export class AccountDetailsController {
  constructor(private readonly svc: AccountsService) {}

  @Client() @Get()
  list(@Auth() a: AuthContext) {
    return this.svc.listAccounts(a.userId);
  }

  @Client() @Post()
  create(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.svc.createCompany(a.userId, parse(CreateCompanyBody, body));
  }

  /** Чужой аккаунт — 404, не раскрывая, существует ли он. */
  @Client() @Get(':id')
  details(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.svc.details(parse(IdParams, params).id, a.userId);
  }

  @Client() @Patch(':id')
  update(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    return this.svc.updateAccount(parse(IdParams, params).id, a.userId, parse(AccountPatchBody, body));
  }
}
