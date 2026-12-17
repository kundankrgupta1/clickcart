import { IsIn, IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class PresignUploadDto {
  @ApiProperty({ example: 'headphones-hero.webp' })
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @ApiProperty({ example: 'image/webp' })
  @IsString()
  @IsIn(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml'])
  contentType: string;
}
