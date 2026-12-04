// Имена файлов и папок — только ASCII (защита от кириллической «с» в путях).
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const bad = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    if (['node_modules', '.git', 'dist', '.next', '.turbo'].includes(f)) continue;
    const p = join(dir, f);
    if (/[^\x20-\x7E]/.test(f)) bad.push(p);
    if (statSync(p).isDirectory()) walk(p);
  }
})('.');
if (bad.length) { console.error('Не-ASCII символы в путях:\n- ' + bad.join('\n- ')); process.exit(1); }
console.log('Пути в порядке.');
