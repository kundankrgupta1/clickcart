import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, MaxLength, ValidateNested } from 'class-validator';
import { BusinessDetailsDto } from '../business/business-profile.dto';

export class EmailOtpRequestDto {
  @ApiProperty() @IsString() @MaxLength(255) email: string;
}

export class EmailOtpVerifyDto {
  @ApiProperty() @IsString() @MaxLength(255) email: string;
  @ApiProperty({ example: '123456' }) @IsString() @MaxLength(10) code: string;
}

export class OnboardingAdminDto {
  @ApiProperty() @IsString() @MaxLength(160) name: string;
  @ApiProperty() @IsString() @MaxLength(255) email: string;
  @ApiProperty({ example: '9876543210' }) @IsString() @MaxLength(30) phone: string;
  @ApiProperty() @IsString() @MaxLength(72) password: string;
}

export class CompleteOnboardingDto {
  @ApiProperty({ type: OnboardingAdminDto }) @ValidateNested() @Type(() => OnboardingAdminDto) admin: OnboardingAdminDto;

  @ApiProperty({ description: 'verificationToken from POST /setup/email-otp/verify' })
  @IsString()
  @MaxLength(2000)
  emailVerificationToken: string;

  @ApiProperty({ type: BusinessDetailsDto }) @ValidateNested() @Type(() => BusinessDetailsDto) business: BusinessDetailsDto;

  @ApiProperty({ example: ['fashion', 'books'] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Choose at least one business category' })
  @ArrayMaxSize(10)
  @IsString({ each: true })
  enabledVerticals: string[];
}
