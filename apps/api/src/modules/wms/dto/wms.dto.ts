import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdminRole, WAREHOUSE_ROLES } from '../../../database/entities/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
export const PASSWORD_MESSAGE = 'password must be 8-72 characters with at least one letter and one number';

// ------------------------------------------------------------------ staff

export class CreateStaffDto {
  @ApiProperty({ example: 'Priya Sharma' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  fullName: string;

  @ApiProperty({ example: 'priya.del@clickcart.in' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[0-9+\- ]{7,20}$/, { message: 'phone must be 7-20 digits' })
  phone?: string;

  @ApiProperty({ description: 'Initial password; share it with the employee securely' })
  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password: string;

  @ApiProperty({ enum: WAREHOUSE_ROLES })
  @IsIn(WAREHOUSE_ROLES as AdminRole[], { message: 'role must be one of MANAGER, INVENTORY, PICKER, PACKER, DISPATCHER' })
  role: AdminRole;
}

export class UpdateStaffDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @Matches(/^[0-9+\- ]{7,20}$/, { message: 'phone must be 7-20 digits' })
  phone?: string;

  @ApiPropertyOptional({ enum: WAREHOUSE_ROLES })
  @IsOptional()
  @IsIn(WAREHOUSE_ROLES as AdminRole[], { message: 'role must be one of MANAGER, INVENTORY, PICKER, PACKER, DISPATCHER' })
  role?: AdminRole;

  @ApiPropertyOptional({ description: 'false = revoke access immediately' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ResetStaffPasswordDto {
  @ApiProperty()
  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password: string;
}

// ------------------------------------------------------------------ fulfilment

export const OPEN_SHIPMENT_STATUSES = ['PENDING', 'PICKING', 'PICKED', 'PACKED'] as const;
export const ALL_WMS_SHIPMENT_STATUSES = [
  ...OPEN_SHIPMENT_STATUSES,
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RTO',
  'CANCELLED',
] as const;

export class ShipmentQueryDto {
  @ApiPropertyOptional({ description: 'Comma-separated statuses; default = open work (PENDING..PACKED)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  status?: string;

  @ApiPropertyOptional({ description: 'Order number, shipment number, AWB or customer name' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Only parcels dispatched on this date (YYYY-MM-DD, IST) — courier manifest' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dispatchedOn?: string;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class PackShipmentDto {
  @ApiProperty({ description: 'Weighed package in grams', example: 850 })
  @IsInt()
  @Min(1)
  @Max(200000)
  packageWeightGrams: number;

  @ApiPropertyOptional({ example: 'BOX-M (30x25x10)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  boxSize?: string;
}

export class DispatchShipmentDto {
  @ApiProperty({ example: 'Delhivery' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  courierName: string;

  @ApiProperty({ example: '1234567890123' })
  @Transform(trim)
  @Matches(/^[A-Za-z0-9-]{4,60}$/, { message: 'awbNumber must be 4-60 letters, digits or -' })
  awbNumber: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ['https', 'http'] })
  @MaxLength(500)
  trackingUrl?: string;
}

// ------------------------------------------------------------------ inventory

export class WmsStockQueryDto {
  @ApiPropertyOptional({ description: 'Search SKU or product title' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ['all', 'low', 'out'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'low', 'out'])
  filter?: 'all' | 'low' | 'out';

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class CatalogSearchDto {
  @ApiProperty({ description: 'SKU or product title (min 2 chars)' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q: string;
}

export class ReceiveStockDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity: number;

  @ApiPropertyOptional({ example: 'A-12-03' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  shelfLocation?: string;

  @ApiPropertyOptional({ description: 'GRN / PO / invoice reference', example: 'GRN-2026-0042' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  reference?: string;
}

export const ADJUSTMENT_REASONS = ['DAMAGED', 'LOST', 'FOUND', 'EXPIRED', 'RETURN_RESTOCK', 'OTHER'] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

export class AdjustStockDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ description: 'Units to add (+) or remove (-)' })
  @IsInt()
  @NotEquals(0)
  @Min(-100000)
  @Max(100000)
  delta: number;

  @ApiProperty({ enum: ADJUSTMENT_REASONS })
  @IsIn(ADJUSTMENT_REASONS as unknown as string[])
  reasonCode: AdjustmentReason;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  note?: string;
}

/** Move units between sellable, damaged and quarantined stock, or write damaged units off. */
export class BucketMoveDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  note?: string;
}

/** Inspection of quarantined units: some go back on sale, some to damaged. */
export class InspectStockDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  @Max(100000)
  restockQty: number;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  @Max(100000)
  damagedQty: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  note?: string;
}

export class CycleCountDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 0, description: 'Units physically counted on the shelf' })
  @IsInt()
  @Min(0)
  @Max(1000000)
  countedQty: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  note?: string;
}

export class UpdateStockRowDto {
  @ApiPropertyOptional({ example: 'B-03-02' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  shelfLocation?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  reorderLevel?: number;
}

export class InventoryLogQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
