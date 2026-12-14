/** Хранилище файлов: интерфейс FileStorage, диск для разработки, S3/MinIO для staging и продакшена. */
export * from './storage.types';
export * from './disk.storage';
export * from './s3.storage';
export * from './storage.factory';
