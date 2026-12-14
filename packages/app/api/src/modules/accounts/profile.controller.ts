/** «Личные данные» и смена почты (spec account-profile → Personal details, Email change request / confirmation). */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { Auth, Client, Public, type AuthContext } from '../auth/auth.guard';

import { AccountsService } from './accounts.service';

@Controller()
export class ProfileController {
  constructor(private readonly svc: AccountsService) {}

  @Client() @Route('GET /v1/profile')
  profile(@Auth() a: AuthContext) {
    return this.svc.profile(a.userId);
  }

  @Client() @Route('PATCH /v1/profile') @HttpCode(204)
  async update(@In() i: RouteIn<'PATCH /v1/profile'>, @Auth() a: AuthContext) {
    await this.svc.updateProfile(a.userId, i.body);
  }

  @Client() @Route('POST /v1/profile/email') @HttpCode(200)
  requestEmail(@In() i: RouteIn<'POST /v1/profile/email'>, @Auth() a: AuthContext) {
    return this.svc.requestEmailChange(a.userId, i.body);
  }

  /** Ссылка из письма открывается без входа: токен одноразовый и действует 24 часа. */
  @Public() @Route('POST /v1/profile/email/confirm') @HttpCode(200)
  confirmEmail(@In() i: RouteIn<'POST /v1/profile/email/confirm'>) {
    return this.svc.confirmEmailChange(i.body.token);
  }
}
