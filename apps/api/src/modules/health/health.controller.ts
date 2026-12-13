import { Controller, Get, Inject, Res } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Response } from 'express';
import { Public } from '../../common/auth';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { DB, type Db } from '../../infra/database';
import { REDIS, type Redis } from '../../infra/redis';

const CHECK_TIMEOUT_MS = 2000;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS).unref(),
    ),
  ]);
}

/** GET /health (BE-01): 200 при живых БД и Redis, иначе 503. Без авторизации. */
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  @Public()
  async check(@Res({ passthrough: true }) res: Response) {
    const [db, redis] = await Promise.all([
      withTimeout(this.db.execute(sql`SELECT 1`)).then(
        () => 'ok' as const,
        () => 'down' as const,
      ),
      withTimeout(this.redis.ping()).then(
        () => 'ok' as const,
        () => 'down' as const,
      ),
    ]);
    const ok = db === 'ok' && redis === 'ok';
    if (!ok) {
      res.status(503);
      return {
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Зависимость недоступна',
          details: { db, redis },
        },
      };
    }
    return { status: 'ok', db, redis, version: this.config.APP_VERSION };
  }
}
