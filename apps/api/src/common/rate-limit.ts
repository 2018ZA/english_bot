import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHmac } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { suspiciousActivity } from '../db/schema';
import { DB, type Db } from '../infra/database';
import { Metrics } from '../infra/metrics';
import { REDIS, type Redis } from '../infra/redis';
import { AppError } from './app-error';
import type { AuthedRequest } from './auth';

/** Лимиты (BE-16): скользящее окно 60 с. */
export const RATE_LIMITS = {
  answers: { limit: 60, windowMs: 60_000 },
  default: { limit: 300, windowMs: 60_000 },
  auth: { limit: 20, windowMs: 60_000 },
} as const;
export type RateBucket = keyof typeof RATE_LIMITS;

/** Нарушений лимита за окно, после которых пишется suspicious_activity (BE-16). */
export const VIOLATIONS_THRESHOLD = 3;
const VIOLATIONS_WINDOW_S = 600;

const RATE_KEY = 'rate:bucket';
export const RateLimit = (bucket: RateBucket) => SetMetadata(RATE_KEY, bucket);
export const SkipRateLimit = () => SetMetadata(RATE_KEY, 'skip');

// Атомарное скользящее окно на sorted set: удалить старые, посчитать, добавить.
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry = window
  if oldest[2] then retry = tonumber(oldest[2]) + window - now end
  return {0, retry}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, 0}
`;

@Injectable()
export class RateLimiter {
  private seq = 0;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly metrics: Metrics,
  ) {}

  /** Ключ для /auth: HMAC Telegram ID, сам ID в Redis не попадает (BE-16). */
  telegramKey(telegramId: number): string {
    return createHmac('sha256', this.config.JWT_SECRET)
      .update(`tg:${telegramId}`)
      .digest('hex')
      .slice(0, 32);
  }

  /** Бросает 429 RATE_LIMITED с Retry-After при превышении. */
  async consume(
    bucket: RateBucket,
    subject: string,
    userId: number | null,
    now = Date.now(),
  ): Promise<void> {
    const { limit, windowMs } = RATE_LIMITS[bucket];
    const member = `${now}-${process.pid}-${this.seq++}`;
    const [allowed, retryMs] = (await this.redis.eval(
      SLIDING_WINDOW_LUA,
      1,
      `rl:${bucket}:${subject}`,
      now,
      windowMs,
      limit,
      member,
    )) as [number, number];
    if (allowed === 1) return;

    this.metrics.rateLimited.inc({ bucket });
    const retryAfter = Math.max(1, Math.ceil(retryMs / 1000));
    if (userId !== null) await this.recordViolation(userId, bucket);
    throw new AppError(
      'RATE_LIMITED',
      `Слишком много запросов, попробуйте через ${retryAfter} с`,
      { retry_after_s: retryAfter },
      429,
      { 'Retry-After': String(retryAfter) },
    );
  }

  private async recordViolation(userId: number, bucket: RateBucket): Promise<void> {
    const key = `rl:violations:${userId}`;
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, VIOLATIONS_WINDOW_S);
    if (count === VIOLATIONS_THRESHOLD) {
      await this.db.insert(suspiciousActivity).values({
        userId,
        type: 'rate_limited',
        details: { bucket, violations: count, window_s: VIOLATIONS_WINDOW_S },
      });
    }
  }
}

/** Guard лимитов для авторизованных маршрутов; выполняется после AuthGuard. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimiter,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!req.user) return true; // публичные маршруты лимитируются отдельно (например, /auth)
    const bucket = this.reflector.getAllAndOverride<RateBucket | 'skip' | undefined>(RATE_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (bucket === 'skip') return true;
    const b = bucket ?? 'default';
    await this.limiter.consume(b, String(req.user.id), req.user.id);
    return true;
  }
}
