/** Структурный логгер (JSON в stdout). Персональные данные в логи не пишем. */
type Level = 'debug' | 'info' | 'warn' | 'error';
export function createLogger(service: string) {
  const log = (level: Level, msg: string, meta?: Record<string, unknown>) =>
    process.stdout.write(JSON.stringify({ t: new Date().toISOString(), level, service, msg, ...meta }) + '\n');
  return {
    debug: (m: string, x?: Record<string, unknown>) => log('debug', m, x),
    info: (m: string, x?: Record<string, unknown>) => log('info', m, x),
    warn: (m: string, x?: Record<string, unknown>) => log('warn', m, x),
    error: (m: string, x?: Record<string, unknown>) => log('error', m, x),
  };
}
export type Logger = ReturnType<typeof createLogger>;
