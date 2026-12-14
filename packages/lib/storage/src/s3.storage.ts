import { CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { assertStorageKey, type FileStorage } from './storage.types';

export interface S3StorageOptions { endpoint: string; accessKey: string; secretKey: string; bucket: string; region?: string }

/** S3-совместимое хранилище (MinIO на staging, внутри сети compose). Бакет создаётся при старте, если его нет. */
export class S3Storage implements FileStorage {
  private readonly s3: S3Client;
  private ready: Promise<void> | null = null;

  constructor(private readonly o: S3StorageOptions) {
    this.s3 = new S3Client({
      endpoint: o.endpoint, region: o.region ?? 'us-east-1', forcePathStyle: true,
      credentials: { accessKeyId: o.accessKey, secretAccessKey: o.secretKey },
    });
  }

  /** Создать бакет, если его нет. Вызывается при старте приложения и перед первой записью. */
  ensureBucket(): Promise<void> {
    this.ready ??= (async () => {
      try { await this.s3.send(new HeadBucketCommand({ Bucket: this.o.bucket })); }
      catch { await this.s3.send(new CreateBucketCommand({ Bucket: this.o.bucket })); }
    })().catch((e) => { this.ready = null; throw e; });
    return this.ready;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertStorageKey(key);
    await this.ensureBucket();
    await this.s3.send(new PutObjectCommand({ Bucket: this.o.bucket, Key: key, Body: body, ContentType: contentType }));
  }

  async get(key: string): Promise<Buffer> {
    assertStorageKey(key);
    const r = await this.s3.send(new GetObjectCommand({ Bucket: this.o.bucket, Key: key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }

  async delete(key: string): Promise<void> {
    assertStorageKey(key);
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.o.bucket, Key: key }));
  }
}
