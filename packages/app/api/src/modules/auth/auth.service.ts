/**
 * Сценарии входа и регистрации (specs phone-verification, client-onboarding, client-auth, staff-auth).
 * Данные и шифрование — в @ayon/repository, правила — в @ayon/domain; здесь — порядок шагов и коды ошибок.
 */
import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { AccountDocumentErrorCode, AccountKind, AuthErrorCode, Locale, OtpPurpose, StaffRole } from '@ayon/types';
import { twoFactorText } from '@ayon/dictionary';
import type { RegisterBody } from '@ayon/schema';
import { type Db } from '@ayon/db';
import { AccountDocumentsRepository, OtpRepository, SessionsRepository, TwoFactorRepository, UsersRepository, type LoginUser } from '@ayon/repository';
import { AppError } from '@ayon/lib-errors';
import {
  isValidPassportNumber, normalizePassportNumber, givenDocuments, missingDocumentFields, MIN_CLIENT_AGE, PASSWORD_MIN_LENGTH, SESSION, ageOn, generateTelegramCode, isLoginLocked, isStaffRole, isValidTaxId, normalizePhone, secondFactorKind,
} from '@ayon/domain';
import { DB, PROVIDERS } from '../../composition/tokens';
import type { Providers } from '../../composition/providers';

/** Пользователь, которого нет: та же работа для неизвестного логина в telegram/request. */
const NOBODY = '00000000-0000-0000-0000-000000000000';

export interface ClientMeta { ip: string | null; userAgent: string | null }
export interface IssuedSession { token: string; maxAgeMs?: number }

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function phoneOrThrow(input: string): string {
  const p = normalizePhone(input);
  if (!p) throw new AppError('phone_invalid', 'phone invalid', 400, { fields: { phone: 'phone_invalid' } });
  return p;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly otp: OtpRepository,
    private readonly twoFactor: TwoFactorRepository,
    @Inject(PROVIDERS) private readonly providers: Providers,
  ) {}

  // ---- SMS-код

  async requestOtp(v: { phone: string; purpose: OtpPurpose; locale: Locale }, meta: ClientMeta) {
    const phone = phoneOrThrow(v.phone);
    // Восстановление для незарегистрированного номера: тот же ответ, но SMS не отправляется.
    if (v.purpose === 'reset' && !(await this.users.phoneRegistered(phone))) return;
    await this.otp.request({ phone, purpose: v.purpose, ip: meta.ip, locale: v.locale });
  }

  async verifyOtp(v: { phone: string; purpose: OtpPurpose; code: string }) {
    const phone = phoneOrThrow(v.phone);
    const { token } = await this.otp.verify({ phone, purpose: v.purpose, code: v.code.trim() });
    if (v.purpose === 'register' && (await this.users.phoneRegistered(phone))) throw new AppError('phone_registered', 'phone registered', 409);
    return { token };
  }

  // ---- Регистрация

  async register(b: z.output<typeof RegisterBody>, meta: ClientMeta): Promise<IssuedSession> {
    const phone = normalizePhone(b.phone);
    const fields = validateRegistration(b, phone);
    if (Object.keys(fields).length) throw new AppError('validation_failed', 'invalid fields', 400, { fields });
    return this.db.transaction(async (tx) => {
      await this.otp.consumeToken(tx, { token: b.registrationToken, phone: phone!, purpose: 'register', expiredCode: 'registration_expired' });
      const { userId, accountId } = await this.users.registerClient(tx, {
        phone: phone!, kind: b.kind, fullName: b.fullName, email: b.email, password: b.password, locale: b.locale,
        person: b.kind === 'person' ? { ...b.person!, passportNumber: normalizePassportNumber(b.person!.passportNumber) } : undefined,
        company: b.kind === 'company' ? b.company : undefined,
      });
      await AccountDocumentsRepository.bindIn(tx, { accountId, kind: b.kind, owner: { phoneHash: this.otp.phoneHash(phone!) }, documents: b.documents });
      // Регистрация — как вход без «Запомнить»: сессия до закрытия браузера.
      const s = await this.sessions.create({ userId, kind: 'client', remember: false, ip: meta.ip, userAgent: meta.userAgent }, tx);
      return { token: s.token };
    });
  }

  // ---- Вход клиента

  async clientLogin(v: { login: string; password: string; remember: boolean }, meta: ClientMeta): Promise<{ session: IssuedSession } | { mfaToken: string }> {
    const found = await this.users.findForLogin(v.login);
    // Сотрудник на экране кабинета — как неизвестный логин.
    const user = found && !isStaffRole(found.role) ? found : null;
    if (user && isLoginLocked(user.lockedUntil, new Date())) throw new AppError('login_locked', 'locked', 423);
    if (!(await this.users.verifyPassword(user, v.password))) {
      if (user) await this.failAndMaybeLock(user);
      throw new AppError('invalid_credentials', 'invalid credentials', 401);
    }
    if (user!.blockedAt) throw new AppError('user_blocked', 'blocked', 403);
    if (user!.totpEnabled) {
      const m = await this.sessions.create({ userId: user!.id, kind: 'mfa_pending', remember: v.remember, ...meta });
      return { mfaToken: m.token };
    }
    await this.users.resetLoginFailures(user!.id);
    return { session: await this.issueClient(user!.id, v.remember, meta) };
  }

  async clientLoginTotp(v: { mfaToken: string; code: string }, meta: ClientMeta): Promise<IssuedSession> {
    const { pending, user } = await this.pending(v.mfaToken);
    if (isStaffRole(user.role)) throw new AppError('unauthenticated', 'no session', 401);
    if (isLoginLocked(user.lockedUntil, new Date())) throw new AppError('login_locked', 'locked', 423);
    const failed = await this.checkSecondFactor(user.id, v.code);
    if (failed) {
      await this.failAndMaybeLock(user);
      await this.sessions.revoke(pending.id).catch(() => undefined);
      throw new AppError(failed, 'wrong second factor', 401);
    }
    await this.sessions.revoke(pending.id);
    await this.users.resetLoginFailures(user.id);
    return this.issueClient(user.id, pending.remember, meta);
  }

  private async issueClient(userId: string, remember: boolean, meta: ClientMeta): Promise<IssuedSession> {
    const s = await this.sessions.create({ userId, kind: 'client', remember, ...meta });
    return { token: s.token, maxAgeMs: remember ? SESSION.client.rememberMaxMs : undefined };
  }

  // ---- Пароль и второй фактор клиента

  async resetPassword(v: { resetToken: string; phone: string; newPassword: string }) {
    const phone = phoneOrThrow(v.phone);
    if ([...v.newPassword].length < PASSWORD_MIN_LENGTH) throw fieldError('newPassword', 'password_too_short');
    await this.db.transaction(async (tx) => {
      await this.otp.consumeToken(tx, { token: v.resetToken, phone, purpose: 'reset', expiredCode: 'reset_expired' });
      const userId = await this.users.setPasswordByPhone(tx, phone, v.newPassword);
      await this.sessions.revokeAllForUser(userId, {}, tx);
    });
  }

  /**
   * Текущий пароль в кабинете (смена пароля и почты): неверный — неудачная попытка входа с блокировкой на 15 минут,
   * во время блокировки — 423 login_locked, верный — сбрасывает счётчик (spec client-auth → Password change).
   */
  async verifyCurrentPassword(userId: string, password: string, field: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new AppError('unauthenticated', 'no user', 401);
    if (isLoginLocked(user.lockedUntil, new Date())) throw new AppError('login_locked', 'locked', 423);
    if (!(await this.users.verifyPassword(user, password))) {
      if (await this.failAndMaybeLock(user)) throw new AppError('login_locked', 'locked', 423);
      throw fieldError(field, 'password_wrong');
    }
    if (user.failedLoginCount) await this.users.resetLoginFailures(userId);
  }

  async changePassword(userId: string, sessionId: string, v: { currentPassword: string; newPassword: string }) {
    await this.verifyCurrentPassword(userId, v.currentPassword, 'currentPassword');
    if ([...v.newPassword].length < PASSWORD_MIN_LENGTH) throw fieldError('newPassword', 'password_too_short');
    await this.users.setPassword(userId, v.newPassword);
    await this.sessions.revokeAllForUser(userId, { exceptId: sessionId });
  }

  async totpSetup(userId: string) {
    const u = await this.users.findById(userId);
    if (u?.totpEnabled) throw new AppError('conflict', 'two-factor already enabled', 409);
    return this.users.beginTotpSetup(userId);
  }

  // ---- Вход сотрудника

  async staffLogin(v: { email: string; password: string }, meta: ClientMeta) {
    const found = await this.users.findForLogin(v.email);
    const user = found && isStaffRole(found.role) ? found : null;
    if (user && isLoginLocked(user.lockedUntil, new Date())) {
      await this.users.auditLogin({ userId: user.id, login: v.email, ok: false, ip: meta.ip, reason: 'locked' });
      throw new AppError('login_locked', 'locked', 423);
    }
    if (!(await this.users.verifyPassword(user, v.password))) {
      if (user) await this.failAndMaybeLock(user);
      await this.users.auditLogin({ userId: user?.id ?? null, login: v.email, ok: false, ip: meta.ip, reason: 'password' });
      throw new AppError('staff_invalid_credentials', 'invalid credentials', 401);
    }
    if (user!.blockedAt) {
      await this.users.auditLogin({ userId: user!.id, login: v.email, ok: false, ip: meta.ip, reason: 'blocked' });
      throw new AppError('staff_blocked', 'blocked', 403);
    }
    const m = await this.sessions.create({ userId: user!.id, kind: 'mfa_pending', ...meta });
    return { next: staffNext(user!), mfaToken: m.token };
  }

  async staffSetPassword(v: { mfaToken: string; newPassword: string }) {
    const { user } = await this.pending(v.mfaToken, true);
    if (!user.mustChangePassword) throw new AppError('conflict', 'password change not required', 409);
    if ([...v.newPassword].length < PASSWORD_MIN_LENGTH) throw fieldError('newPassword', 'password_too_short');
    if (await this.users.verifyPassword(user, v.newPassword)) throw fieldError('newPassword', 'password_same');
    await this.users.setPassword(user.id, v.newPassword);
    return { next: staffNext({ ...user, mustChangePassword: false }), mfaToken: v.mfaToken };
  }

  async staffEnroll(v: { mfaToken: string }) {
    const { user } = await this.pending(v.mfaToken, true);
    // Подключение — только если второго фактора ещё нет: иначе знание пароля позволило бы заменить аутентификатор.
    if (user.mustChangePassword || user.totpEnabled) throw new AppError('conflict', 'enroll not allowed', 409);
    return this.users.beginTotpSetup(user.id);
  }

  async staffTotp(v: { mfaToken: string; code: string }, meta: ClientMeta): Promise<IssuedSession & { backupCodes?: string[] }> {
    const { pending, user } = await this.pending(v.mfaToken, true);
    if (user.mustChangePassword) throw new AppError('conflict', 'password change required', 409);
    if (isLoginLocked(user.lockedUntil, new Date())) throw new AppError('login_locked', 'locked', 423);
    // Первое подключение приложения — только код из приложения; в ответ — резервные коды (change add-2fa).
    let backupCodes: string[] | undefined;
    const failed = user.totpEnabled
      ? await this.checkSecondFactor(user.id, v.code)
      : await this.users.confirmTotp(user.id, v.code.trim()).then((c) => { backupCodes = c; return null; }, () => 'totp_invalid' as const);
    if (failed) {
      const locked = await this.failAndMaybeLock(user);
      await this.users.auditLogin({ userId: user.id, login: user.email, ok: false, ip: meta.ip, reason: 'totp' });
      if (locked) { await this.sessions.revoke(pending.id); throw new AppError('login_locked', 'locked', 423); }
      throw new AppError(failed, 'wrong second factor', 401);
    }
    await this.sessions.revoke(pending.id);
    await this.users.resetLoginFailures(user.id);
    await this.users.auditLogin({ userId: user.id, login: user.email, ok: true, ip: meta.ip });
    const s = await this.sessions.create({ userId: user.id, kind: 'staff', ...meta });
    return { token: s.token, backupCodes };
  }

  // ---- Второй фактор: резервные коды и вход по коду из Telegram (change add-2fa, spec two-factor)

  /** Перевыпуск резервных кодов — с кодом из приложения. Старый набор перестаёт работать. */
  async regenerateBackupCodes(userId: string, code: string): Promise<{ backupCodes: string[] }> {
    const u = await this.users.findById(userId);
    if (!u?.totpEnabled) throw new AppError('totp_not_enabled', 'two-factor is off', 409);
    if (!(await this.users.verifyTotp(userId, code.trim()))) throw new AppError('totp_invalid', 'wrong totp code', 400);
    return { backupCodes: await this.twoFactor.issueBackupCodes(userId) };
  }

  async telegramLink(userId: string): Promise<{ url: string }> {
    const token = await this.twoFactor.createLinkToken(userId);
    return { url: `https://t.me/${process.env.TELEGRAM_BOT_USERNAME ?? ''}?start=${token}` };
  }

  /**
   * Код входа в Telegram. Неизвестный логин, сотрудник, заблокированный и без привязки — одинаковый 400 telegram_not_linked
   * после той же работы. Код уходит боту сразу, без outbox; сбой Bot API — 503, код не сохраняется.
   */
  async telegramRequest(v: { login: string }): Promise<{ challengeId: string }> {
    const found = await this.users.findForLogin(v.login);
    const user = found && !isStaffRole(found.role) && !found.blockedAt ? found : null;
    const chatId = await this.twoFactor.chatIdOf(user?.id ?? NOBODY);
    if (!user || !chatId) throw new AppError('telegram_not_linked', 'telegram not linked', 400);
    if (isLoginLocked(user.lockedUntil, new Date())) throw new AppError('login_locked', 'locked', 423);
    if (!(await this.twoFactor.canSendLoginCode(user.id))) throw new AppError('telegram_code_too_soon', 'code requested too soon', 429);
    const code = generateTelegramCode();
    try {
      await this.providers.clientChat.sendToChat({ chatId, text: twoFactorText('botLoginCode', user.locale as Locale, { code }) });
    } catch {
      throw new AppError('telegram_unavailable', 'telegram unavailable', 503);
    }
    return { challengeId: await this.twoFactor.saveLoginCode(user.id, code) };
  }

  /** Верный код — как верный пароль: с включённым приложением дальше шаг «Код», иначе сессия кабинета. */
  async telegramVerify(v: { challengeId: string; code: string; remember: boolean }, meta: ClientMeta): Promise<{ session: IssuedSession } | { mfaToken: string }> {
    const r = await this.twoFactor.verifyLoginCode(v.challengeId, v.code.trim());
    if (r.status === 'unknown') throw new AppError('telegram_code_expired', 'code expired', 401);
    const user = await this.users.findById(r.userId);
    if (!user || user.blockedAt || isStaffRole(user.role)) throw new AppError('telegram_code_expired', 'code expired', 401);
    if (isLoginLocked(user.lockedUntil, new Date())) throw new AppError('login_locked', 'locked', 423);
    if (r.status !== 'ok') {
      if (r.status !== 'expired' && (await this.failAndMaybeLock(user))) throw new AppError('login_locked', 'locked', 423);
      throw new AppError(`telegram_code_${r.status}`, 'wrong telegram code', 401);
    }
    if (user.totpEnabled) {
      const m = await this.sessions.create({ userId: user.id, kind: 'mfa_pending', remember: v.remember, ...meta });
      return { mfaToken: m.token };
    }
    await this.users.resetLoginFailures(user.id);
    return { session: await this.issueClient(user.id, v.remember, meta) };
  }

  /** Шаг «Код»: 6 цифр — приложение, иначе резервный код. null — принят, иначе код ошибки. */
  private async checkSecondFactor(userId: string, input: string): Promise<'totp_invalid' | 'backup_code_used' | null> {
    const code = input.trim();
    if (secondFactorKind(code) === 'app') return (await this.users.verifyTotp(userId, code.replace(/\s/g, ''))) ? null : 'totp_invalid';
    const r = await this.twoFactor.useBackupCode(userId, code);
    return r === 'ok' ? null : r === 'used' ? 'backup_code_used' : 'totp_invalid';
  }

  // ---- Общее

  private async pending(mfaToken: string, staff = false): Promise<{ pending: { id: string; remember: boolean }; user: LoginUser }> {
    const s = await this.sessions.find(mfaToken);
    // Истёкший или неизвестный шаг «Код» — «Время на ввод кода вышло. Войдите снова» (change add-2fa).
    if (!s || s.kind !== 'mfa_pending') throw new AppError('challenge_expired', 'mfa session expired', 401);
    const user = await this.users.findById(s.userId);
    if (!user || user.blockedAt || isStaffRole(user.role) !== staff) throw new AppError('challenge_expired', 'mfa session expired', 401);
    return { pending: { id: s.id, remember: s.remember }, user };
  }

  /** Неудачная попытка; true — пользователь теперь заблокирован на 15 минут. */
  private async failAndMaybeLock(user: LoginUser): Promise<boolean> {
    await this.users.recordLoginFailure(user);
    const after = await this.users.findById(user.id);
    return !!after && isLoginLocked(after.lockedUntil, new Date());
  }
}

function staffNext(u: Pick<LoginUser, 'mustChangePassword' | 'totpEnabled'>): 'change_password' | 'enroll' | 'totp' {
  return u.mustChangePassword ? 'change_password' : u.totpEnabled ? 'totp' : 'enroll';
}

function fieldError(field: string, code: AuthErrorCode) {
  return new AppError(code, code, 400, { fields: { [field]: code } });
}

/** Проверка полей регистрации: код ошибки по каждому полю (тексты — authErrorText). */
export function validateRegistration(b: z.output<typeof RegisterBody>, phone: string | null, now = new Date()): Record<string, AuthErrorCode | AccountDocumentErrorCode> {
  const f: Record<string, AuthErrorCode> = {};
  if (!phone) f.phone = 'phone_invalid';
  if ([...b.password].length < PASSWORD_MIN_LENGTH) f.password = 'password_too_short';
  if (!b.acceptTerms) f.acceptTerms = 'terms_required';
  return { ...f, ...validateAccountData(b.kind, b, now), ...missingDocumentFields(b.kind, givenDocuments(b.documents)) };
}

/**
 * Данные аккаунта — общие для регистрации и изменения после возврата или в проверенном аккаунте (spec account-moderation).
 * email проверяется, только если передан: при изменении данных его нет (change add-account-profile).
 */
export function validateAccountData(kind: AccountKind, b: Pick<z.output<typeof RegisterBody>, 'fullName' | 'person' | 'company'> & { email?: string }, now = new Date()): Record<string, AuthErrorCode> {
  const f: Record<string, AuthErrorCode> = {};
  const req = (key: string, v: string | undefined) => { if (!v?.trim()) f[key] = 'field_required'; return !!v?.trim(); };
  req('fullName', b.fullName);
  if (b.email !== undefined && req('email', b.email) && !EMAIL_RE.test(b.email.trim())) f.email = 'email_invalid';
  if (kind === 'person') {
    const p = b.person;
    if (req('person.passportNumber', p?.passportNumber) && !isValidPassportNumber(p!.passportNumber)) f['person.passportNumber'] = 'passport_number_invalid';
    if (req('person.issuedAt', p?.issuedAt) && !DATE_RE.test(p!.issuedAt)) f['person.issuedAt'] = 'field_required';
    if (req('person.birthDate', p?.birthDate)) {
      const d = new Date(p!.birthDate + 'T00:00:00Z');
      if (!DATE_RE.test(p!.birthDate) || Number.isNaN(d.getTime())) f['person.birthDate'] = 'field_required';
      else if (ageOn(d, now) < MIN_CLIENT_AGE) f['person.birthDate'] = 'underage';
    }
  } else {
    const c = b.company;
    req('company.name', c?.name);
    if (req('company.taxId', c?.taxId) && !isValidTaxId(c!.taxId)) f['company.taxId'] = 'tax_id_invalid';
    req('company.legalAddress', c?.legalAddress);
  }
  return f;
}

export type { StaffRole };
