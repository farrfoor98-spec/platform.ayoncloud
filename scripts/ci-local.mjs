// Проверка коммита на машине разработчика (Windows или Linux) — spec delivery «Local CI check».
// Запуск: pnpm ci:local            — проверка и статус ci/local в GitHub
//         pnpm ci:local --no-status — только проверка, без статуса (для отладки)
// Порядок шагов и причины — openspec/changes/add-ci-deploy/design.md, решения 1–2.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TIMEOUT_MS = 15 * 60 * 1000;
const CONTEXT = 'ci/local';
const COMPOSE = ['compose', '-p', 'ayon-ci', '-f', 'infra/ci/compose.yml'];
const CI_DB = 'postgres://ayon:ayon@localhost:55432/ayon';
const CI_REDIS = 'redis://localhost:56379';
const withStatus = !process.argv.includes('--no-status');

// На Windows pnpm — это pnpm.cmd, его запускаем через оболочку; git, gh, docker, gitleaks — без неё,
// чтобы пробелы и кириллица в аргументах доходили как есть.
const needsShell = (cmd) => process.platform === 'win32' && cmd === 'pnpm';

/** Синхронный вызов с захватом вывода — для коротких команд git/gh. */
function capture(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell: needsShell(cmd) });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

function stop(text) {
  console.error(`\n✗ ${text}`);
  process.exit(1);
}

let current = null; // запущенный шаг, чтобы оборвать его по тайм-ауту
/** Шаг проверки: команда с выводом в терминал; при ошибке — исключение с названием шага. */
function step(name, cmd, args, env = {}) {
  console.log(`\n▶ ${name}`);
  return new Promise((resolve, reject) => {
    const opts = { stdio: 'inherit', env: { ...process.env, ...env } };
    // args === null — cmd целиком строка оболочки (части скрипта pnpm check).
    current = args === null ? spawn(cmd, { ...opts, shell: true }) : spawn(cmd, args, { ...opts, shell: needsShell(cmd) });
    current.on('error', (e) => reject(Object.assign(new Error(e.message), { step: name })));
    current.on('exit', (code) => {
      current = null;
      code === 0 ? resolve() : reject(Object.assign(new Error(`код выхода ${code}`), { step: name }));
    });
  });
}

function setStatus(sha, state, description) {
  if (!withStatus) return;
  const r = capture('gh', ['api', '-X', 'POST', `repos/{owner}/{repo}/statuses/${sha}`,
    '-f', `state=${state}`, '-f', `context=${CONTEXT}`, '-f', `description=${description.slice(0, 140)}`]);
  if (!r.ok) console.error(`Не удалось записать статус ${CONTEXT}: ${r.err || r.out}`);
}

// 1. Проверяем только закоммиченный и отправленный коммит.
if (capture('git', ['status', '--porcelain']).out !== '') {
  stop('Проверка идёт только по отправленному коммиту: закоммитьте и сделайте push');
}
capture('git', ['fetch', '--quiet', 'origin']);
const sha = capture('git', ['rev-parse', 'HEAD']).out;
if (capture('git', ['branch', '-r', '--contains', sha]).out === '') {
  stop('Проверка идёт только по отправленному коммиту: закоммитьте и сделайте push');
}

// 2. Нужные инструменты — до начала, чтобы не ждать сборку зря.
for (const [tool, args, hint] of [
  ['docker', ['version'], 'запустите Docker Desktop'],
  ['gitleaks', ['version'], 'установите: winget install Gitleaks.Gitleaks'],
  ...(withStatus ? [['gh', ['auth', 'status'], 'установите gh (winget install GitHub.cli) и выполните gh auth login']] : []),
]) {
  if (!capture(tool, args).ok) stop(`${tool} недоступен — ${hint}`);
}

// Коммиты ветки относительно main; для самого main — последний коммит.
const base = capture('git', ['merge-base', 'HEAD', 'origin/main']).out;
const range = base && base !== sha ? `${base}..${sha}` : `${sha}~1..${sha}`;

const timer = setTimeout(() => {
  current?.kill();
  capture('docker', [...COMPOSE, 'down', '-v', '--remove-orphans']);
  setStatus(sha, 'failure', 'тайм-аут 15 минут');
  stop('Проверка не уложилась в 15 минут');
}, TIMEOUT_MS);

const started = Date.now();
console.log(`Проверка ${sha.slice(0, 7)} (${range})`);
setStatus(sha, 'pending', 'проверка идёт');
try {
  await step('Установка зависимостей', 'pnpm', ['install', '--frozen-lockfile']);
  await step('Сборка', 'pnpm', ['build']);
  await step('Поиск секретов', 'gitleaks', ['git', '--redact', '--no-banner', `--log-opts=${range}`, '.']);
  // pnpm check по частям — чтобы в статусе было видно, какая часть упала (например, openspec validate).
  const check = JSON.parse(readFileSync('package.json', 'utf8')).scripts.check;
  for (const part of check.split('&&').map((p) => p.trim())) {
    await step(`pnpm check: ${part.replace(/^pnpm (run )?/, '')}`, part, null);
  }
  try {
    await step('Postgres и Redis для тестов', 'docker', [...COMPOSE, 'up', '-d', '--wait']);
    const env = { DATABASE_URL: CI_DB, REDIS_URL: CI_REDIS };
    await step('Миграции на пустую базу', 'pnpm', ['db:migrate'], env);
    await step('E2E-тесты API', 'pnpm', ['--filter', '@ayon/api', 'test:e2e'], env);
  } finally {
    capture('docker', [...COMPOSE, 'down', '-v', '--remove-orphans']);
  }
} catch (e) {
  clearTimeout(timer);
  setStatus(sha, 'failure', `${e.step}: ${e.message}`);
  stop(`Шаг «${e.step}» не прошёл (${e.message}). Статус ${CONTEXT}: failure`);
}
clearTimeout(timer);
const minutes = ((Date.now() - started) / 60000).toFixed(1);
setStatus(sha, 'success', `проверка прошла за ${minutes} мин`);
console.log(`\n✓ ${sha.slice(0, 7)} проверен за ${minutes} мин${withStatus ? `, статус ${CONTEXT}: success` : ''}`);
