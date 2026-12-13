import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { signInitData } from '../../src/domain/init-data';

/**
 * Окружение интеграционных тестов: отдельная БД english_bot_test и Redis db 15.
 * Переменные задаются до создания приложения — конфиг читается при старте модуля.
 */
export const TEST_ENV = {
  NODE_ENV: 'test',
  LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? 'silent',
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ?? 'postgres://app:app@localhost:5432/english_bot_test',
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15',
  BOT_TOKEN: '123456789:TEST_token_for_integration_tests_only',
  BOT_USERNAME: 'english_test_bot',
  MINIAPP_SHORT_NAME: 'app',
  MINIAPP_URL: 'https://miniapp.example.test',
  TELEGRAM_WEBHOOK_SECRET: 'test_webhook_secret_123',
  JWT_SECRET: 'test-jwt-secret-that-is-long-enough-123456',
  ADMIN_TELEGRAM_IDS: '900001',
  CORS_ORIGINS: 'https://miniapp.example.test',
};
Object.assign(process.env, TEST_ENV);

export const ADMIN_TG_ID = 900001;
export const API = '/api/v1';

/** Пересоздаёт схему, применяет миграции, загружает контент и очищает Redis. */
export async function resetDatabase(): Promise<void> {
  const { MIGRATIONS_DIR, migrateUp } = await import('../../src/db/migrator');
  const { importDirectory, DEFAULT_CONTENT_DIR } = await import('../../src/scripts/import-content');
  const pool = new Pool({ connectionString: TEST_ENV.DATABASE_URL, max: 2 });
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrateUp(pool, MIGRATIONS_DIR);
  } finally {
    await pool.end();
  }
  const ok = await importDirectory(
    TEST_ENV.DATABASE_URL,
    { dir: DEFAULT_CONTENT_DIR, apply: true },
    () => undefined,
  );
  if (!ok) throw new Error('Контент не импортирован');
  const redis = new Redis(TEST_ENV.REDIS_URL);
  await redis.flushdb();
  await redis.quit();
}

export interface TestContext {
  app: NestExpressApplication;
  http: ReturnType<typeof request>;
  pool: Pool;
  redis: Redis;
  close(): Promise<void>;
}

export async function createTestContext(): Promise<TestContext> {
  await resetDatabase();
  const { createApp } = await import('../../src/main');
  const app = await createApp();
  await app.init();
  const pool = new Pool({ connectionString: TEST_ENV.DATABASE_URL, max: 4 });
  const redis = new Redis(TEST_ENV.REDIS_URL);
  return {
    app,
    http: request(app.getHttpServer()),
    pool,
    redis,
    async close() {
      await app.close();
      await pool.end();
      await redis.quit();
    },
  };
}

export function initData(
  tgId: number,
  extra: Record<string, string> = {},
  authDate = Math.floor(Date.now() / 1000),
): string {
  return signInitData(
    {
      user: JSON.stringify({ id: tgId, first_name: 'Test', language_code: 'ru' }),
      auth_date: String(authDate),
      ...extra,
    },
    TEST_ENV.BOT_TOKEN,
  );
}

export interface LoggedIn {
  token: string;
  userId: number;
  appSessionId: string;
  body: Record<string, unknown> & { user: Record<string, unknown>; is_new: boolean };
}

export async function login(
  ctx: TestContext,
  tgId: number,
  extra: Record<string, string> = {},
): Promise<LoggedIn> {
  const appSessionId = randomUUID();
  const res = await ctx.http
    .post(`${API}/auth`)
    .set('Authorization', `tma ${initData(tgId, extra)}`)
    .send({ app_session_id: appSessionId, platform: 'ios' });
  if (res.status !== 200) throw new Error(`auth ${res.status}: ${JSON.stringify(res.body)}`);
  return { token: res.body.access_token, userId: res.body.user.id, appSessionId, body: res.body };
}

/** Пользователь, прошедший онбординг с выбранным уровнем. */
export async function onboardedUser(
  ctx: TestContext,
  tgId: number,
  level = 'A1',
  dailyGoal = 10,
): Promise<LoggedIn> {
  const u = await login(ctx, tgId);
  const res = await ctx.http
    .post(`${API}/me/onboarding`)
    .set('Authorization', `Bearer ${u.token}`)
    .send({ skipped: false, goal: 'travel', level, daily_goal_min: dailyGoal });
  if (res.status !== 200) throw new Error(`onboarding ${res.status}: ${JSON.stringify(res.body)}`);
  return u;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Правильный ответ задания берётся прямо из БД. */
export async function correctAnswer(pool: Pool, itemId: number): Promise<string> {
  const { rows } = await pool.query<{ a: string[] }>(
    'SELECT correct_answers AS a FROM attempt_items WHERE id = $1',
    [itemId],
  );
  const answer = rows[0]?.a[0];
  if (answer === undefined) throw new Error(`нет ответа для ${itemId}`);
  return answer;
}

/** Админ из ADMIN_TELEGRAM_IDS: сначала открывает Mini App (запись users), затем входит через виджет. */
export async function adminToken(ctx: TestContext): Promise<string> {
  await login(ctx, ADMIN_TG_ID);
  const { signLoginWidget } = await import('../../src/domain/login-widget');
  const fields = signLoginWidget(
    { id: ADMIN_TG_ID, first_name: 'Admin', auth_date: Math.floor(Date.now() / 1000) },
    TEST_ENV.BOT_TOKEN,
  );
  const res = await ctx.http.post(`${API}/admin/auth/telegram-login`).send(fields);
  if (res.status !== 200) throw new Error(`admin login ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body.access_token as string;
}
