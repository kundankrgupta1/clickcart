import { ApiProperty } from '@nestjs/swagger';
import { IsArray } from 'class-validator';
import { CategoryAttributeField } from '../../../database/entities/enums';

export class UpdateAttributesDto {
  @ApiProperty({
    description: 'The full attribute list in display order (replaces the current list)',
    example: [{ key: 'fabric', label: 'Fabric', type: 'select', options: ['Cotton', 'Linen'], required: true, filterable: true }],
  })
  @IsArray()
  attributes: CategoryAttributeField[];
}
