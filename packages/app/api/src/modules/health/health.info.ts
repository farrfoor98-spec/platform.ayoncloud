import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let cached: string | undefined;
/** Версия из package.json приложения, которое запущено (api или диспетчер): cwd не важен. */
export function appVersion(pkgDir = join(__dirname, '..', '..', '..')): string {
  cached ??= (JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')) as { version: string }).version;
  return cached;
}
