import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import { PresignUploadDto } from './dto/storage.dto';

export interface UploadedImagePayload {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/svg+xml',
]);

@Injectable()
export class R2StorageService {
  private readonly logger = new Logger(R2StorageService.name);
  private readonly s3: S3Client | null;
  private readonly bucket: string;
  private readonly customPublicUrl: string;
  private readonly apiBaseUrl: string;

  constructor(private readonly config: ConfigService) {
    const s3Api = this.config.get<string>('S3_API');
    const accountId = this.config.get<string>('R2_ACCOUNT_ID');
    const accessKeyId =
      this.config.get<string>('ACCESS_KEY_ID') ||
      this.config.get<string>('R2_ACCESS_KEY_ID');
    const secretAccessKey =
      this.config.get<string>('SECRET_ACCESS_KEY') ||
      this.config.get<string>('R2_SECRET_ACCESS_KEY');

    this.bucket =
      this.config.get<string>('BUCKET_NAME') ||
      this.config.get<string>('R2_BUCKET_NAME') ||
      'ecom-products';
    this.customPublicUrl = (this.config.get<string>('R2_PUBLIC_URL') || '').replace(/\/$/, '');
    this.apiBaseUrl = (
      this.config.get<string>('API_PUBLIC_URL') ||
      `http://localhost:${this.config.get<string>('PORT') || '4000'}`
    ).replace(/\/$/, '');

    const endpoint =
      s3Api || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

    if (endpoint && accessKeyId && secretAccessKey) {
      this.s3 = new S3Client({
        region: 'auto',
        endpoint,
        credentials: { accessKeyId, secretAccessKey },
      });
    } else {
      this.s3 = null;
      this.logger.warn(
        'Cloudflare R2 credentials not configured; running storage in local-sandbox mode.',
      );
    }
  }

  private buildPublicUrl(r2Key: string): string {
    if (this.customPublicUrl) {
      return `${this.customPublicUrl}/${r2Key}`;
    }
    return `${this.apiBaseUrl}/api/v1/storage/asset?key=${encodeURIComponent(r2Key)}`;
  }

  async createPresignedUpload(dto: PresignUploadDto) {
    const safeName = dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
    const r2Key = `products/${new Date().toISOString().slice(0, 7)}/${randomUUID()}-${safeName}`;
    const publicUrl = this.buildPublicUrl(r2Key);

    if (!this.s3) {
      return {
        mode: 'local_sandbox' as const,
        r2Key,
        uploadUrl: null,
        publicUrl: '/products/placeholder-studio.svg',
        note: 'Configure S3_API, BUCKET_NAME, ACCESS_KEY_ID, SECRET_ACCESS_KEY for live Cloudflare R2 uploads.',
      };
    }

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: r2Key,
      ContentType: dto.contentType,
    });

    const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn: 300 });

    return {
      mode: 'cloudflare_r2' as const,
      r2Key,
      uploadUrl,
      publicUrl,
    };
  }

  async uploadFile(file: UploadedImagePayload, folder: 'products' | 'banners' = 'products') {
    if (!file || !file.buffer) {
      throw new BadRequestException('No image file received');
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(
        `Unsupported image format "${file.mimetype}". Allowed: JPEG, PNG, WebP, AVIF, SVG`,
      );
    }
    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException('Image file must be 10 MB or smaller');
    }

    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
    const r2Key = `${folder}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}-${safeName}`;

    if (!this.s3) {
      return {
        mode: 'local_sandbox' as const,
        r2Key,
        publicUrl: '/products/placeholder-studio.svg',
      };
    }

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: r2Key,
        Body: file.buffer,
        ContentType: file.mimetype,
      }),
    );

    return {
      mode: 'cloudflare_r2' as const,
      r2Key,
      publicUrl: this.buildPublicUrl(r2Key),
    };
  }

  async getAsset(key: string): Promise<{ stream: Readable; contentType: string }> {
    if (!key || (!key.startsWith('products/') && !key.startsWith('banners/'))) {
      throw new BadRequestException('Invalid asset key');
    }
    if (!this.s3) {
      throw new NotFoundException('R2 storage is not configured');
    }

    try {
      const result = await this.s3.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      if (!result.Body) {
        throw new NotFoundException('Asset not found');
      }
      return {
        stream: result.Body as Readable,
        contentType: result.ContentType || 'application/octet-stream',
      };
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      throw new NotFoundException('Asset not found in Cloudflare R2');
    }
  }
}
