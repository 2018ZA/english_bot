import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Pool } from 'pg';
import { APP_CONFIG, type AppConfig, loadConfig } from '../config/config';
import { DB, DB_POOL, createDb, createPool } from './database';
import { LOGGER, createLogger } from './logger';
import { Metrics } from './metrics';
import { REDIS, type Redis, createRedis } from './redis';

/** Общая инфраструктура: конфиг, логгер, PostgreSQL, Redis, метрики. */
@Global()
@Module({
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig() },
    {
      provide: LOGGER,
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) => createLogger(c.LOG_LEVEL, { version: c.APP_VERSION }),
    },
    {
      provide: DB_POOL,
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) => createPool(c.DATABASE_URL, c.DATABASE_POOL_SIZE),
    },
    { provide: DB, inject: [DB_POOL], useFactory: createDb },
    {
      provide: REDIS,
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) => createRedis(c.REDIS_URL),
    },
    { provide: Metrics, useFactory: () => new Metrics(process.env.NODE_ENV !== 'test') },
  ],
  exports: [APP_CONFIG, LOGGER, DB_POOL, DB, REDIS, Metrics],
})
export class InfraModule implements OnApplicationShutdown {
  constructor(
    @Inject(DB_POOL) private readonly pool: Pool,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([this.pool.end(), this.redis.quit()]);
  }
}
