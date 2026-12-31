import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuid } from 'uuid';

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'application/pdf',
]);

const MAX_BYTES = 25 * 1024 * 1024; // 25MB

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly s3Client: S3Client | null = null;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;
  private readonly localDir: string;

  constructor() {
    this.bucket = process.env.AWS_S3_BUCKET || '';
    this.publicBaseUrl = process.env.S3_PUBLIC_BASE_URL || '';
    this.localDir = path.resolve(process.env.LOCAL_UPLOADS_DIR || './uploads');

    if (this.bucket && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
      this.s3Client = new S3Client({
        region: process.env.AWS_REGION || 'ap-south-1',
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        },
      });
      this.logger.log(`Using AWS S3 bucket "${this.bucket}" for uploads`);
    } else {
      fs.mkdirSync(this.localDir, { recursive: true });
      this.logger.log(`AWS S3 not configured — storing uploads locally in ${this.localDir}`);
    }
  }

  async uploadFile(file: Express.Multer.File, folder: string): Promise<{ url: string; key: string; mimeType: string }> {
    if (!file) throw new BadRequestException('No file provided');
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new BadRequestException(`Unsupported file type: ${file.mimetype}`);
    }
    if (file.size > MAX_BYTES) {
      throw new BadRequestException('File size exceeds 25MB limit');
    }

    const safeExt = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    const key = `${folder.replace(/[^a-z0-9_-]/gi, '')}/${uuid()}${safeExt}`;

    if (this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        }),
      );
      const base = this.publicBaseUrl || `https://${this.bucket}.s3.${process.env.AWS_REGION || 'ap-south-1'}.amazonaws.com`;
      return { url: `${base}/${key}`, key, mimeType: file.mimetype };
    }

    const destPath = path.join(this.localDir, key);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, file.buffer);
    const apiBase = (process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 4000}`).replace(/\/$/, '');
    return { url: `${apiBase}/uploads/${key}`, key, mimeType: file.mimetype };
  }
}
