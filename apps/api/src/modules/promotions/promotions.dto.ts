import { IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PromotionBenefit, PromotionKind, PromotionScope, PromotionStatus } from '../../database/entities';

export class PromotionInput {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiProperty({ description: 'Text customers see, e.g. "10% off Books"' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  label: string;

  @ApiProperty({ enum: PromotionKind })
  @IsEnum(PromotionKind)
  kind: PromotionKind;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  code?: string | null;

  @ApiProperty({ enum: PromotionBenefit })
  @IsEnum(PromotionBenefit)
  benefit: PromotionBenefit;

  @ApiPropertyOptional({ nullable: true, description: 'Basis points: 1000 = 10%' })
  @IsOptional()
  @IsInt()
  percentBps?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Paise' })
  @IsOptional()
  @IsInt()
  amountCents?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  maxDiscountCents?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  minOrderCents?: number | null;

  @ApiProperty({ enum: PromotionScope })
  @IsEnum(PromotionScope)
  appliesTo: PromotionScope;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  productIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  categoryIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  brands?: string[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsDateString()
  startsAt?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsDateString()
  endsAt?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  usageLimit?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  perCustomerLimit?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  combinableWithAutomatic?: boolean;

  @ApiPropertyOptional({ default: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  priority?: number;

  @ApiProperty({ enum: PromotionStatus })
  @IsEnum(PromotionStatus)
  status: PromotionStatus;
}
