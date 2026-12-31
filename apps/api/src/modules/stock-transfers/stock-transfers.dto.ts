import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { StockTransferStatus, TransferDocumentType } from '../../database/entities';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class TransferItemInputDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity: number;

  @ApiPropertyOptional({ description: 'Declared value per unit for the transport documents, paise' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000000)
  unitValueCents?: number;
}

export class CreateTransferDto {
  @ApiProperty()
  @IsUUID()
  sourceWarehouseId: string;

  @ApiProperty()
  @IsUUID()
  destinationWarehouseId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiProperty({ type: [TransferItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TransferItemInputDto)
  items: TransferItemInputDto[];
}

export class TransferNoteDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CloseTransferDto {
  @ApiProperty({ description: 'Why the remaining units are written off' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  note: string;
}

export class DispatchItemDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  @Max(100000)
  quantity: number;
}

export class DispatchTransferDto {
  @ApiPropertyOptional({ type: [DispatchItemDto], description: 'Units actually sent; omitted = everything approved' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DispatchItemDto)
  items?: DispatchItemDto[];

  @ApiProperty({ enum: TransferDocumentType })
  @IsEnum(TransferDocumentType)
  documentType: TransferDocumentType;

  @ApiProperty({ description: 'Number of the challan or invoice issued' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  documentNumber: string;

  @ApiPropertyOptional({ description: 'E-way bill number from the government portal, if one was generated' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, '') || undefined : value))
  @Matches(/^\d{12}$/, { message: 'An e-way bill number has 12 digits' })
  ewayBillNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  carrierName?: string;

  @ApiPropertyOptional({ description: 'LR, docket or vehicle number' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  carrierReference?: string;

  @ApiPropertyOptional({ description: 'Required when a warehouse has no GST registration linked' })
  @IsOptional()
  @IsBoolean()
  acknowledgeTaxNotDetermined?: boolean;
}

export class ReceiveItemDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 0, description: 'Arrived in sellable condition' })
  @IsInt()
  @Min(0)
  @Max(100000)
  receivedQty: number;

  @ApiProperty({ minimum: 0, description: 'Arrived damaged' })
  @IsInt()
  @Min(0)
  @Max(100000)
  damagedQty: number;
}

export class ReceiveTransferDto {
  @ApiProperty({ type: [ReceiveItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiveItemDto)
  items: ReceiveItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class TransferQueryDto {
  @ApiPropertyOptional({ enum: StockTransferStatus })
  @IsOptional()
  @IsEnum(StockTransferStatus)
  status?: StockTransferStatus;

  @ApiPropertyOptional({ description: 'Transfers from or to this warehouse' })
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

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
