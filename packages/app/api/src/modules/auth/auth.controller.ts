import { Controller, HttpCode, Req, Res } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import type { Request, Response } from 'express';
import { SessionsRepository, TwoFactorRepository, UsersRepository } from '@ayon/repository';
import { AppError } from '@ayon/lib-errors';
import { MODERATOR_ROLES, STAFF_ROLES } from '@ayon/domain';
import { AuthService, type ClientMeta } from './auth.service';
import { Auth, Client, Public, Staff, type AuthContext } from './auth.guard';
import { CLIENT_COOKIE, STAFF_COOKIE, clearSessionCookie, clientIp, setSessionCookie } from './http';

const meta = (req: Request): ClientMeta => ({ ip: clientIp(req), userAgent: req.headers['user-agent'] ?? null });

/** Кабинет клиента: /v1/auth/* */
@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly users: UsersRepository, private readonly sessions: SessionsRepository, private readonly twoFactor: TwoFactorRepository) {}

  @Public() @Route('POST /v1/auth/otp/request') @HttpCode(202)
  async otpRequest(@In() i: RouteIn<'POST /v1/auth/otp/request'>, @Req() req: Request) {
    await this.auth.requestOtp(i.body, meta(req));
  }

  @Public() @Route('POST /v1/auth/otp/verify') @HttpCode(200)
  otpVerify(@In() i: RouteIn<'POST /v1/auth/otp/verify'>) {
    return this.auth.verifyOtp(i.body);
  }

  @Public() @Route('POST /v1/auth/register') @HttpCode(201)
  async register(@In() i: RouteIn<'POST /v1/auth/register'>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.register(i.body, meta(req));
    setSessionCookie(res, CLIENT_COOKIE, s.token, s.maxAgeMs);
    return { status: 'logged_in' as const };
  }

  @Public() @Route('POST /v1/auth/login') @HttpCode(200)
  async login(@In() i: RouteIn<'POST /v1/auth/login'>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.clientLogin(i.body, meta(req));
    if ('mfaToken' in r) return { status: 'totp' as const, mfaToken: r.mfaToken };
    setSessionCookie(res, CLIENT_COOKIE, r.session.token, r.session.maxAgeMs);
    return { status: 'logged_in' as const };
  }

  @Public() @Route('POST /v1/auth/login/totp') @HttpCode(200)
  async loginTotp(@In() i: RouteIn<'POST /v1/auth/login/totp'>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.clientLoginTotp(i.body, meta(req));
    setSessionCookie(res, CLIENT_COOKIE, s.token, s.maxAgeMs);
    return { status: 'logged_in' as const };
  }

  @Public() @Route('POST /v1/auth/password/reset') @HttpCode(204)
  async passwordReset(@In() i: RouteIn<'POST /v1/auth/password/reset'>) {
    await this.auth.resetPassword(i.body);
  }

  @Client() @Route('POST /v1/auth/password/change') @HttpCode(204)
  async passwordChange(@In() i: RouteIn<'POST /v1/auth/password/change'>, @Auth() a: AuthContext) {
    await this.auth.changePassword(a.userId, a.sessionId, i.body);
  }

  @Client() @Route('POST /v1/auth/totp/setup') @HttpCode(200)
  totpSetup(@Auth() a: AuthContext) {
    return this.auth.totpSetup(a.userId);
  }

  /** Включение → 10 резервных кодов, показываются один раз (change add-2fa). */
  @Client() @Route('POST /v1/auth/totp/confirm') @HttpCode(200)
  async totpConfirm(@In() i: RouteIn<'POST /v1/auth/totp/confirm'>, @Auth() a: AuthContext) {
    return { backupCodes: await this.users.confirmTotp(a.userId, i.body.code.trim()) };
  }

  @Client() @Route('POST /v1/auth/backup-codes') @HttpCode(200)
  backupCodes(@In() i: RouteIn<'POST /v1/auth/backup-codes'>, @Auth() a: AuthContext) {
    return this.auth.regenerateBackupCodes(a.userId, i.body.code);
  }

  // ---- Telegram (change add-2fa): привязка из «Безопасности» и вход по коду из бота

  @Client() @Route('POST /v1/auth/telegram/link') @HttpCode(200)
  telegramLink(@Auth() a: AuthContext) {
    return this.auth.telegramLink(a.userId);
  }

  @Client() @Route('DELETE /v1/auth/telegram/link') @HttpCode(204)
  async telegramUnlink(@Auth() a: AuthContext) {
    await this.twoFactor.unlink(a.userId);
  }

  @Public() @Route('POST /v1/auth/telegram/request') @HttpCode(200)
  telegramRequest(@In() i: RouteIn<'POST /v1/auth/telegram/request'>) {
    return this.auth.telegramRequest(i.body);
  }

  @Public() @Route('POST /v1/auth/telegram/verify') @HttpCode(200)
  async telegramVerify(@In() i: RouteIn<'POST /v1/auth/telegram/verify'>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.telegramVerify(i.body, meta(req));
    if ('mfaToken' in r) return { status: 'totp' as const, mfaToken: r.mfaToken };
    setSessionCookie(res, CLIENT_COOKIE, r.session.token, r.session.maxAgeMs);
    return { status: 'logged_in' as const };
  }

  @Client() @Route('POST /v1/auth/totp/disable') @HttpCode(204)
  async totpDisable(@In() i: RouteIn<'POST /v1/auth/totp/disable'>, @Auth() a: AuthContext) {
    await this.users.disableTotp(a.userId, i.body.code.trim());
  }

  @Client() @Route('POST /v1/auth/logout') @HttpCode(204)
  async logout(@Auth() a: AuthContext, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revoke(a.sessionId);
    clearSessionCookie(res, CLIENT_COOKIE);
  }

  @Client() @Route('GET /v1/auth/me')
  async me(@Auth() a: AuthContext) {
    return { ...(await this.users.profile(a.userId)), ...(await this.twoFactor.status(a.userId)), kind: a.kind };
  }
}

/** Паспорт — только владельцу аккаунта (spec client-onboarding → Personal data protection); сотрудникам — /v1/admin/accounts/:id/identity. */
@Controller()
export class AccountsController {
  constructor(private readonly users: UsersRepository) {}

  @Client() @Route('GET /v1/accounts/:id/identity')
  identity(@In() i: RouteIn<'GET /v1/accounts/:id/identity'>, @Auth() a: AuthContext) {
    return this.users.readIdentityDocument(i.params.id, { id: a.userId, role: a.role });
  }
}

/** Вход в админку: /v1/admin/auth/* */
@Controller()
export class AdminAuthController {
  constructor(private readonly auth: AuthService, private readonly users: UsersRepository, private readonly sessions: SessionsRepository, private readonly twoFactor: TwoFactorRepository) {}

  @Public() @Route('POST /v1/admin/auth/login') @HttpCode(200)
  login(@In() i: RouteIn<'POST /v1/admin/auth/login'>, @Req() req: Request) {
    return this.auth.staffLogin(i.body, meta(req));
  }

  @Public() @Route('POST /v1/admin/auth/password') @HttpCode(200)
  password(@In() i: RouteIn<'POST /v1/admin/auth/password'>) {
    return this.auth.staffSetPassword(i.body);
  }

  @Public() @Route('POST /v1/admin/auth/totp/enroll') @HttpCode(200)
  enroll(@In() i: RouteIn<'POST /v1/admin/auth/totp/enroll'>) {
    return this.auth.staffEnroll(i.body);
  }

  @Public() @Route('POST /v1/admin/auth/totp') @HttpCode(200)
  async totp(@In() i: RouteIn<'POST /v1/admin/auth/totp'>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.staffTotp(i.body, meta(req));
    setSessionCookie(res, STAFF_COOKIE, s.token);
    return { status: 'logged_in' as const, ...(s.backupCodes ? { backupCodes: s.backupCodes } : {}) };
  }

  @Staff(...STAFF_ROLES) @Route('POST /v1/admin/auth/backup-codes') @HttpCode(200)
  backupCodes(@In() i: RouteIn<'POST /v1/admin/auth/backup-codes'>, @Auth() a: AuthContext) {
    return this.auth.regenerateBackupCodes(a.userId, i.body.code);
  }

  @Staff(...STAFF_ROLES) @Route('POST /v1/admin/auth/logout') @HttpCode(204)
  async logout(@Auth() a: AuthContext, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revoke(a.sessionId);
    clearSessionCookie(res, STAFF_COOKIE);
  }

  @Staff(...STAFF_ROLES) @Route('GET /v1/admin/auth/me')
  async me(@Auth() a: AuthContext) {
    return { ...(await this.users.profile(a.userId)), ...(await this.twoFactor.status(a.userId)), kind: a.kind };
  }
}

/** Сотрудники и клиенты в админке (spec staff-auth, client-auth → Lost authenticator). */
@Controller()
export class AdminUsersController {
  constructor(private readonly users: UsersRepository) {}

  @Staff('admin') @Route('GET /v1/admin/staff')
  async staff() {
    return (await this.users.listStaff()).map((s) => ({ id: s.id, fullName: s.fullName, email: s.email, role: s.role, blocked: !!s.blockedAt, totpEnabled: !!s.totpEnabledAt }));
  }

  @Staff('admin') @Route('POST /v1/admin/staff') @HttpCode(201)
  async createStaff(@In() i: RouteIn<'POST /v1/admin/staff'>, @Auth() a: AuthContext) {
    const b = i.body;
    if (!b.fullName.trim()) throw new AppError('validation_failed', 'invalid fields', 400, { fields: { fullName: 'field_required' } });
    if ([...b.tempPassword].length < 12) throw new AppError('password_too_short', 'password too short', 400, { fields: { tempPassword: 'password_too_short' } });
    return { id: await this.users.createStaff({ ...b, actorId: a.userId }) };
  }

  @Staff('admin') @Route('POST /v1/admin/staff/:id/role') @HttpCode(204)
  async role(@In() i: RouteIn<'POST /v1/admin/staff/:id/role'>, @Auth() a: AuthContext) {
    await this.users.setStaffRole(i.params.id, i.body.role, a.userId);
  }

  @Staff('admin') @Route('POST /v1/admin/users/:id/reset-password') @HttpCode(204)
  async resetPassword(@In() i: RouteIn<'POST /v1/admin/users/:id/reset-password'>, @Auth() a: AuthContext) {
    const { tempPassword } = i.body;
    if ([...tempPassword].length < 12) throw new AppError('password_too_short', 'password too short', 400, { fields: { tempPassword: 'password_too_short' } });
    await this.users.adminResetPassword(i.params.id, tempPassword, a.userId);
  }

  /** Сброс после проверки личности: причина в журнал, письмо пользователю (change add-2fa). */
  @Staff('admin') @Route('POST /v1/admin/users/:id/reset-totp') @HttpCode(204)
  async resetTotp(@In() i: RouteIn<'POST /v1/admin/users/:id/reset-totp'>, @Auth() a: AuthContext) {
    await this.users.adminResetTotp(i.params.id, i.body.reason, a.userId);
  }

  @Staff('admin') @Route('POST /v1/admin/users/:id/block') @HttpCode(204)
  async block(@In() i: RouteIn<'POST /v1/admin/users/:id/block'>, @Auth() a: AuthContext) {
    await this.users.setBlocked(i.params.id, true, a.userId);
  }

  @Staff('admin') @Route('POST /v1/admin/users/:id/unblock') @HttpCode(204)
  async unblock(@In() i: RouteIn<'POST /v1/admin/users/:id/unblock'>, @Auth() a: AuthContext) {
    await this.users.setBlocked(i.params.id, false, a.userId);
  }

  @Staff(...MODERATOR_ROLES) @Route('GET /v1/admin/accounts/:id/identity')
  identity(@In() i: RouteIn<'GET /v1/admin/accounts/:id/identity'>, @Auth() a: AuthContext) {
    return this.users.readIdentityDocument(i.params.id, { id: a.userId, role: a.role });
  }
}
