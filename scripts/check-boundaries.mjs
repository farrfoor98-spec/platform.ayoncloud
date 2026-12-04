// Проверяет границы слоёв по package.json и запрещённые обращения к зашифрованным полям.
// Правила описаны в ARCHITECTURE.md §3. Запуск: pnpm check:boundaries
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = 'packages';
const layers = ['app', 'core', 'provider', 'lib', 'task'];
const pkgs = new Map(); // name -> { layer, dir, deps }
for (const layer of layers) {
  for (const d of readdirSync(join(root, layer))) {
    const pj = join(root, layer, d, 'package.json');
    if (!existsSync(pj)) continue;
    const j = JSON.parse(readFileSync(pj, 'utf8'));
    pkgs.set(j.name, { layer, dir: join(root, layer, d), name: j.name, deps: Object.keys({ ...j.dependencies, ...j.devDependencies }) });
  }
}

const allowed = {
  lib: ['lib'],
  core: ['core', 'lib'],
  provider: ['core', 'lib'],
  task: ['core', 'lib'],
  app: ['core', 'lib', 'provider'],
};
// Узкие исключения — каждое с причиной.
const extra = {
  '@ayon/provisioning-dispatcher': ['@ayon/api'],   // запускает сервисы API вне HTTP
  '@ayon/notification-dispatcher': ['@ayon/api'],
};
// Провайдеры не ходят в базу: только порты из domain и типы.
const forbiddenForProviders = ['@ayon/db', '@ayon/repository', '@ayon/schema'];
// UI-кит — только для Next-приложений: серверный код и задачи не тянут React.
const uiOnlyFor = ['@ayon/web', '@ayon/admin'];
// Сам кит не ходит в базу и API: только типы и словарь.
const uiMayUse = ['@ayon/types', '@ayon/dictionary'];

const errors = [];
for (const p of pkgs.values()) {
  for (const dep of p.deps) {
    const target = pkgs.get(dep);
    if (!target) continue; // внешний пакет
    const ok = allowed[p.layer].includes(target.layer) || (extra[p.name] ?? []).includes(dep);
    if (!ok) errors.push(`${p.name} (${p.layer}) → ${dep} (${target.layer}) запрещено`);
    if (p.layer === 'provider' && forbiddenForProviders.includes(dep)) errors.push(`${p.name}: провайдер не должен зависеть от ${dep}`);
    if (dep === '@ayon/ui' && !uiOnlyFor.includes(p.name)) errors.push(`${p.name}: @ayon/ui подключают только web и admin`);
    if (p.name === '@ayon/ui' && !uiMayUse.includes(dep)) errors.push(`@ayon/ui не должен зависеть от ${dep}`);
  }
}

// Зашифрованные таблицы и поля — только через core/repository.
const encrypted = /\b(serviceCredentials|\w+Encrypted)\b/;
function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (['node_modules', 'dist', '.next'].includes(f)) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(f)) {
      const src = readFileSync(p, 'utf8');
      if (encrypted.test(src)) errors.push(`${p}: прямой доступ к зашифрованным полям — используйте @ayon/repository`);
    }
  }
}
for (const p of pkgs.values()) if (p.layer === 'app' || p.layer === 'provider' || p.layer === 'task') for (const s of ['src', 'app']) if (existsSync(join(p.dir, s))) walk(join(p.dir, s));

if (errors.length) { console.error('Нарушены границы слоёв:\n- ' + errors.join('\n- ')); process.exit(1); }
console.log(`Границы слоёв в порядке (${pkgs.size} пакетов).`);
