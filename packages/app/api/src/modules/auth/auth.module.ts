import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import type { Db } from '@ayon/db';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { ClientsRepository, ModerationRepository, OtpRepository, SessionsRepository, UsersRepository, otpKeyFromEnv } from '@ayon/repository';
import { DB, FIELD_CRYPTO } from '../../composition/tokens';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { ApiErrorFilter } from './http';
import { AccountsController, AdminAuthController, AdminUsersController, AuthController } from './auth.controller';

/** Вход, регистрация, сессии и проверка доступа (change add-auth). Guard и фильтр ошибок — глобальные. */
@Module({
  controllers: [AuthController, AccountsController, AdminAuthController, AdminUsersController],
  providers: [
    { provide: UsersRepository, useFactory: (db: Db, c: FieldCrypto) => new UsersRepository(db, c), inject: [DB, FIELD_CRYPTO] },
    { provide: ModerationRepository, useFactory: (db: Db, c: FieldCrypto) => new ModerationRepository(db, c), inject: [DB, FIELD_CRYPTO] },
    { provide: SessionsRepository, useFactory: (db: Db) => new SessionsRepository(db), inject: [DB] },
    // «Клиенты» и ограничение аккаунта (change add-admin-clients): guard проверяет @ActiveAccount()
    { provide: ClientsRepository, useFactory: (db: Db, c: FieldCrypto) => new ClientsRepository(db, c), inject: [DB, FIELD_CRYPTO] },
    { provide: OtpRepository, useFactory: (db: Db, c: FieldCrypto) => new OtpRepository(db, c, otpKeyFromEnv()), inject: [DB, FIELD_CRYPTO] },
    AuthService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ApiErrorFilter },
  ],
  exports: [UsersRepository, SessionsRepository, OtpRepository, ModerationRepository, ClientsRepository, AuthService],
})
export class AuthModule {}
