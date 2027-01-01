import { Body, Controller, Get, Headers, HttpCode, Ip, Post, Query } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CompleteOnboardingDto, EmailOtpRequestDto, EmailOtpVerifyDto } from './onboarding.dto';
import { OnboardingService } from './onboarding.service';

const SETUP_HEADER = 'x-setup-token';

/** FR-BIZ-002: public first-run business registration. Closed (409) once a business is registered. */
@ApiTags('Setup / Business onboarding')
@Controller('api/v1/setup')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get('status')
  @ApiOperation({ summary: 'Whether this installation already has its business; what onboarding needs' })
  status() {
    return this.onboarding.status();
  }

  @Post('email-otp')
  @HttpCode(200)
  @ApiHeader({ name: SETUP_HEADER, required: false, description: 'Needed when SETUP_TOKEN is configured' })
  @ApiOperation({ summary: 'Email a 6-digit code to verify the administrator email' })
  sendOtp(@Body() dto: EmailOtpRequestDto, @Ip() ip: string, @Headers(SETUP_HEADER) token?: string) {
    return this.onboarding.sendEmailOtp(dto.email, ip, token);
  }

  @Post('email-otp/verify')
  @HttpCode(200)
  @ApiHeader({ name: SETUP_HEADER, required: false })
  @ApiOperation({ summary: 'Check the code; returns a verification token for /setup/complete (30 minutes)' })
  verifyOtp(@Body() dto: EmailOtpVerifyDto, @Ip() ip: string, @Headers(SETUP_HEADER) token?: string) {
    return this.onboarding.verifyEmailOtp(dto.email, dto.code, ip, token);
  }

  @Get('username-suggestion')
  @ApiOperation({ summary: 'A free business username made from the business name' })
  suggestion(@Query('name') name: string) {
    return this.onboarding.usernameSuggestion(name);
  }

  @Get('username-check')
  @ApiOperation({ summary: 'Whether a business username is valid and free' })
  check(@Query('username') username: string) {
    return this.onboarding.usernameCheck(username);
  }

  @Post('complete')
  @HttpCode(201)
  @ApiHeader({ name: SETUP_HEADER, required: false })
  @ApiOperation({ summary: 'Register the business and its first Super Admin (once per installation)' })
  complete(@Body() dto: CompleteOnboardingDto, @Ip() ip: string, @Headers(SETUP_HEADER) token?: string) {
    return this.onboarding.complete(dto, ip, token);
  }
}
