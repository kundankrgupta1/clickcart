import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { R2StorageService, UploadedImagePayload } from './r2-storage.service';
import { PresignUploadDto } from './dto/storage.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../database/entities/enums';

@ApiTags('Storage (Cloudflare R2)')
@Controller('api/v1')
export class StorageController {
  constructor(private readonly r2: R2StorageService) {}

  @Post('admin/storage/presign')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate a Cloudflare R2 presigned PUT URL for product imagery' })
  presign(@Body() dto: PresignUploadDto) {
    return this.r2.createPresignedUpload(dto);
  }

  @Post('admin/storage/upload')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Upload an image directly to Cloudflare R2 via API (CORS-safe)' })
  upload(
    @UploadedFile() file: UploadedImagePayload,
    @Query('folder') folder?: string,
  ) {
    const targetFolder = folder === 'banners' ? 'banners' : 'products';
    return this.r2.uploadFile(file, targetFolder);
  }

  @Get('storage/asset')
  @ApiOperation({ summary: 'Stream a public product or banner image from Cloudflare R2' })
  async getAsset(@Query('key') key: string, @Res() res: Response) {
    const { stream, contentType } = await this.r2.getAsset(key);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    stream.pipe(res);
  }
}
