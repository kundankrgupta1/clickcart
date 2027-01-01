import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductStatus } from '../../../database/entities/enums';

/** HSN (goods) or SAC (services) code: 4, 6 or 8 digits. Empty is allowed (the field is optional). */
export const HSN_SAC_PATTERN = /^(|\d{4}|\d{6}|\d{8})$/;

export class ProductImageInputDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  r2Key: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  url: string;

  @ApiProperty()
  @IsString()
  altText: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class ProductVariantInputDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: 'ELEC-LAP-16-512-SL' })
  @IsString()
  @IsNotEmpty()
  sku: string;

  @ApiProperty({ example: { storage: '512 GB', ram: '16 GB', color: 'Space Slate' } })
  @IsObject()
  attributes: Record<string, string>;

  @ApiProperty({ example: 149900, description: 'Selling price in paise, GST included' })
  @IsInt()
  @Min(1)
  priceCents: number;

  @ApiPropertyOptional({ example: 179900, nullable: true, description: "This SKU's MRP in paise; omit to use the product MRP" })
  @IsOptional()
  @IsInt()
  @Min(1)
  mrpCents?: number | null;

  @ApiPropertyOptional({ nullable: true, example: '8901234567890' })
  @IsOptional()
  @IsString()
  barcode?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Packed weight override in grams' })
  @IsOptional()
  @IsInt()
  @Min(1)
  weightGrams?: number | null;

  @ApiPropertyOptional({ nullable: true, description: "HSN/SAC code for this SKU only, when it differs from the product's (4, 6 or 8 digits)" })
  @IsOptional()
  @IsString()
  @Matches(HSN_SAC_PATTERN, { message: 'HSN/SAC code must be 4, 6 or 8 digits' })
  hsnCode?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Why this SKU has its own HSN code (required with hsnCode)' })
  @IsOptional()
  @IsString()
  hsnOverrideReason?: string | null;

  /** Ignored: stock is owned by warehouses and received in the WMS. Kept for older clients. */
  @ApiPropertyOptional({ deprecated: true, description: 'Ignored; stock is managed in the WMS' })
  @IsOptional()
  @IsInt()
  @Min(0)
  stockQuantity?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @IsInt()
  @Min(0)
  lowStockThreshold?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class APlusBlockDto {
  @ApiProperty()
  @IsString()
  title: string;

  @ApiProperty()
  @IsString()
  body: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  layout?: 'left-image' | 'right-image' | 'banner';
}

export class CreateProductDto {
  @ApiProperty()
  @IsUUID()
  categoryId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subcategoryId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  brand: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  shortDescription: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty()
  @IsInt()
  @Min(0)
  basePriceCents: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  compareAtCents?: number | null;

  @ApiPropertyOptional({ default: 'USD' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ enum: ProductStatus, default: ProductStatus.ACTIVE })
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @ApiProperty({ description: 'Category-driven dynamic specifications JSON' })
  @IsObject()
  specifications: Record<string, string | number | boolean | string[]>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  highlights?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  whatsInTheBox?: string[];

  @ApiPropertyOptional({ type: [APlusBlockDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => APlusBlockDto)
  aPlusContent?: APlusBlockDto[];

  @ApiPropertyOptional({ default: 7, description: 'Days after delivery the customer may ask for a return or replacement' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  returnPolicyDays?: number;

  @ApiPropertyOptional({ default: true, description: 'The customer may return it for a refund' })
  @IsOptional()
  @IsBoolean()
  returnable?: boolean;

  @ApiPropertyOptional({ default: true, description: 'The customer may ask for a replacement' })
  @IsOptional()
  @IsBoolean()
  replaceable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  warrantySummary?: string;

  @ApiPropertyOptional({ nullable: true, example: '6109', description: 'HSN/SAC code (4, 6 or 8 digits), printed on invoices. Omit to keep the current one.' })
  @IsOptional()
  @IsString()
  @Matches(HSN_SAC_PATTERN, { message: 'HSN/SAC code must be 4, 6 or 8 digits' })
  hsnCode?: string | null;

  @ApiPropertyOptional({ nullable: true, enum: [0, 500, 1200, 1800, 2800], example: 1800, description: 'GST slab in basis points (1800 = 18%). Required for an ACTIVE product. Omit to keep the current one.' })
  @IsOptional()
  @IsIn([0, 500, 1200, 1800, 2800], { message: 'GST slab must be 0%, 5%, 12%, 18% or 28%' })
  gstRateBps?: number | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({ type: [ProductImageInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductImageInputDto)
  images?: ProductImageInputDto[];

  // ---- Shipping profile ----

  @ApiPropertyOptional({ default: 500, description: 'Packed dead weight in grams' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  deadWeightGrams?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(500)
  lengthCm?: number;

  @ApiPropertyOptional({ default: 15 })
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(500)
  breadthCm?: number;

  @ApiPropertyOptional({ default: 5 })
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(500)
  heightCm?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFragile?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Allow Cash on Delivery for this product' })
  @IsOptional()
  @IsBoolean()
  codAllowed?: boolean;

  @ApiPropertyOptional({ default: 1, description: 'Warehouse packing days added to courier ETA' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  minPrepDays?: number;

  @ApiProperty({ type: [ProductVariantInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductVariantInputDto)
  variants: ProductVariantInputDto[];
}

export class UpdateProductDto extends CreateProductDto {}

export class ProductQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subcategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brand?: string;

  @ApiPropertyOptional({
    description: 'Attribute filters as JSON (needs category): {"fabric":["Cotton"],"size":["M"],"screenSize":{"min":40}}',
  })
  @IsOptional()
  @IsString()
  filters?: string;

  @ApiPropertyOptional({ description: 'Comma-separated product UUIDs' })
  @IsOptional()
  @IsString()
  ids?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(5)
  minRating?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  inStock?: string;

  @ApiPropertyOptional({ enum: ['featured', 'price_asc', 'price_desc', 'rating', 'newest'] })
  @IsOptional()
  @IsString()
  sort?: 'featured' | 'price_asc' | 'price_desc' | 'rating' | 'newest';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateReviewDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  authorName: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  comment: string;
}

export class CreateQuestionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  askedBy: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  question: string;
}

/** FR-SKU-001: preview the SKU combinations for chosen option values (nothing is saved). */
export class VariantCombinationsDto {
  @ApiProperty()
  @IsUUID()
  categoryId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subcategoryId?: string;

  @ApiPropertyOptional({ description: 'Existing product, to mark combinations it already has' })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiProperty({ example: { size: ['S', 'M'], color: ['Red', 'Blue'] } })
  @IsObject()
  values: Record<string, string[]>;

  @ApiPropertyOptional({ example: 'KURTA' })
  @IsOptional()
  @IsString()
  skuPrefix?: string;
}
