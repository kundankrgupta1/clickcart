import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class ZoneRateRuleDto {
  @IsBoolean() serviceable: boolean;
  @IsInt() @Min(1) @Max(30) transitDaysMin: number;
  @IsInt() @Min(1) @Max(30) transitDaysMax: number;
  @IsInt() @Min(0) @Max(10_000_000) firstSlabCents: number;
  @IsInt() @Min(0) @Max(10_000_000) additionalSlabCents: number;
  @IsBoolean() codAvailable: boolean;
}

export class RateCardDto {
  @ValidateNested() @Type(() => ZoneRateRuleDto) LOCAL: ZoneRateRuleDto;
  @ValidateNested() @Type(() => ZoneRateRuleDto) REGIONAL: ZoneRateRuleDto;
  @ValidateNested() @Type(() => ZoneRateRuleDto) ZONAL: ZoneRateRuleDto;
  @ValidateNested() @Type(() => ZoneRateRuleDto) NATIONAL: ZoneRateRuleDto;
  @ValidateNested() @Type(() => ZoneRateRuleDto) SPECIAL: ZoneRateRuleDto;
}

export class LogisticsSettingsDto {
  @ApiPropertyOptional({ example: 'MANUAL' }) @IsOptional() @IsString() @MaxLength(40) defaultProvider?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(40) fallbackProvider?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowFallback?: boolean;
  @ApiPropertyOptional({ description: 'Extra courier days at the end of every estimate' }) @IsOptional() @IsInt() @Min(0) @Max(30) deliveryBufferDays?: number;
  @ApiPropertyOptional({ example: [1, 2, 3, 4, 5, 6] }) @IsOptional() @IsArray() @ArrayMaxSize(7) @IsInt({ each: true }) pickupDays?: number[];
  @ApiPropertyOptional({ example: [1, 2, 3, 4, 5, 6] }) @IsOptional() @IsArray() @ArrayMaxSize(7) @IsInt({ each: true }) courierDeliveryDays?: number[];
  @ApiPropertyOptional({ type: RateCardDto }) @IsOptional() @ValidateNested() @Type(() => RateCardDto) rateCard?: RateCardDto;
  @ApiPropertyOptional({ example: ['194101'] }) @IsOptional() @IsArray() @ArrayMaxSize(2000) @IsString({ each: true }) unserviceablePincodes?: string[];
  @ApiPropertyOptional({ example: ['Delhivery', 'Blue Dart'] }) @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) manualCouriers?: string[];
}

export class ProviderAccountDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isEnabled?: boolean;
  @ApiPropertyOptional({ description: 'Field → value; stored encrypted, never returned' }) @IsOptional() @IsObject() credentials?: Record<string, string>;
  @ApiPropertyOptional({ description: "Warehouse id → the provider's pickup location name" }) @IsOptional() @IsObject() pickupLocations?: Record<string, string>;
}
