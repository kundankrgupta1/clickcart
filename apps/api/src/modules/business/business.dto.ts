import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsOptional, IsString } from 'class-validator';

export class UpdateBusinessSettingsDto {
  @ApiProperty({ example: ['fashion', 'electronics'], description: 'Vertical keys to switch on; at least one' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Keep at least one business vertical switched on' })
  @ArrayMaxSize(10)
  @IsString({ each: true })
  enabledVerticals: string[];

  @ApiPropertyOptional({ description: 'true when saved from the onboarding step' })
  @IsOptional()
  @IsBoolean()
  completeOnboarding?: boolean;
}
