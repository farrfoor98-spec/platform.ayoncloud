/** «Личные данные» и смена почты (spec account-profile → Personal details, Email change request / confirmation). */
import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { EmailChangeBody, EmailConfirmBody, ProfilePatchBody } from '@ayon/schema';
import { Auth, Client, Public, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { AccountsService } from './accounts.service';

@Controller('v1/profile')
export class ProfileController {
  constructor(private readonly svc: AccountsService) {}

  @Client() @Get()
  profile(@Auth() a: AuthContext) {
    return this.svc.profile(a.userId);
  }

  @Client() @Patch() @HttpCode(204)
  async update(@Body() body: unknown, @Auth() a: AuthContext) {
    await this.svc.updateProfile(a.userId, parse(ProfilePatchBody, body));
  }

  @Client() @Post('email') @HttpCode(200)
  requestEmail(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.svc.requestEmailChange(a.userId, parse(EmailChangeBody, body));
  }

  /** Ссылка из письма открывается без входа: токен одноразовый и действует 24 часа. */
  @Public() @Post('email/confirm') @HttpCode(200)
  confirmEmail(@Body() body: unknown) {
    return this.svc.confirmEmailChange(parse(EmailConfirmBody, body).token);
  }
}
