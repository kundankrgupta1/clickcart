import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { OtpService } from './otp.service';
import { RateLimiterService } from './rate-limiter.service';

/** Email OTPs, transactional mail and request limits, shared by auth and onboarding. */
@Global()
@Module({
  providers: [MailService, OtpService, RateLimiterService],
  exports: [MailService, OtpService, RateLimiterService],
})
export class VerificationModule {}
