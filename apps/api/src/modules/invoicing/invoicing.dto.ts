import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export class InvoiceQueryDto {
  @ApiPropertyOptional({ example: '2027-01-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @ApiPropertyOptional({ example: '2027-01-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @ApiPropertyOptional({ description: 'Invoice, order or AWB number, buyer name or GSTIN' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  b2b?: 'true' | 'false';

  @ApiPropertyOptional({ enum: ['NOT_APPLICABLE', 'PENDING', 'REGISTERED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['NOT_APPLICABLE', 'PENDING', 'REGISTERED', 'CANCELLED'])
  irnStatus?: string;

  @ApiPropertyOptional({ enum: ['true'], description: 'Only invoices with warnings (provisional rate, missing HSN)' })
  @IsOptional()
  @IsIn(['true'])
  warnings?: 'true';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

/** The IRP's answer: paste the whole response JSON, or the four values. */
export class RecordIrnDto {
  @ApiPropertyOptional({ description: 'The IRP response JSON (with Irn, AckNo, AckDt, SignedQRCode)' })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  response?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  irn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ackNo?: string;

  @ApiPropertyOptional({ example: '2027-01-05 14:23:00' })
  @IsOptional()
  @IsString()
  @MaxLength(25)
  ackDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  signedQrCode?: string;
}

export class InvoiceSettingsDto {
  @ApiPropertyOptional({ example: 'KE' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{1,6}$/, { message: 'The invoice prefix must be 1-6 letters or digits' })
  invoicePrefix?: string;

  @ApiPropertyOptional({ example: 'Gopalganj', nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(80)
  invoiceJurisdiction?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'One line per row; the jurisdiction line is added automatically' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(600)
  invoiceFooter?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  eInvoicingEnabled?: boolean;
}
