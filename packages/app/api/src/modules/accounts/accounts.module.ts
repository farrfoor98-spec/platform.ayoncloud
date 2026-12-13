import { Module } from '@nestjs/common';
import type { Db } from '@ayon/db';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AccountsRepository, EmailChangesRepository, SshKeysRepository } from '@ayon/repository';
import { DB, FIELD_CRYPTO } from '../../composition/tokens';
import { AuthModule } from '../auth/auth.module';
import { AccountsService } from './accounts.service';
import { AccountDetailsController } from './accounts.controller';
import { ProfileController } from './profile.controller';
import { SshKeysController } from './ssh-keys.controller';

/** Профиль, аккаунты, реквизиты, SSH-ключи, смена почты (change add-account-profile). UsersRepository и AuthService — из AuthModule. */
@Module({
  imports: [AuthModule],
  controllers: [ProfileController, AccountDetailsController, SshKeysController],
  providers: [
    { provide: AccountsRepository, useFactory: (db: Db, c: FieldCrypto) => new AccountsRepository(db, c), inject: [DB, FIELD_CRYPTO] },
    { provide: EmailChangesRepository, useFactory: (db: Db, c: FieldCrypto) => new EmailChangesRepository(db, c), inject: [DB, FIELD_CRYPTO] },
    { provide: SshKeysRepository, useFactory: (db: Db) => new SshKeysRepository(db), inject: [DB] },
    AccountsService,
  ],
})
export class AccountsModule {}
