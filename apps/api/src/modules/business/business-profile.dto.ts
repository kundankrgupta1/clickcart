import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

export class BusinessAddressDto {
  @ApiProperty() @IsString() @MaxLength(300) line1: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) line2?: string;
  @ApiProperty() @IsString() @MaxLength(100) city: string;
  @ApiProperty({ description: 'State name or GST state code' }) @IsString() @MaxLength(60) state: string;
  @ApiProperty() @IsString() @MaxLength(10) pincode: string;
}

/** Business details (FR-BIZ-002). Checked in full by checkBusinessDetails. */
export class BusinessDetailsDto {
  @ApiProperty() @IsString() @MaxLength(200) businessName: string;
  @ApiPropertyOptional({ description: 'Legal name of the owner or company; defaults to the business name' })
  @IsOptional() @IsString() @MaxLength(200) legalName?: string;
  @ApiProperty({ example: 'khushbu-enterprises' }) @IsString() @MaxLength(60) username: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) constitution?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) contactEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) contactPhone?: string;
  @ApiProperty({ type: BusinessAddressDto }) @ValidateNested() @Type(() => BusinessAddressDto) address: BusinessAddressDto;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) gstin?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) website?: string;
}
