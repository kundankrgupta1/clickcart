import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { BusinessSettingsService } from './business-settings.service';
import { UpdateBusinessSettingsDto } from './business.dto';

@ApiTags('Business verticals')
@Controller('api/v1')
export class BusinessController {
  constructor(private readonly business: BusinessSettingsService) {}

  @Get('business/verticals')
  @ApiOperation({ summary: 'Enabled business verticals, in display order (storefront navigation)' })
  verticals() {
    return this.business.publicVerticals();
  }

  @Get('admin/business-settings')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: business verticals, which are on, and onboarding state' })
  get() {
    return this.business.adminView();
  }

  @Put('admin/business-settings')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: choose the enabled business verticals (data is never deleted)' })
  update(@CurrentAdmin() admin: AuthAdminPayload, @Body() dto: UpdateBusinessSettingsDto) {
    return this.business.update(admin.sub, dto.enabledVerticals, dto.completeOnboarding === true);
  }
}
