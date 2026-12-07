import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import { and, asc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { type Db, type Tx, users, accounts, accountMembers, auditLog, sessions } from '@ayon/db';
import type { AccountKind, Role, StaffRole } from '@ayon/types';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { MODERATOR_ROLES, STAFF_ROLES, assertPasswordStrong, isStaffRole, normalizeEmail, normalizePhone, registerLoginFailure } from '@ayon/domain';

authenticator.options = { window: 1, step: 30, digits: 6 };
const TOTP_ISSUER = 'AYON cloud';

/** Паспорт частного лица. Хранится зашифрованным в accounts. */
export interface IdentityDocument { passportNumber: string; issuedBy: string; issuedAt: string; birthDate: string }

export interface LoginUser {
  id: string; role: Role; email: string; fullName: string; passwordHash: string; totpEnabled: boolean;
  mustChangePassword: boolean; failedLoginCount: number; lockedUntil: Date | null; blockedAt: Date | null;
}

export interface RegisterClientInput {
  phone: string; kind: AccountKind; fullName: string; email: string; password: string; locale?: string; now?: Date;
  person?: IdentityDocument;
  company?: { name: string; taxId: string; legalAddress: string };
}

const loginCols = {
  id: users.id, role: users.role, email: users.email, fullName: users.fullName, passwordHash: users.passwordHash,
  totpEnabledAt: users.totpEnabledAt, mustChangePassword: users.mustChangePassword, failedLoginCount: users.failedLoginCount,
  lockedUntil: users.lockedUntil, blockedAt: users.blockedAt,
};
type LoginRow = { [K in keyof typeof loginCols]: (typeof users.$inferSelect)[K extends 'totpEnabledAt' ? 'totpEnabledAt' : K] };
const toLogin = (r: LoginRow): LoginUser => ({ ...r, totpEnabled: !!r.totpEnabledAt });

const isUnique = (e: unknown, constraint: string) => {
  const err = e as { code?: string; constraint_name?: string; constraint?: string; cause?: { code?: string; constraint_name?: string } };
  const c = err.cause ?? err;
  return c.code === '23505' && (c.constraint_name ?? err.constraint) === constraint;
};

/**
 * Пользователи: регистрация, пароли, второй фактор, сотрудники, поиск клиентов.
 * Телефон, паспорт и секрет TOTP шифруются здесь; приложения к этим колонкам не обращаются.
 */
export class UsersRepository {
  private dummyHash: Promise<string> | null = null;
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto) {}

  phoneHash(phone: string) { return this.crypto.blindIndex(phone); }

  // ---- Поиск

  /** Логин — телефон (+992…) или email. */
  async findForLogin(login: string): Promise<LoginUser | null> {
    const phone = normalizePhone(login);
    const where = phone ? eq(users.phoneHash, this.phoneHash(phone)) : eq(users.email, normalizeEmail(login));
    const [r] = await this.db.select(loginCols).from(users).where(where).limit(1);
    return r ? toLogin(r as LoginRow) : null;
  }

  async findById(id: string): Promise<LoginUser | null> {
    const [r] = await this.db.select(loginCols).from(users).where(eq(users.id, id)).limit(1);
    return r ? toLogin(r as LoginRow) : null;
  }

  async phoneRegistered(phone: string): Promise<boolean> {
    const [r] = await this.db.select({ id: users.id }).from(users).where(eq(users.phoneHash, this.phoneHash(phone))).limit(1);
    return !!r;
  }

  /** Данные для GET /v1/auth/me. */
  async profile(userId: string) {
    const [u] = await this.db.select({ id: users.id, role: users.role, email: users.email, fullName: users.fullName, phoneEncrypted: users.phoneEncrypted, locale: users.locale, totpEnabledAt: users.totpEnabledAt, passwordChangedAt: users.passwordChangedAt, mustChangePassword: users.mustChangePassword })
      .from(users).where(eq(users.id, userId)).limit(1);
    if (!u) throw new NotFoundError('user');
    const accs = await this.db.select({ id: accounts.id, kind: accounts.kind, name: accounts.name, memberRole: accountMembers.role, reviewStatus: accounts.reviewStatus, reviewComment: accounts.reviewComment })
      .from(accountMembers).innerJoin(accounts, eq(accounts.id, accountMembers.accountId))
      .where(eq(accountMembers.userId, userId)).orderBy(asc(accounts.createdAt));
    return {
      id: u.id, role: u.role, email: u.email, fullName: u.fullName, locale: u.locale,
      phone: u.phoneEncrypted ? this.crypto.decrypt(u.phoneEncrypted) : null,
      totpEnabled: !!u.totpEnabledAt, passwordChangedAt: u.passwordChangedAt, mustChangePassword: u.mustChangePassword,
      // Комментарий модератора виден клиенту, только пока аккаунт возвращён на исправление.
      accounts: accs.map((a) => ({ id: a.id, kind: a.kind as AccountKind, name: a.name, memberRole: a.memberRole, reviewStatus: a.reviewStatus, reviewComment: a.reviewStatus === 'returned' ? a.reviewComment : null })),
    };
  }

  /** Состоит ли пользователь в аккаунте. */
  async isMember(userId: string, accountId: string): Promise<boolean> {
    const [r] = await this.db.select({ a: accountMembers.accountId }).from(accountMembers)
      .where(and(eq(accountMembers.userId, userId), eq(accountMembers.accountId, accountId))).limit(1);
    return !!r;
  }

  async accountIds(userId: string): Promise<string[]> {
    const rows = await this.db.select({ a: accountMembers.accountId }).from(accountMembers).where(eq(accountMembers.userId, userId));
    return rows.map((r) => r.a);
  }

  // ---- Регистрация клиента

  /**
   * Пользователь-клиент + аккаунт + членство «owner» в транзакции вызывающего.
   * Ошибки: email_taken (409), phone_registered (409).
   */
  async registerClient(tx: Tx, v: RegisterClientInput): Promise<{ userId: string; accountId: string }> {
    assertPasswordStrong(v.password);
    const now = v.now ?? new Date();
    const email = normalizeEmail(v.email);
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (taken) throw new AppError('email_taken', 'email taken', 409, { field: 'email' });
    let userId: string;
    try {
      const [u] = await tx.insert(users).values({
        email, fullName: v.fullName.trim(), role: 'client', locale: v.locale ?? 'ru',
        phoneEncrypted: this.crypto.encrypt(v.phone), phoneHash: this.phoneHash(v.phone),
        passwordHash: await argon2.hash(v.password, { type: argon2.argon2id }),
        termsAcceptedAt: now, passwordChangedAt: now, createdAt: now, updatedAt: now,
      }).returning({ id: users.id });
      userId = u.id;
    } catch (e) {
      if (isUnique(e, 'users_phone_hash_uq')) throw new AppError('phone_registered', 'phone registered', 409);
      if (isUnique(e, 'users_email_unique')) throw new AppError('email_taken', 'email taken', 409, { field: 'email' });
      throw e;
    }
    const [a] = await tx.insert(accounts).values(v.kind === 'company'
      ? { kind: 'company', name: v.company!.name.trim(), taxId: v.company!.taxId.trim(), legalAddress: v.company!.legalAddress.trim() }
      : { kind: 'person', name: v.fullName.trim(), identityDocumentEncrypted: this.crypto.encrypt(JSON.stringify(v.person)) },
    ).returning({ id: accounts.id });
    await tx.insert(accountMembers).values({ accountId: a.id, userId, role: 'owner' });
    return { userId, accountId: a.id };
  }

  // ---- Пароли и блокировка входа

  async verifyPassword(user: LoginUser | null, password: string): Promise<boolean> {
    if (!user) {
      // Неизвестный логин: та же работа argon2, чтобы время ответа не выдавало, есть ли пользователь.
      this.dummyHash ??= argon2.hash('dummy-password-for-timing', { type: argon2.argon2id });
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      return false;
    }
    return argon2.verify(user.passwordHash, password).catch(() => false);
  }

  /** Неудачная попытка входа (пароль или код из приложения): счётчик и блокировка на 15 минут. */
  async recordLoginFailure(user: LoginUser, now = new Date()) {
    await this.db.update(users).set(registerLoginFailure(user.failedLoginCount, now)).where(eq(users.id, user.id));
  }

  async resetLoginFailures(userId: string) {
    await this.db.update(users).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, userId));
  }

  /** Новый пароль. mustChange — временный пароль от администратора. */
  async setPassword(userId: string, password: string, opts: { mustChange?: boolean; now?: Date } = {}, tx: Db | Tx = this.db) {
    assertPasswordStrong(password);
    const now = opts.now ?? new Date();
    await tx.update(users).set({
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }), mustChangePassword: opts.mustChange ?? false,
      passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null, updatedAt: now,
    }).where(eq(users.id, userId));
  }

  /** Восстановление пароля по подтверждённому номеру. */
  async setPasswordByPhone(tx: Tx, phone: string, password: string): Promise<string> {
    const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.phoneHash, this.phoneHash(phone))).limit(1);
    if (!u) throw new AppError('reset_expired', 'no user for phone', 410);
    await this.setPassword(u.id, password, {}, tx);
    return u.id;
  }

  // ---- Второй фактор (TOTP)

  /** Новый секрет; защита включится только после confirmTotp. */
  /**
   * Начало подключения аутентификатора. Пока подключение не подтверждено кодом, повторный вызов (перезагрузка страницы,
   * повторный вход) отдаёт тот же ключ: иначе уже отсканированный QR молча перестаёт подходить.
   */
  async beginTotpSetup(userId: string): Promise<{ secret: string; otpauthUrl: string }> {
    const [u] = await this.db.select({ email: users.email, s: users.totpSecretEncrypted, enabledAt: users.totpEnabledAt }).from(users).where(eq(users.id, userId)).limit(1);
    if (!u) throw new NotFoundError('user');
    if (u.s && !u.enabledAt) {
      const pending = this.crypto.decrypt(u.s);
      return { secret: pending, otpauthUrl: authenticator.keyuri(u.email, TOTP_ISSUER, pending) };
    }
    const secret = authenticator.generateSecret();
    await this.db.update(users).set({ totpSecretEncrypted: this.crypto.encrypt(secret), totpEnabledAt: null }).where(eq(users.id, userId));
    return { secret, otpauthUrl: authenticator.keyuri(u.email, TOTP_ISSUER, secret) };
  }

  async verifyTotp(userId: string, code: string): Promise<boolean> {
    const [u] = await this.db.select({ s: users.totpSecretEncrypted }).from(users).where(eq(users.id, userId)).limit(1);
    if (!u?.s || !/^\d{6}$/.test(code)) return false;
    return authenticator.check(code, this.crypto.decrypt(u.s));
  }

  /** Подтверждение подключения кодом. Ошибка totp_invalid (400). */
  async confirmTotp(userId: string, code: string, now = new Date()) {
    if (!(await this.verifyTotp(userId, code))) throw new AppError('totp_invalid', 'wrong totp code', 400);
    await this.db.update(users).set({ totpEnabledAt: now }).where(eq(users.id, userId));
  }

  /** Выключение клиентом — только с текущим кодом. */
  async disableTotp(userId: string, code: string) {
    if (!(await this.verifyTotp(userId, code))) throw new AppError('totp_invalid', 'wrong totp code', 400);
    await this.db.update(users).set({ totpEnabledAt: null, totpSecretEncrypted: null }).where(eq(users.id, userId));
  }

  // ---- Администратор: сотрудники и клиенты

  async createStaff(v: { fullName: string; email: string; role: StaffRole; tempPassword: string; actorId: string | null }): Promise<string> {
    assertPasswordStrong(v.tempPassword);
    const email = normalizeEmail(v.email);
    return this.db.transaction(async (tx) => {
      const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (taken) throw new AppError('email_taken', 'email taken', 409, { field: 'email' });
      const [u] = await tx.insert(users).values({
        email, fullName: v.fullName.trim(), role: v.role, mustChangePassword: true,
        passwordHash: await argon2.hash(v.tempPassword, { type: argon2.argon2id }),
      }).returning({ id: users.id });
      await tx.insert(auditLog).values({ actorId: v.actorId, action: 'staff.created', entity: 'user', entityId: u.id, meta: { role: v.role } });
      return u.id;
    });
  }

  async listStaff() {
    return this.db.select({ id: users.id, fullName: users.fullName, email: users.email, role: users.role, blockedAt: users.blockedAt, totpEnabledAt: users.totpEnabledAt, createdAt: users.createdAt })
      .from(users).where(inArray(users.role, [...STAFF_ROLES])).orderBy(asc(users.fullName));
  }

  /** Сброс пароля администратором: новый временный пароль, смена при входе. */
  async adminResetPassword(userId: string, tempPassword: string, actorId: string) {
    await this.db.transaction(async (tx) => {
      await this.mustExist(tx, userId);
      await this.setPassword(userId, tempPassword, { mustChange: true }, tx);
      await tx.insert(auditLog).values({ actorId, action: 'user.password.reset', entity: 'user', entityId: userId });
    });
  }

  /** Сброс второго фактора администратором (потерян телефон). Все сессии пользователя закрываются. */
  async adminResetTotp(userId: string, actorId: string) {
    await this.db.transaction(async (tx) => {
      await this.mustExist(tx, userId);
      await tx.update(users).set({ totpEnabledAt: null, totpSecretEncrypted: null }).where(eq(users.id, userId));
      await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      await tx.insert(auditLog).values({ actorId, action: 'user.totp.reset', entity: 'user', entityId: userId });
    });
  }

  /** Блокировка. Последнего активного администратора заблокировать нельзя (last_admin, 409). */
  async setBlocked(userId: string, blocked: boolean, actorId: string, tx?: Tx): Promise<void> {
    const run = async (t: Tx) => {
      const u = await this.mustExist(t, userId);
      if (blocked && u.role === 'admin') await this.assertNotLastAdmin(t, userId);
      await t.update(users).set({ blockedAt: blocked ? new Date() : null }).where(eq(users.id, userId));
      if (blocked) await t.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      await t.insert(auditLog).values({ actorId, action: blocked ? 'user.blocked' : 'user.unblocked', entity: 'user', entityId: userId });
    };
    if (tx) await run(tx); else await this.db.transaction(run);
  }

  /** Смена роли сотрудника; снять роль у последнего администратора нельзя. */
  async setStaffRole(userId: string, role: StaffRole, actorId: string) {
    await this.db.transaction(async (tx) => {
      const u = await this.mustExist(tx, userId);
      if (!isStaffRole(u.role)) throw new NotFoundError('staff');
      if (u.role === 'admin' && role !== 'admin') await this.assertNotLastAdmin(tx, userId);
      await tx.update(users).set({ role }).where(eq(users.id, userId));
      await tx.insert(auditLog).values({ actorId, action: 'staff.role.changed', entity: 'user', entityId: userId, meta: { role } });
    });
  }

  private async assertNotLastAdmin(tx: Tx, userId: string) {
    // Блокируем строки администраторов, чтобы два параллельных запроса не заблокировали двух последних.
    const admins = await tx.select({ id: users.id }).from(users).where(and(eq(users.role, 'admin'), isNull(users.blockedAt))).for('update');
    if (admins.filter((a) => a.id !== userId).length === 0) throw new AppError('last_admin', 'last admin', 409);
  }

  private async mustExist(tx: Tx, userId: string) {
    const [u] = await tx.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
    if (!u) throw new NotFoundError('user');
    return u;
  }

  /** Поиск клиентов: номер телефона — по слепому индексу, иначе email или имя. Паспорт не возвращается. */
  async searchClients(q: string, limit = 50) {
    const phone = normalizePhone(q);
    const text = q.trim();
    const where = phone
      ? eq(users.phoneHash, this.phoneHash(phone))
      : text ? or(ilike(users.email, `%${text}%`), ilike(users.fullName, `%${text}%`)) : undefined;
    const rows = await this.db.select({ id: users.id, fullName: users.fullName, email: users.email, phoneEncrypted: users.phoneEncrypted, blockedAt: users.blockedAt, totpEnabledAt: users.totpEnabledAt, createdAt: users.createdAt })
      .from(users).where(and(eq(users.role, 'client'), where)).orderBy(asc(users.createdAt)).limit(limit);
    const ids = rows.map((r) => r.id);
    const accs = ids.length ? await this.db.select({ userId: accountMembers.userId, id: accounts.id, kind: accounts.kind, name: accounts.name, taxId: accounts.taxId, reviewStatus: accounts.reviewStatus })
      .from(accountMembers).innerJoin(accounts, eq(accounts.id, accountMembers.accountId)).where(inArray(accountMembers.userId, ids)) : [];
    return rows.map((r) => ({
      id: r.id, fullName: r.fullName, email: r.email, phone: r.phoneEncrypted ? this.crypto.decrypt(r.phoneEncrypted) : null,
      blocked: !!r.blockedAt, totpEnabled: !!r.totpEnabledAt, createdAt: r.createdAt,
      accounts: accs.filter((a) => a.userId === r.id).map((a) => ({ id: a.id, kind: a.kind as AccountKind, name: a.name, taxId: a.taxId, reviewStatus: a.reviewStatus })),
    }));
  }

  /**
   * Паспорт частного лица: владельцу аккаунта, администратору и модератору; каждый показ — в аудит.
   * Остальным — NotFound (как будто данных нет).
   */
  async readIdentityDocument(accountId: string, actor: { id: string; role: Role }): Promise<IdentityDocument | null> {
    return this.db.transaction(async (tx) => {
      const owner = (MODERATOR_ROLES as readonly string[]).includes(actor.role) ? true : !!(await tx.select({ a: accountMembers.accountId }).from(accountMembers)
        .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.userId, actor.id), eq(accountMembers.role, 'owner'))).limit(1))[0];
      if (!owner) throw new NotFoundError('account');
      const [a] = await tx.select({ doc: accounts.identityDocumentEncrypted }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
      if (!a) throw new NotFoundError('account');
      await tx.insert(auditLog).values({ actorId: actor.id, action: 'account.identity.revealed', entity: 'account', entityId: accountId });
      return a.doc ? JSON.parse(this.crypto.decrypt(a.doc)) as IdentityDocument : null;
    });
  }

  // ---- Аудит входа

  async auditLogin(v: { userId: string | null; login: string; ok: boolean; ip: string | null; reason?: string }) {
    await this.db.insert(auditLog).values({
      actorId: v.userId, action: v.ok ? 'auth.login.succeeded' : 'auth.login.failed', entity: 'user', entityId: v.userId ?? normalizeEmail(v.login),
      meta: { ip: v.ip, ...(v.reason ? { reason: v.reason } : {}) },
    });
  }

  /** Есть ли хоть один администратор (для seed). */
  async hasAdmin(): Promise<boolean> {
    const [r] = await this.db.select({ n: sql<number>`count(*)::int` }).from(users).where(eq(users.role, 'admin'));
    return r.n > 0;
  }
}
