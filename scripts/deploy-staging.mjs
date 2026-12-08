// Выкладка последнего коммита main на staging — spec delivery «Staging deploy».
// Запуск: pnpm deploy:staging. Настройки — %USERPROFILE%\.ayon\staging.json (README, «Проверка и выкладка»).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

function capture(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? r.error?.message ?? '').trim() };
}
function stop(text) {
  console.error(`✗ ${text}`);
  process.exit(1);
}

const cfgPath = join(homedir(), '.ayon', 'staging.json');
if (!existsSync(cfgPath)) stop(`Нет ${cfgPath}: укажите {"host": "deploy@<сервер>", "identityFile": "<путь к ключу>"}`);
const { host, identityFile } = JSON.parse(readFileSync(cfgPath, 'utf8'));
if (!host) stop(`В ${cfgPath} не указан host`);

if (!capture('git', ['fetch', '--quiet', 'origin', 'main']).ok) stop('Не удалось получить origin/main');
const sha = capture('git', ['rev-parse', 'origin/main']).out;
const short = sha.slice(0, 7);

// Выкатываем только коммит с успешной проверкой ci/local.
const status = capture('gh', ['api', `repos/{owner}/{repo}/commits/${sha}/status`, '--jq', '.statuses[] | select(.context == "ci/local") | .state']);
if (!status.ok) stop(`Не удалось прочитать статус ${short}: ${status.err} (нужен gh auth login)`);
if (status.out.split('\n')[0] !== 'success') stop(`${short} не прошёл проверку ci/local — выкладка отменена`);

console.log(`Выкладка ${short} на ${host}`);
const args = [...(identityFile ? ['-i', identityFile] : []), '-o', 'BatchMode=yes', host, `deploy ${sha}`];
const ssh = spawn('ssh', args, { stdio: 'inherit' });
ssh.on('error', (e) => stop(`ssh не запустился: ${e.message}`));
ssh.on('exit', (code) => process.exit(code ?? 1));
