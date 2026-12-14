import { DiskStorage } from './disk.storage';
import { S3Storage } from './s3.storage';
import type { FileStorage } from './storage.types';

/** Выбор хранилища по STORAGE_PROVIDER: disk (по умолчанию, папка STORAGE_DIR) или s3 (S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET). */
export function storageFromEnv(env: NodeJS.ProcessEnv = process.env): FileStorage {
  const provider = env.STORAGE_PROVIDER ?? 'disk';
  if (provider === 'disk') return new DiskStorage(env.STORAGE_DIR ?? './.storage');
  if (provider === 's3') {
    const need = (k: string) => { const v = env[k]; if (!v) throw new Error(`storage: ${k} is required for STORAGE_PROVIDER=s3`); return v; };
    return new S3Storage({ endpoint: need('S3_ENDPOINT'), accessKey: need('S3_ACCESS_KEY'), secretKey: need('S3_SECRET_KEY'), bucket: env.S3_BUCKET ?? 'ticket-attachments' });
  }
  throw new Error(`storage: unknown STORAGE_PROVIDER ${provider}`);
}
