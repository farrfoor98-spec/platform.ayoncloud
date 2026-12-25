/**
 * Проверка данных аккаунта (spec account-moderation): исправление и повторная отправка клиентом,
 * очередь и решения модератора. Правила переходов — @ayon/domain, данные и аудит — ModerationRepository.
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { ModerationRepository } from '@ayon/repository';
import { MODERATOR_ROLES, normalizePassportNumber } from '@ayon/domain';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';
import { validateAccountData } from '../auth/auth.service';

/** Текущий аккаунт клиента: из X-Account-Id или единственный. */
function currentAccount(a: AuthContext): string {
  if (!a.accountId) throw new NotFoundError('account');
  return a.accountId;
}

@Controller()
export class AccountProfileController {
  constructor(private readonly moderation: ModerationRepository) {}

  @Client() @Route('GET /v1/accounts/current/profile')
  profile(@Auth() a: AuthContext) {
    return this.moderation.ownProfile(currentAccount(a), a.userId);
  }

  /** Изменение — после возврата или в проверенном аккаунте (уйдёт на проверку); на проверке — 409 profile_locked. */
  @Client() @Route('PUT /v1/accounts/current/profile') @HttpCode(204)
  async update(@In() i: RouteIn<'PUT /v1/accounts/current/profile'>, @Auth() a: AuthContext) {
    const accountId = currentAccount(a);
    const b = i.body;
    const kind = await this.moderation.kindOf(accountId);
    if (!kind) throw new NotFoundError('account');
    const fields = validateAccountData(kind, b);
    if (Object.keys(fields).length) throw new AppError('validation_failed', 'invalid fields', 400, { fields });
    await this.moderation.updateProfile(accountId, a.userId, {
      fullName: b.fullName,
      person: kind === 'person' ? { ...b.person!, passportNumber: normalizePassportNumber(b.person!.passportNumber) } : undefined,
      company: kind === 'company' ? b.company : undefined,
      documents: b.documents,
    });
  }

  @Client() @Route('POST /v1/accounts/current/submit') @HttpCode(204)
  async submit(@Auth() a: AuthContext) {
    await this.moderation.resubmit(currentAccount(a), a.userId);
  }
}

@Controller()
export class AdminReviewsController {
  constructor(private readonly moderation: ModerationRepository) {}

  @Staff(...MODERATOR_ROLES) @Route('GET /v1/admin/reviews')
  queue() {
    return this.moderation.queue();
  }

  @Staff(...MODERATOR_ROLES) @Route('GET /v1/admin/reviews/:id')
  card(@In() i: RouteIn<'GET /v1/admin/reviews/:id'>, @Auth() a: AuthContext) {
    return this.moderation.card(i.params.id, { id: a.userId, role: a.role });
  }

  @Staff(...MODERATOR_ROLES) @Route('POST /v1/admin/reviews/:id/approve') @HttpCode(204)
  async approve(@In() i: RouteIn<'POST /v1/admin/reviews/:id/approve'>, @Auth() a: AuthContext) {
    await this.moderation.approve(i.params.id, a.userId);
  }

  @Staff(...MODERATOR_ROLES) @Route('POST /v1/admin/reviews/:id/return') @HttpCode(204)
  async return(@In() i: RouteIn<'POST /v1/admin/reviews/:id/return'>, @Auth() a: AuthContext) {
    await this.moderation.returnForCorrection(i.params.id, a.userId, i.body.comment);
  }
}
