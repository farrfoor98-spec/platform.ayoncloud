import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  CreateStaffBody, IdParams, LoginBody, MfaCodeBody, MfaTokenBody, OtpRequestBody, OtpVerifyBody, PasswordChangeBody,
  PasswordResetBody, RegisterBody, StaffLoginBody, StaffPasswordBody, TotpCodeBody,
  BackupCodesBody, ResetTotpBody, TelegramRequestBody, TelegramVerifyBody,
} from '@ayon/schema';
import { StaffRole } from '@ayon/types';
import { SessionsRepository, TwoFactorRepository, UsersRepository } from '@ayon/repository';
import { AppError } from '@ayon/lib-errors';
import { MODERATOR_ROLES, STAFF_ROLES } from '@ayon/domain';
import { z } from 'zod';
import { AuthService, type ClientMeta } from './auth.service';
import { Auth, Client, Public, Staff, type AuthContext } from './auth.guard';
import { CLIENT_COOKIE, STAFF_COOKIE, clearSessionCookie, clientIp, parse, setSessionCookie } from './http';

const meta = (req: Request): ClientMeta => ({ ip: clientIp(req), userAgent: req.headers['user-agent'] ?? null });

/** Кабинет клиента: /v1/auth/* */
@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly users: UsersRepository, private readonly sessions: SessionsRepository, private readonly twoFactor: TwoFactorRepository) {}

  @Public() @Post('otp/request') @HttpCode(202)
  async otpRequest(@Body() body: unknown, @Req() req: Request) {
    await this.auth.requestOtp(parse(OtpRequestBody, body), meta(req));
  }

  @Public() @Post('otp/verify') @HttpCode(200)
  otpVerify(@Body() body: unknown) {
    return this.auth.verifyOtp(parse(OtpVerifyBody, body));
  }

  @Public() @Post('register') @HttpCode(201)
  async register(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.register(parse(RegisterBody, body), meta(req));
    setSessionCookie(res, CLIENT_COOKIE, s.token, s.maxAgeMs);
    return { status: 'logged_in' as const };
  }

  @Public() @Post('login') @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.clientLogin(parse(LoginBody, body), meta(req));
    if ('mfaToken' in r) return { status: 'totp' as const, mfaToken: r.mfaToken };
    setSessionCookie(res, CLIENT_COOKIE, r.session.token, r.session.maxAgeMs);
    return { status: 'logged_in' as const };
  }

  @Public() @Post('login/totp') @HttpCode(200)
  async loginTotp(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.clientLoginTotp(parse(MfaCodeBody, body), meta(req));
    setSessionCookie(res, CLIENT_COOKIE, s.token, s.maxAgeMs);
    return { status: 'logged_in' as const };
  }

  @Public() @Post('password/reset') @HttpCode(204)
  async passwordReset(@Body() body: unknown) {
    await this.auth.resetPassword(parse(PasswordResetBody, body));
  }

  @Client() @Post('password/change') @HttpCode(204)
  async passwordChange(@Body() body: unknown, @Auth() a: AuthContext) {
    await this.auth.changePassword(a.userId, a.sessionId, parse(PasswordChangeBody, body));
  }

  @Client() @Post('totp/setup') @HttpCode(200)
  totpSetup(@Auth() a: AuthContext) {
    return this.auth.totpSetup(a.userId);
  }

  /** Включение → 10 резервных кодов, показываются один раз (change add-2fa). */
  @Client() @Post('totp/confirm') @HttpCode(200)
  async totpConfirm(@Body() body: unknown, @Auth() a: AuthContext) {
    return { backupCodes: await this.users.confirmTotp(a.userId, parse(TotpCodeBody, body).code.trim()) };
  }

  @Client() @Post('backup-codes') @HttpCode(200)
  backupCodes(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.auth.regenerateBackupCodes(a.userId, parse(BackupCodesBody, body).code);
  }

  // ---- Telegram (change add-2fa): привязка из «Безопасности» и вход по коду из бота

  @Client() @Post('telegram/link') @HttpCode(200)
  telegramLink(@Auth() a: AuthContext) {
    return this.auth.telegramLink(a.userId);
  }

  @Client() @Delete('telegram/link') @HttpCode(204)
  async telegramUnlink(@Auth() a: AuthContext) {
    await this.twoFactor.unlink(a.userId);
  }

  @Public() @Post('telegram/request') @HttpCode(200)
  telegramRequest(@Body() body: unknown) {
    return this.auth.telegramRequest(parse(TelegramRequestBody, body));
  }

  @Public() @Post('telegram/verify') @HttpCode(200)
  async telegramVerify(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.telegramVerify(parse(TelegramVerifyBody, body), meta(req));
    if ('mfaToken' in r) return { status: 'totp' as const, mfaToken: r.mfaToken };
    setSessionCookie(res, CLIENT_COOKIE, r.session.token, r.session.maxAgeMs);
    return { status: 'logged_in' as const };
  }

  @Client() @Post('totp/disable') @HttpCode(204)
  async totpDisable(@Body() body: unknown, @Auth() a: AuthContext) {
    await this.users.disableTotp(a.userId, parse(TotpCodeBody, body).code.trim());
  }

  @Client() @Post('logout') @HttpCode(204)
  async logout(@Auth() a: AuthContext, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revoke(a.sessionId);
    clearSessionCookie(res, CLIENT_COOKIE);
  }

  @Client() @Get('me')
  async me(@Auth() a: AuthContext) {
    return { ...(await this.users.profile(a.userId)), ...(await this.twoFactor.status(a.userId)), kind: a.kind };
  }
}

/** Паспорт — только владельцу аккаунта (spec client-onboarding → Personal data protection); сотрудникам — /v1/admin/accounts/:id/identity. */
@Controller('v1/accounts')
export class AccountsController {
  constructor(private readonly users: UsersRepository) {}

  @Client() @Get(':id/identity')
  identity(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.users.readIdentityDocument(parse(IdParams, params).id, { id: a.userId, role: a.role });
  }
}

/** Вход в админку: /v1/admin/auth/* */
@Controller('v1/admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AuthService, private readonly users: UsersRepository, private readonly sessions: SessionsRepository, private readonly twoFactor: TwoFactorRepository) {}

  @Public() @Post('login') @HttpCode(200)
  login(@Body() body: unknown, @Req() req: Request) {
    return this.auth.staffLogin(parse(StaffLoginBody, body), meta(req));
  }

  @Public() @Post('password') @HttpCode(200)
  password(@Body() body: unknown) {
    return this.auth.staffSetPassword(parse(StaffPasswordBody, body));
  }

  @Public() @Post('totp/enroll') @HttpCode(200)
  enroll(@Body() body: unknown) {
    return this.auth.staffEnroll(parse(MfaTokenBody, body));
  }

  @Public() @Post('totp') @HttpCode(200)
  async totp(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.staffTotp(parse(MfaCodeBody, body), meta(req));
    setSessionCookie(res, STAFF_COOKIE, s.token);
    return { status: 'logged_in' as const, ...(s.backupCodes ? { backupCodes: s.backupCodes } : {}) };
  }

  @Staff(...STAFF_ROLES) @Post('backup-codes') @HttpCode(200)
  backupCodes(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.auth.regenerateBackupCodes(a.userId, parse(BackupCodesBody, body).code);
  }

  @Staff(...STAFF_ROLES) @Post('logout') @HttpCode(204)
  async logout(@Auth() a: AuthContext, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revoke(a.sessionId);
    clearSessionCookie(res, STAFF_COOKIE);
  }

  @Staff(...STAFF_ROLES) @Get('me')
  async me(@Auth() a: AuthContext) {
    return { ...(await this.users.profile(a.userId)), ...(await this.twoFactor.status(a.userId)), kind: a.kind };
  }
}

/** Сотрудники и клиенты в админке (spec staff-auth, client-auth → Lost authenticator). */
@Controller('v1/admin')
export class AdminUsersController {
  constructor(private readonly users: UsersRepository) {}

  @Staff('admin') @Get('staff')
  async staff() {
    return (await this.users.listStaff()).map((s) => ({ id: s.id, fullName: s.fullName, email: s.email, role: s.role, blocked: !!s.blockedAt, totpEnabled: !!s.totpEnabledAt }));
  }

  @Staff('admin') @Post('staff') @HttpCode(201)
  async createStaff(@Body() body: unknown, @Auth() a: AuthContext) {
    const b = parse(CreateStaffBody, body);
    if (!b.fullName.trim()) throw new AppError('validation_failed', 'invalid fields', 400, { fields: { fullName: 'field_required' } });
    if ([...b.tempPassword].length < 12) throw new AppError('password_too_short', 'password too short', 400, { fields: { tempPassword: 'password_too_short' } });
    return { id: await this.users.createStaff({ ...b, actorId: a.userId }) };
  }

  @Staff('admin') @Post('staff/:id/role') @HttpCode(204)
  async role(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    await this.users.setStaffRole(parse(IdParams, params).id, parse(z.object({ role: StaffRole }), body).role, a.userId);
  }

  @Staff('admin') @Post('users/:id/reset-password') @HttpCode(204)
  async resetPassword(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const { tempPassword } = parse(z.object({ tempPassword: z.string().max(200) }), body);
    if ([...tempPassword].length < 12) throw new AppError('password_too_short', 'password too short', 400, { fields: { tempPassword: 'password_too_short' } });
    await this.users.adminResetPassword(parse(IdParams, params).id, tempPassword, a.userId);
  }

  /** Сброс после проверки личности: причина в журнал, письмо пользователю (change add-2fa). */
  @Staff('admin') @Post('users/:id/reset-totp') @HttpCode(204)
  async resetTotp(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    await this.users.adminResetTotp(parse(IdParams, params).id, parse(ResetTotpBody, body).reason, a.userId);
  }

  @Staff('admin') @Post('users/:id/block') @HttpCode(204)
  async block(@Param() params: unknown, @Auth() a: AuthContext) {
    await this.users.setBlocked(parse(IdParams, params).id, true, a.userId);
  }

  @Staff('admin') @Post('users/:id/unblock') @HttpCode(204)
  async unblock(@Param() params: unknown, @Auth() a: AuthContext) {
    await this.users.setBlocked(parse(IdParams, params).id, false, a.userId);
  }

  @Staff(...MODERATOR_ROLES) @Get('accounts/:id/identity')
  identity(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.users.readIdentityDocument(parse(IdParams, params).id, { id: a.userId, role: a.role });
  }
}
