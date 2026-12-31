import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsISO8601, IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';
import { ShipmentStatus } from '../../../database/entities/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Manual logistics mode: the courier and AWB from the courier's booking receipt. */
export class ManualCourierDto {
  @ApiProperty({ example: 'Delhivery' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  courierName: string;

  @ApiProperty({ description: "The courier's AWB, exactly as on its receipt", example: '1234567890123' })
  @Transform(trim)
  @Matches(/^[A-Za-z0-9-]{4,60}$/, { message: 'awbNumber must be 4-60 letters, digits or -' })
  awbNumber: string;

  @ApiPropertyOptional({ description: "The courier's tracking page for this AWB" })
  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ['https'] })
  @MaxLength(500)
  trackingUrl?: string;
}

export const MANUAL_SHIPMENT_STATUSES = [
  ShipmentStatus.PICKED_UP,
  ShipmentStatus.IN_TRANSIT,
  ShipmentStatus.OUT_FOR_DELIVERY,
  ShipmentStatus.DELIVERED,
  ShipmentStatus.RTO,
] as const;

/** Manual logistics mode: a status update read from the courier's own tracking. */
export class ManualShipmentStatusDto {
  @ApiProperty({ enum: MANUAL_SHIPMENT_STATUSES })
  @IsIn(MANUAL_SHIPMENT_STATUSES as unknown as string[])
  status: ShipmentStatus;

  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(255) note?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(160) location?: string;

  @ApiPropertyOptional({ description: 'When it happened, if not now (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  eventTime?: string;
}
