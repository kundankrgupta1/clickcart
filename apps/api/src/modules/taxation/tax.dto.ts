import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GstRegistrationStatus, GstRegistrationType, TaxClassification, TaxThresholdBasis } from '../../database/entities';

export class GstRegistrationInput {
  @ApiProperty({ description: 'Only on create; a GSTIN cannot be changed later' })
  @IsOptional()
  @IsString()
  gstin?: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  legalName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  tradeName?: string | null;

  @ApiProperty()
  @IsString()
  @MinLength(5)
  registeredAddress: string;

  @ApiProperty({ enum: GstRegistrationType })
  @IsEnum(GstRegistrationType)
  registrationType: GstRegistrationType;

  @ApiProperty({ enum: GstRegistrationStatus })
  @IsEnum(GstRegistrationStatus)
  status: GstRegistrationStatus;

  @ApiPropertyOptional({ example: 'Proprietorship' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  constitution?: string | null;

  @ApiPropertyOptional({ example: 'Bihar | Division: Saran | Circle: Gopalganj' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  stateJurisdiction?: string | null;

  @ApiPropertyOptional({ example: 'CBIC | Zone: Ranchi | Commissionerate: Patna II | Division: Vaishali | Range: Gopalganj' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  centralJurisdiction?: string | null;
}

export class WarehouseRegistrationInput {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  gstRegistrationId: string | null;
}

export class HsnInput {
  @ApiProperty({ example: '6109' })
  @IsOptional()
  @Matches(/^(\d{4}|\d{6}|\d{8})$/, { message: 'The HSN code must have 4, 6 or 8 digits' })
  code?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  description: string;

  @ApiProperty({ enum: TaxClassification })
  @IsEnum(TaxClassification)
  classification: TaxClassification;

  @ApiProperty()
  @IsBoolean()
  isActive: boolean;
}

export class TaxRuleInput {
  @ApiProperty()
  @Matches(/^(\d{4}|\d{6}|\d{8})$/, { message: 'The HSN code must have 4, 6 or 8 digits' })
  hsnCode: string;

  @ApiProperty({ enum: TaxClassification })
  @IsEnum(TaxClassification)
  classification: TaxClassification;

  @ApiProperty({ description: 'Basis points: 1800 = 18%' })
  @IsInt()
  @Min(0)
  rateBps: number;

  @ApiProperty({ description: 'Basis points' })
  @IsInt()
  @Min(0)
  cessBps: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  minValueExclusiveCents?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  maxValueInclusiveCents?: number | null;

  @ApiProperty({ enum: TaxThresholdBasis })
  @IsEnum(TaxThresholdBasis)
  thresholdBasis: TaxThresholdBasis;

  @ApiProperty({ example: '2026-04-01' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  effectiveFrom: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  effectiveTo?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notificationRef?: string | null;

  @ApiProperty()
  @IsInt()
  @Min(0)
  priority: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class VerifyTaxRuleInput {
  @ApiProperty({ description: 'Name of the qualified tax professional who checked the rule' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  verifiedByName: string;

  @ApiProperty({ description: 'Official notification the rule comes from' })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  notificationRef: string;

  @ApiProperty({ description: 'Must be true: the rule was checked against the official notification' })
  @IsBoolean()
  confirmChecked: boolean;
}

export class EndTaxRuleInput {
  @ApiProperty({ example: '2027-03-31' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  effectiveTo: string;
}
