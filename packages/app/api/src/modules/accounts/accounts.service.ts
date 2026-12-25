/**
 * Профиль, аккаунты, реквизиты, SSH-ключи и смена почты (change add-account-profile, spec account-profile).
 * Проверки полей — @ayon/domain; данные, шифрование и события outbox — репозитории.
 */
import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { AccountPatchBody, CreateCompanyBody, EmailChangeBody, ProfilePatchBody, SshKeyBody } from '@ayon/schema';
import { AccountsRepository, EmailChangesRepository, SshKeysRepository, UsersRepository } from '@ayon/repository';
import { checkBankDetails, checkCompanyDetails, checkFullName, givenDocuments, missingDocumentFields, normalizeSshKeyName, parseSshPublicKey } from '@ayon/domain';
import { AppError } from '@ayon/lib-errors';
import { AuthService, EMAIL_RE } from '../auth/auth.service';

const invalid = (fields: Record<string, string>) => {
  if (Object.keys(fields).length) throw new AppError('validation_failed', 'invalid fields', 400, { fields });
};

@Injectable()
export class AccountsService {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersRepository,
    private readonly accounts: AccountsRepository,
    private readonly keys: SshKeysRepository,
    private readonly emails: EmailChangesRepository,
  ) {}

  // ---- личные данные

  async profile(userId: string) {
    const p = await this.users.profile(userId);
    return { fullName: p.fullName, email: p.email, phone: p.phone, locale: p.locale as 'ru' | 'tg' | 'en', pendingEmail: await this.emails.pending(userId) };
  }

  async updateProfile(userId: string, b: z.output<typeof ProfilePatchBody>) {
    if (b.fullName !== undefined) invalid(checkFullName(b.fullName));
    await this.accounts.updatePersonal(userId, b);
  }

  // ---- почта

  /** Сначала адрес (не тратим попытку пароля на опечатку в адресе), потом пароль с блокировкой, потом занятость. */
  async requestEmailChange(userId: string, b: z.output<typeof EmailChangeBody>) {
    const email = b.newEmail.trim();
    if (!email) invalid({ newEmail: 'field_required' });
    if (!EMAIL_RE.test(email)) invalid({ newEmail: 'email_invalid' });
    await this.auth.verifyCurrentPassword(userId, b.password, 'password');
    return this.emails.request(userId, email);
  }

  confirmEmailChange(token: string) {
    return this.emails.confirm(token.trim()).then((r) => ({ email: r.email }));
  }

  // ---- аккаунты и реквизиты

  listAccounts(userId: string) {
    return this.accounts.listForUser(userId);
  }

  async createCompany(userId: string, b: z.output<typeof CreateCompanyBody>) {
    invalid({ ...checkCompanyDetails(b), ...missingDocumentFields('company', givenDocuments(b.documents)) });
    return { id: await this.accounts.createCompany(userId, b) };
  }

  details(accountId: string, userId: string) {
    return this.accounts.details(accountId, userId);
  }

  /** Реквизиты компании: недостающие поля берутся из текущих, чтобы проверка шла по итоговым данным. */
  async updateAccount(accountId: string, userId: string, b: z.output<typeof AccountPatchBody>) {
    const cur = await this.accounts.details(accountId, userId);
    if (cur.kind !== 'company' && (b.company || b.bank !== undefined)) invalid({ _: 'field_required' });
    const fields = {
      ...(b.company ? checkCompanyDetails({ ...cur.company, ...b.company }, 'company.') : {}),
      ...(b.bank ? checkBankDetails(b.bank) : {}),
    };
    invalid(fields);
    return { reviewStatus: await this.accounts.update(accountId, userId, { company: b.company, bank: b.bank, documents: b.documents }) };
  }

  // ---- SSH-ключи выбранного аккаунта

  listKeys(accountId: string) {
    return this.keys.list(accountId);
  }

  addKey(accountId: string, userId: string, b: z.output<typeof SshKeyBody>) {
    const name = normalizeSshKeyName(b.name);
    return this.keys.add(accountId, userId, name, parseSshPublicKey(b.publicKey));
  }

  removeKey(accountId: string, userId: string, id: string) {
    return this.keys.remove(accountId, userId, id);
  }
}
