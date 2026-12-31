import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { MigrationStatusCheck } from './migration-status';

@Module({ controllers: [HealthController], providers: [MigrationStatusCheck] })
export class HealthModule {}
