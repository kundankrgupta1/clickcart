import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  NotEquals,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ShipmentStatus } from '../../../database/entities/enums';
import { INDIAN_PINCODE_REGEX } from '../utils/pincode.util';

const PINCODE_MESSAGE = 'must be a valid 6-digit Indian PIN code';
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// ------------------------------------------------------------------ public delivery

export class DeliveryCheckDto {
  @ApiProperty()
  @IsUUID()
  productId: string;

  @ApiPropertyOptional({ description: 'Specific SKU; omitted = best-stocked active variant' })
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiProperty({ example: '560001' })
  @Transform(trim)
  @Matches(INDIAN_PINCODE_REGEX, { message: `deliveryPincode ${PINCODE_MESSAGE}` })
  deliveryPincode: string;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 50 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  quantity?: number;
}

export class EstimateItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiProperty({ minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  quantity: number;
}

export class CartDeliveryEstimateDto {
  @ApiProperty({ example: '400001' })
  @Transform(trim)
  @Matches(INDIAN_PINCODE_REGEX, { message: `deliveryPincode ${PINCODE_MESSAGE}` })
  deliveryPincode: string;

  @ApiProperty({ type: [EstimateItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EstimateItemDto)
  items: EstimateItemDto[];
}

// ------------------------------------------------------------------ admin warehouses

export class CreateWarehouseDto {
  @ApiProperty({ example: 'Delhi Fulfilment Centre' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'DEL-01' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z0-9-]{2,24}$/, { message: 'code must be 2-24 characters: A-Z, 0-9 or -' })
  code: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine?: string;

  @ApiProperty({ example: 'New Delhi' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city: string;

  @ApiProperty({ example: 'Delhi' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  state: string;

  @ApiProperty({ example: '110001' })
  @Transform(trim)
  @Matches(INDIAN_PINCODE_REGEX, { message: `pincode ${PINCODE_MESSAGE}` })
  pincode: string;

  @ApiPropertyOptional({ example: 28.6328 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional({ example: 77.2197 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional({ default: 100, description: 'Lower = preferred when equally close' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  priority?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ type: [String], description: 'Category ids; empty = all categories' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  supportedCategories?: string[];

  // ----- calendar (Indian time)
  @ApiPropertyOptional({ example: '09:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, { message: 'opensAt must be a time such as 09:00' })
  opensAt?: string;

  @ApiPropertyOptional({ example: '19:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, { message: 'closesAt must be a time such as 19:00' })
  closesAt?: string;

  @ApiPropertyOptional({ example: '14:00', description: 'Orders by this time on a working day start processing that day' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, { message: 'orderCutoff must be a time such as 14:00' })
  orderCutoff?: string;

  @ApiPropertyOptional({ type: [Number], example: [1, 2, 3, 4, 5, 6], description: '1 = Monday … 7 = Sunday' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  workingDays?: number[];

  @ApiPropertyOptional({ example: 1, description: 'Working days from processing start to courier hand-over' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  prepDays?: number;

  @ApiPropertyOptional({ description: 'Shipments per day; empty = not limited' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000000)
  dailyCapacity?: number | null;

  @ApiPropertyOptional({ type: [String], description: 'Logistics provider codes; empty = any configured provider' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Matches(/^[a-z0-9_-]{2,40}$/, { each: true, message: 'provider codes are lower-case letters, digits, - or _' })
  logisticsProviders?: string[];
}

export class UpdateWarehouseDto extends PartialType(CreateWarehouseDto) {}

export class WarehouseHolidayDto {
  @ApiProperty({ example: '2027-01-26' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date: string;

  @ApiProperty({ example: 'Republic Day' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  reason: string;
}

// ------------------------------------------------------------------ admin warehouse stock

export class WarehouseStockQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiPropertyOptional({ description: 'Search SKU or product title' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ default: 100, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class SetWarehouseStockDto {
  @ApiProperty()
  @IsUUID()
  warehouseId: string;

  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 0, description: 'Absolute on-hand quantity at this warehouse' })
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stockQty: number;

  @ApiPropertyOptional({ example: 'A-12-03' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  shelfLocation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class AdjustWarehouseStockDto {
  @ApiProperty()
  @IsUUID()
  warehouseId: string;

  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ description: 'Units to add (positive) or remove (negative)', example: 25 })
  @IsInt()
  @NotEquals(0)
  @Min(-1_000_000)
  @Max(1_000_000)
  delta: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  shelfLocation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

// ------------------------------------------------------------------ logistics webhook

export const WEBHOOK_SHIPMENT_STATUSES = [
  ShipmentStatus.PICKED_UP,
  ShipmentStatus.IN_TRANSIT,
  ShipmentStatus.OUT_FOR_DELIVERY,
  ShipmentStatus.DELIVERED,
  ShipmentStatus.RTO,
] as const;

export class LogisticsWebhookDto {
  @ApiPropertyOptional({ description: 'Courier AWB. Either awbNumber or shipmentNumber is required.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  awbNumber?: string;

  @ApiPropertyOptional({ example: 'ORD-20261217-AB12C-S1' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  shipmentNumber?: string;

  @ApiProperty({ enum: WEBHOOK_SHIPMENT_STATUSES })
  @IsIn(WEBHOOK_SHIPMENT_STATUSES as unknown as string[])
  status: ShipmentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  courierName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ['https', 'http'] })
  @MaxLength(500)
  trackingUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;

  @ApiPropertyOptional({ description: 'ISO-8601 time of the scan at the courier' })
  @IsOptional()
  @IsISO8601()
  eventTime?: string;
}
