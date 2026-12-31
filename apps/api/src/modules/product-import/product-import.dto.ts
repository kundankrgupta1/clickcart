import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateNested } from 'class-validator';
import { MAX_IMPORT_ROWS } from './import-rules';

/** One spreadsheet or reviewed-PDF row. Cells are sent as text; the server parses them. */
export class ImportRowDto {
  @ApiProperty({ description: 'Row number in the file, for the error report' })
  @IsInt()
  @Min(1)
  rowNumber: number;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(400) title?: string;
  @ApiPropertyOptional({ example: 'Clothing or Clothing > Men' }) @IsOptional() @IsString() @MaxLength(200) category?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) brand?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) sku?: string;
  @ApiPropertyOptional({ description: 'Rupees, GST included', example: '1299' }) @IsOptional() @IsString() @MaxLength(30) sellingPrice?: string;
  @ApiPropertyOptional({ description: 'Rupees', example: '1999' }) @IsOptional() @IsString() @MaxLength(30) mrp?: string;
  @ApiPropertyOptional({ example: '25' }) @IsOptional() @IsString() @MaxLength(20) stockQty?: string;
  @ApiPropertyOptional({ example: '6109' }) @IsOptional() @IsString() @MaxLength(20) hsnCode?: string;
  @ApiPropertyOptional({ example: '5%' }) @IsOptional() @IsString() @MaxLength(10) gstSlab?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @ApiPropertyOptional({ example: 'Size: M; Colour: Black' }) @IsOptional() @IsString() @MaxLength(2000) attributes?: string;
}

export class ProductImportDto {
  @ApiProperty({ type: [ImportRowDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_IMPORT_ROWS)
  @ValidateNested({ each: true })
  @Type(() => ImportRowDto)
  rows: ImportRowDto[];

  @ApiPropertyOptional({ description: 'Warehouse that receives the Stock Quantity. Required when any row has stock.' })
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiPropertyOptional({ default: true, description: 'false = every product is created as a draft' })
  @IsOptional()
  @IsBoolean()
  publishComplete?: boolean;
}
