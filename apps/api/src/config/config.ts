import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .default('false')
  .transform((v) => v === 'true' || v === '1');
const csv = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

/** Все переменные окружения, которые читает backend. Синхронизировано с .env.example (CI-проверка). */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(3000),
    METRICS_PORT: z.coerce.number().int().default(9100),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    APP_VERSION: z.string().default('dev'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL обязателен'),
    DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
    REDIS_URL: z.string().min(1, 'REDIS_URL обязателен'),
    BOT_TOKEN: z.string().regex(/^\d+:[\w-]+$/, 'BOT_TOKEN в формате <id>:<secret>'),
    BOT_USERNAME: z.string().min(1),
    MINIAPP_SHORT_NAME: z.string().min(1),
    MINIAPP_URL: z.url(),
    TELEGRAM_WEBHOOK_SECRET: z.string().regex(/^[A-Za-z0-9_-]{16,256}$/),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET не короче 32 символов'),
    ADMIN_TELEGRAM_IDS: csv.pipe(z.array(z.string().regex(/^\d+$/))),
    CORS_ORIGINS: csv,
    AUTH_DEV_MODE: bool,
    /** Еженедельная сверка отчётов с контрольными SQL (AN-09); включается на стейдже. */
    ANALYTICS_RECONCILE: bool,
    DEV_BOT_TOKEN: z.string().optional(),
    SENTRY_DSN: z.string().optional(),
    OPENAPI_PUBLIC: bool,
    TTS_PROVIDER: z.enum(['none', 'google']).default('none'),
    GOOGLE_TTS_API_KEY: z.string().optional(),
    /** Голоса закреплены в конфигурации (CNT-04): женский — для слов, мужской — для примеров. */
    TTS_VOICE_WORD: z.string().default('en-US-Neural2-F'),
    TTS_VOICE_EXAMPLE: z.string().default('en-US-Neural2-D'),
    TTS_RATE_PER_MIN: z.coerce.number().int().min(1).max(6000).default(300),
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().default('auto'),
    S3_BUCKET_MEDIA: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    CDN_BASE_URL: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.AUTH_DEV_MODE) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_DEV_MODE'],
        message: 'AUTH_DEV_MODE=true запрещён при NODE_ENV=production',
      });
    }
    if (env.AUTH_DEV_MODE && !env.DEV_BOT_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEV_BOT_TOKEN'],
        message: 'Нужен при AUTH_DEV_MODE=true',
      });
    }
    if (env.TTS_PROVIDER === 'google' && !env.GOOGLE_TTS_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_TTS_API_KEY'],
        message: 'Нужен при TTS_PROVIDER=google',
      });
    }
    if (env.TTS_PROVIDER !== 'none') {
      for (const key of [
        'S3_BUCKET_MEDIA',
        'S3_ACCESS_KEY_ID',
        'S3_SECRET_ACCESS_KEY',
        'CDN_BASE_URL',
      ] as const) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'Нужен для загрузки аудио TTS' });
      }
    }
  });

export type AppConfig = z.infer<typeof envSchema>;

export class ConfigError extends Error {}

/** Валидирует окружение при старте; при ошибке процесс не стартует и пишет, какой переменной не хватает. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.') || '(env)'}: ${i.message}`);
    throw new ConfigError(`Неверная конфигурация окружения:\n${lines.join('\n')}`);
  }
  return parsed.data;
}

export const APP_CONFIG = Symbol('APP_CONFIG');
