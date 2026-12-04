import { Global, Module } from '@nestjs/common';
import { createDb } from '@ayon/db';
import { FieldCrypto, keysFromEnv } from '@ayon/lib-field-crypto';
import { buildProviders } from './providers';
import { DB, PROVIDERS, FIELD_CRYPTO } from './tokens';

@Global()
@Module({
  providers: [
    { provide: DB, useFactory: () => createDb(process.env.DATABASE_URL!) },
    { provide: PROVIDERS, useFactory: () => buildProviders() },
    { provide: FIELD_CRYPTO, useFactory: () => new FieldCrypto(keysFromEnv()) },
  ],
  exports: [DB, PROVIDERS, FIELD_CRYPTO],
})
export class CoreModule {}
