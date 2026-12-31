import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { CentralAdminOnly, WarehouseTeamOnly } from '../../common/decorators/roles.decorator';
import { AdminAuthService } from './admin-auth.service';
import { AdminChangePasswordDto, LoginDto, UpdateAdminProfileDto } from './dto/auth.dto';

/** Admin panel sign-in (`admins` table, SUPER_ADMIN / ADMIN only). */
@ApiTags('Admin Auth')
@Controller('api/v1/admin/auth')
export class AdminAuthController {
  constructor(private readonly adminAuth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin panel login (SUPER_ADMIN / ADMIN)' })
  login(@Body() dto: LoginDto) {
    return this.adminAuth.login(dto, 'admin');
  }

  @Get('me')
  @CentralAdminOnly()
  me(@CurrentAdmin() admin: AuthAdminPayload) {
    return this.adminAuth.me(admin.sub);
  }

  @Patch('me')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Update own name / phone' })
  updateProfile(@CurrentAdmin() admin: AuthAdminPayload, @Body() dto: UpdateAdminProfileDto) {
    return this.adminAuth.updateProfile(admin.sub, dto);
  }

  @Post('change-password')
  @HttpCode(200)
  @CentralAdminOnly()
  changePassword(@CurrentAdmin() admin: AuthAdminPayload, @Body() dto: AdminChangePasswordDto) {
    return this.adminAuth.changePassword(admin.sub, dto);
  }
}

/** WMS sign-in (`admins` table, warehouse roles only). */
@ApiTags('WMS Auth')
@Controller('api/v1/wms/auth')
export class WmsAuthController {
  constructor(private readonly adminAuth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'WMS login (MANAGER / INVENTORY / PICKER / PACKER / DISPATCHER)' })
  login(@Body() dto: LoginDto) {
    return this.adminAuth.login(dto, 'wms');
  }

  @Get('me')
  @WarehouseTeamOnly()
  @ApiOperation({ summary: 'Own profile (with phone and timestamps)' })
  me(@CurrentAdmin() admin: AuthAdminPayload) {
    return this.adminAuth.me(admin.sub);
  }

  @Patch('me')
  @WarehouseTeamOnly()
  @ApiOperation({ summary: 'Update own name / phone' })
  updateProfile(@CurrentAdmin() admin: AuthAdminPayload, @Body() dto: UpdateAdminProfileDto) {
    return this.adminAuth.updateProfile(admin.sub, dto);
  }

  @Post('change-password')
  @HttpCode(200)
  @WarehouseTeamOnly()
  changePassword(@CurrentAdmin() admin: AuthAdminPayload, @Body() dto: AdminChangePasswordDto) {
    return this.adminAuth.changePassword(admin.sub, dto);
  }
}
