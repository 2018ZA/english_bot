import pino, { type Logger } from 'pino';

/**
 * Поля, которые никогда не попадают в логи (ТЗ 10.1): initData, JWT, Telegram ID, IP, токены.
 * Логируем только внутренний user_id.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-telegram-bot-api-secret-token"]',
  'req.headers["x-forwarded-for"]',
  'req.headers["x-real-ip"]',
  'req.remoteAddress',
  'req.remotePort',
  '*.init_data',
  '*.initData',
  '*.access_token',
  '*.token',
  '*.telegram_id',
  '*.telegramId',
  '*.hash',
  '*.password',
];

export function createLogger(level: string, extra: Record<string, unknown> = {}): Logger {
  return pino({
    level,
    base: { service: 'english-bot-api', ...extra },
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
  });
}

export const LOGGER = Symbol('LOGGER');
export type { Logger };
