import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AdminJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminRole } from '../../database/entities/enums';
import { AdminAccountsService } from './admin-accounts.service';

class ResetAdminPasswordDto {
  @ApiProperty({ description: '8-72 characters, at least one letter and one number' })
  @IsString()
  password: string;
}

@ApiTags('Admin: Accounts')
@Controller('api/v1/admin/admins')
@UseGuards(AdminJwtAuthGuard, RolesGuard)
@Roles(AdminRole.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminAccountsController {
  constructor(private readonly accounts: AdminAccountsService) {}

  @Get()
  @ApiOperation({ summary: 'Central admin accounts (SUPER_ADMIN only)' })
  list() {
    return this.accounts.list();
  }

  @Post(':id/reset-password')
  @ApiOperation({ summary: "Set another central admin's password (SUPER_ADMIN only)" })
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetAdminPasswordDto,
    @CurrentAdmin() admin: AuthAdminPayload,
  ) {
    return this.accounts.resetPassword(id, dto.password, admin.sub);
  }
}
