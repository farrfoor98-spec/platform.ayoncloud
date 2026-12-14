/** Хранилище файлов (change add-support-tickets, design, решение 8). Ключ — относительный путь вида tickets/<uuid>. */
export interface FileStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Удаление отсутствующего файла — не ошибка. */
  delete(key: string): Promise<void>;
}

/** Ключ: латиница, цифры, дефис, подчёркивание, точка и слэш; без «..», без ведущего слэша. */
export function assertStorageKey(key: string): void {
  if (!/^[A-Za-z0-9_-][A-Za-z0-9_./-]{0,255}$/.test(key) || key.split('/').some((p) => p === '..' || p === '.' || p === '')) {
    throw new Error(`storage: bad key ${JSON.stringify(key)}`);
  }
}
