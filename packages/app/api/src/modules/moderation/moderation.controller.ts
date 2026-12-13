/**
 * Проверка данных аккаунта (spec account-moderation): исправление и повторная отправка клиентом,
 * очередь и решения модератора. Правила переходов — @ayon/domain, данные и аудит — ModerationRepository.
 */
import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { AccountProfileBody, IdParams, ReturnReviewBody } from '@ayon/schema';
import { ModerationRepository } from '@ayon/repository';
import { MODERATOR_ROLES } from '@ayon/domain';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';
import { validateAccountData } from '../auth/auth.service';
import { parse } from '../auth/http';

/** Текущий аккаунт клиента: из X-Account-Id или единственный. */
function currentAccount(a: AuthContext): string {
  if (!a.accountId) throw new NotFoundError('account');
  return a.accountId;
}

@Controller('v1/accounts/current')
export class AccountProfileController {
  constructor(private readonly moderation: ModerationRepository) {}

  @Client() @Get('profile')
  profile(@Auth() a: AuthContext) {
    return this.moderation.ownProfile(currentAccount(a), a.userId);
  }

  /** Изменение — после возврата или в проверенном аккаунте (уйдёт на проверку); на проверке — 409 profile_locked. */
  @Client() @Put('profile') @HttpCode(204)
  async update(@Body() body: unknown, @Auth() a: AuthContext) {
    const accountId = currentAccount(a);
    const b = parse(AccountProfileBody, body);
    const kind = await this.moderation.kindOf(accountId);
    if (!kind) throw new NotFoundError('account');
    const fields = validateAccountData(kind, b);
    if (Object.keys(fields).length) throw new AppError('validation_failed', 'invalid fields', 400, { fields });
    await this.moderation.updateProfile(accountId, a.userId, {
      fullName: b.fullName,
      person: kind === 'person' ? b.person : undefined,
      company: kind === 'company' ? b.company : undefined,
    });
  }

  @Client() @Post('submit') @HttpCode(204)
  async submit(@Auth() a: AuthContext) {
    await this.moderation.resubmit(currentAccount(a), a.userId);
  }
}

@Controller('v1/admin/reviews')
export class AdminReviewsController {
  constructor(private readonly moderation: ModerationRepository) {}

  @Staff(...MODERATOR_ROLES) @Get()
  queue() {
    return this.moderation.queue();
  }

  @Staff(...MODERATOR_ROLES) @Get(':id')
  card(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.moderation.card(parse(IdParams, params).id, { id: a.userId, role: a.role });
  }

  @Staff(...MODERATOR_ROLES) @Post(':id/approve') @HttpCode(204)
  async approve(@Param() params: unknown, @Auth() a: AuthContext) {
    await this.moderation.approve(parse(IdParams, params).id, a.userId);
  }

  @Staff(...MODERATOR_ROLES) @Post(':id/return') @HttpCode(204)
  async return(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    await this.moderation.returnForCorrection(parse(IdParams, params).id, a.userId, parse(ReturnReviewBody, body).comment);
  }
}
