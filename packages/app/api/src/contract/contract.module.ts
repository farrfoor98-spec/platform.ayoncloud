/** Глобальная проверка контракта и фильтр ошибок (spec api-contract). */
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ContractInterceptor } from './contract.interceptor';
import { AppErrorFilter } from './app-error.filter';

@Module({
  providers: [
    { provide: APP_INTERCEPTOR, useClass: ContractInterceptor },
    { provide: APP_FILTER, useClass: AppErrorFilter },
  ],
})
export class ContractModule {}
