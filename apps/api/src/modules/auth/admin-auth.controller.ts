import { Body, Controller, Get, HttpCode, Ip, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { CentralAdminOnly, WarehouseTeamOnly } from '../../common/decorators/roles.decorator';
import { AdminAuthService } from './admin-auth.service';
import {
  AdminChangePasswordDto,
  EmailChangeConfirmDto,
  EmailChangeOtpDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  UpdateAdminProfileDto,
  VerifyResetOtpDto,
} from './dto/auth.dto';

/** Admin panel sign-in (`admins` table, SUPER_ADMIN / ADMIN only). */
@ApiTags('Admin Auth')
@Controller('api/v1/admin/auth')
export class AdminAuthController {
  constructor(private readonly adminAuth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin panel login (SUPER_ADMIN / ADMIN)' })
  login(@Body() dto: LoginDto, @Ip() ip: string) {
    return this.adminAuth.login(dto, 'admin', ip);
  }

  @Post('forgot-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Email a 6-digit reset code (same answer whether or not the account exists)' })
  forgotPassword(@Body() dto: ForgotPasswordDto, @Ip() ip: string) {
    return this.adminAuth.forgotPassword(dto, ip);
  }

  @Post('verify-reset-otp')
  @HttpCode(200)
  @ApiOperation({ summary: 'Exchange the emailed code for a 15-minute reset token' })
  verifyResetOtp(@Body() dto: VerifyResetOtpDto, @Ip() ip: string) {
    return this.adminAuth.verifyResetOtp(dto, ip);
  }

  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set a new password with the reset token; ends all existing sessions' })
  resetPassword(@Body() dto: ResetPasswordDto, @Ip() ip: string) {
    return this.adminAuth.resetPassword(dto, ip);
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

  @Post('me/email-otp')
  @HttpCode(200)
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Send a code to a new sign-in email' })
  requestEmailChange(@CurrentAdmin() admin: AuthAdminPayload, @Body() dto: EmailChangeOtpDto, @Ip() ip: string) {
    return this.adminAuth.requestEmailChange(admin.sub, dto, ip);
  }

  @Post('me/email')
  @HttpCode(200)
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Confirm the new sign-in email with its code' })
  confirmEmailChange(@CurrentAdmin() admin: AuthAdminPayload, @Body() dto: EmailChangeConfirmDto) {
    return this.adminAuth.confirmEmailChange(admin.sub, dto);
  }

  @Post('change-password')
  @HttpCode(200)
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Change own password; returns a new accessToken (older sessions end)' })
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
  login(@Body() dto: LoginDto, @Ip() ip: string) {
    return this.adminAuth.login(dto, 'wms', ip);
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
