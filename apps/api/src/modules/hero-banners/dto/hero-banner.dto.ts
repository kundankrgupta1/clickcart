import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { HeroLinkType } from '../../../database/entities/enums';

export class CreateHeroBannerDto {
  @ApiProperty({ example: 'Monsoon Electronics Flagship Deals' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional({ example: 'Up to 30% off laptops & audio workstations' })
  @IsOptional()
  @IsString()
  subtitle?: string;

  @ApiPropertyOptional({ example: 'Limited Time Offer' })
  @IsOptional()
  @IsString()
  badgeText?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  imageR2Key: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  imageUrl: string;

  @ApiProperty({ enum: HeroLinkType })
  @IsEnum(HeroLinkType)
  linkType: HeroLinkType;

  @ApiPropertyOptional({ example: 'electronics' })
  @IsOptional()
  @IsString()
  targetCategorySlug?: string;

  @ApiPropertyOptional({ example: 'Vektor Labs' })
  @IsOptional()
  @IsString()
  targetBrand?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  targetProductIds?: string[];

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateHeroBannerDto extends CreateHeroBannerDto {}
