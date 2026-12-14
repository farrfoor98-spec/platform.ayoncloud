/**
 * Глобальная проверка доступа (spec auth-sessions):
 *  - без сессии — 401 unauthenticated; не та роль — 403 forbidden; чужой аккаунт — 404 not_found;
 *  - маршруты /v1/admin/* читают cookie админки, остальные — cookie кабинета; заголовок Authorization: Bearer важнее cookie;
 *  - изменяющий запрос с cookie требует X-Requested-With: ayon (вместе с SameSite=Lax — защита от CSRF).
 */
import { CanActivate, ExecutionContext, Injectable, SetMetadata, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Role, SessionKind, StaffRole } from '@ayon/types';
import { assertAccountActive, assertCanOrder, canAccess } from '@ayon/domain';
import { ClientsRepository, ModerationRepository, SessionsRepository, UsersRepository } from '@ayon/repository';
import { AppError } from '@ayon/lib-errors';
import { CLIENT_COOKIE, STAFF_COOKIE, readCookie } from './http';

const ACCESS = 'ayon:access';
const APPROVED = 'ayon:approved-account';
const ACTIVE = 'ayon:active-account';
type Access = { public: true } | { client: true } | { staff: readonly StaffRole[] };

/** Без сессии: вход, регистрация, публичный каталог и регионы. */
export const Public = () => SetMetadata(ACCESS, { public: true } satisfies Access);
/** Только клиент (кабинет). */
export const Client = () => SetMetadata(ACCESS, { client: true } satisfies Access);
/** Только сотрудники с перечисленными ролями (админка). */
export const Staff = (...roles: StaffRole[]) => SetMetadata(ACCESS, { staff: roles } satisfies Access);
/**
 * Только для проверенного аккаунта (spec account-moderation → Ordering requires approval): иначе 403 account_not_approved.
 * Вешается вместе с @Client() на создание заказа и оплату (change add-phase1-order-flow).
 */
export const ApprovedAccount = () => SetMetadata(APPROVED, true);
/**
 * Аккаунт не ограничен администратором (spec admin-clients → Restricted account for the client): иначе 403 account_blocked.
 * Только заказ серверов и доменов и показ пароля сервера — оплата, продление и обращения в поддержку работают и при ограничении.
 * Проверяется раньше @ApprovedAccount().
 */
export const ActiveAccount = () => SetMetadata(ACTIVE, true);

export interface AuthContext { sessionId: string; userId: string; role: Role; kind: SessionKind; accountId: string | null }
type AuthedRequest = Request & { auth?: AuthContext };

export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  const a = ctx.switchToHttp().getRequest<AuthedRequest>().auth;
  if (!a) throw new AppError('unauthenticated', 'no session', 401);
  return a;
});

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Токен сессии из запроса: Bearer или cookie нужного приложения. */
export function sessionToken(req: Request): { token: string; fromCookie: boolean } | null {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return { token: h.slice(7).trim(), fromCookie: false };
  // Сначала cookie своего приложения; чужая (клиент на маршруте админки) даст 403, а не 401.
  const [own, other] = req.path.startsWith('/v1/admin') ? [STAFF_COOKIE, CLIENT_COOKIE] : [CLIENT_COOKIE, STAFF_COOKIE];
  const c = readCookie(req, own) ?? readCookie(req, other);
  return c ? { token: c, fromCookie: true } : null;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionsRepository, private readonly users: UsersRepository, private readonly moderation: ModerationRepository, private readonly clients: ClientsRepository) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, [ctx.getHandler(), ctx.getClass()]);
    if (access && 'public' in access) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const t = sessionToken(req);
    const s = t ? await this.sessions.find(t.token) : null;
    if (!t || !s || s.kind === 'mfa_pending') throw new AppError('unauthenticated', 'no session', 401);
    if (t.fromCookie && !SAFE.has(req.method) && req.headers['x-requested-with'] !== 'ayon') throw new AppError('forbidden', 'missing X-Requested-With', 403);
    if (access && !canAccess(s.kind, s.role, access)) throw new AppError('forbidden', 'forbidden', 403);
    let accountId: string | null = null;
    if (s.kind === 'client') {
      const header = req.headers['x-account-id'];
      if (typeof header === 'string' && header) {
        if (!(await this.users.isMember(s.userId, header))) throw new AppError('not_found', 'account not found', 404);
        accountId = header;
      } else {
        const ids = await this.users.accountIds(s.userId);
        accountId = ids.length === 1 ? ids[0] : null;
      }
    }
    if (accountId && this.reflector.getAllAndOverride<boolean | undefined>(ACTIVE, [ctx.getHandler(), ctx.getClass()])) {
      assertAccountActive(await this.clients.restriction(accountId));
    }
    if (this.reflector.getAllAndOverride<boolean | undefined>(APPROVED, [ctx.getHandler(), ctx.getClass()])) {
      const status = accountId ? await this.moderation.reviewStatus(accountId) : null;
      assertCanOrder(status ? { reviewStatus: status } : null);
    }
    req.auth = { sessionId: s.id, userId: s.userId, role: s.role, kind: s.kind, accountId };
    return true;
  }
}
