import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BusinessSettings, Category } from '../../database/entities';
import { BusinessController } from './business.controller';
import { BusinessSettingsService } from './business-settings.service';
import { BusinessProfileService } from './business-profile.service';

/** FR-BIZ-001: business vertical configuration. Global so every catalogue module can ask it. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([BusinessSettings, Category])],
  controllers: [BusinessController],
  providers: [BusinessSettingsService, BusinessProfileService],
  exports: [BusinessSettingsService, BusinessProfileService],
})
export class BusinessModule {}
