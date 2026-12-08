import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';

/** GET /healthz — версия, коммит и версия схемы; 503, если база недоступна или схема старая. */
@Module({ controllers: [HealthController] })
export class HealthModule {}
