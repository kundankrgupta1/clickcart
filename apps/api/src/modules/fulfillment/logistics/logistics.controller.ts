import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthAdminPayload, CurrentAdmin } from '../../../common/decorators/current-user.decorator';
import { CentralAdminOnly } from '../../../common/decorators/roles.decorator';
import { LogisticsSettingsDto, ProviderAccountDto } from './logistics.dto';
import { LogisticsSettingsService } from './logistics-settings.service';

/** FR-LOG-001: logistics settings and provider accounts (central admin only). */
@ApiTags('Admin / Logistics')
@Controller('api/v1/admin/logistics')
@CentralAdminOnly()
export class LogisticsController {
  constructor(private readonly logistics: LogisticsSettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Logistics settings and providers (secrets are never returned)' })
  view() {
    return this.logistics.view();
  }

  @Put('settings')
  @ApiOperation({ summary: 'Change rules, days, buffer, couriers or default provider; cached quotes from older rules are not used again' })
  update(@Body() dto: LogisticsSettingsDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.logistics.update(dto, admin?.sub ?? null);
  }

  @Put('providers/:code')
  @ApiOperation({ summary: 'Save credentials (encrypted), pickup locations or the enabled flag of a provider' })
  saveAccount(@Param('code') code: string, @Body() dto: ProviderAccountDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.logistics.saveAccount(code, dto, admin?.sub ?? null);
  }

  @Post('providers/:code/test')
  @ApiOperation({ summary: 'Test the connection to a provider' })
  test(@Param('code') code: string) {
    return this.logistics.testConnection(code);
  }
}
