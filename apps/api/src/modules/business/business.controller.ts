import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { BusinessSettingsService } from './business-settings.service';
import { UpdateBusinessSettingsDto } from './business.dto';
import { BusinessDetailsDto } from './business-profile.dto';
import { BusinessProfileService } from './business-profile.service';

@ApiTags('Business verticals')
@Controller('api/v1')
export class BusinessController {
  constructor(
    private readonly business: BusinessSettingsService,
    private readonly profile: BusinessProfileService,
  ) {}

  @Get('admin/business-profile')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: business name, username, contact, address and GSTIN' })
  businessProfile() {
    return this.profile.view();
  }

  @Put('admin/business-profile')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: update the business details (409 if the username or GSTIN is taken)' })
  updateBusinessProfile(@CurrentAdmin() admin: AuthAdminPayload, @Body() dto: BusinessDetailsDto) {
    return this.profile.update(dto, admin.sub);
  }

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
