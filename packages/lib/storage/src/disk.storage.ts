import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { assertStorageKey, type FileStorage } from './storage.types';

/** Файлы на диске в папке STORAGE_DIR — для локальной разработки и тестов. */
export class DiskStorage implements FileStorage {
  private readonly root: string;
  constructor(dir: string) { this.root = resolve(dir); }

  private path(key: string): string {
    assertStorageKey(key);
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error(`storage: key outside storage dir ${JSON.stringify(key)}`);
    return p;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
  }

  async get(key: string): Promise<Buffer> { return readFile(this.path(key)); }

  async delete(key: string): Promise<void> { await rm(this.path(key), { force: true }); }
}
