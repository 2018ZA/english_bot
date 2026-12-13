import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  type PatchSettingsRequest,
  type Settings,
  settingsSchema,
} from '@english-bot/api-contract';
import { sql } from 'drizzle-orm';
import { settings as settingsTable } from '../../db/schema';
import { DB, type Db, type DbExecutor } from '../../infra/database';
import { LOGGER, type Logger } from '../../infra/logger';
import { REDIS, type Redis } from '../../infra/redis';

const CHANNEL = 'settings:invalidate';
const CACHE_TTL_MS = 30_000;

/**
 * Настройки из таблицы `settings` (ADM-06): меняются без релиза. Кеш в памяти процесса
 * сбрасывается во всех инстансах через Redis pub/sub; TTL — страховка от потерянного сообщения.
 */
@Injectable()
export class SettingsService implements OnModuleInit, OnModuleDestroy {
  private cache: { value: Settings; at: number } | null = null;
  private subscriber: Redis | null = null;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    this.subscriber = this.redis.duplicate();
    this.subscriber.on('message', () => {
      this.cache = null;
    });
    this.subscriber.on('error', (err) => this.logger.warn({ err }, 'settings subscriber error'));
    await this.subscriber.subscribe(CHANNEL);
  }

  async onModuleDestroy(): Promise<void> {
    await this.subscriber?.quit().catch(() => undefined);
  }

  async get(): Promise<Settings> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.value;
    const value = await this.load(this.db);
    this.cache = { value, at: Date.now() };
    return value;
  }

  async load(executor: DbExecutor): Promise<Settings> {
    const rows = await executor.select().from(settingsTable);
    const raw = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return settingsSchema.parse(raw);
  }

  /** Применяет частичное изменение; возвращает старые и новые значения изменённых ключей. */
  async patch(
    executor: DbExecutor,
    patch: PatchSettingsRequest,
  ): Promise<{ before: Partial<Settings>; after: Settings; changed: (keyof Settings)[] }> {
    const current = await this.load(executor);
    const next: Settings = settingsSchema.parse({
      ...current,
      ...patch,
      xp_rules: { ...current.xp_rules, ...patch.xp_rules },
      fsrs: { ...current.fsrs, ...patch.fsrs },
      features: { ...current.features, ...patch.features },
    });
    const changed = (Object.keys(next) as (keyof Settings)[]).filter(
      (k) => JSON.stringify(next[k]) !== JSON.stringify(current[k]),
    );
    const before: Partial<Settings> = {};
    for (const key of changed) {
      (before as Record<string, unknown>)[key] = current[key];
      await executor
        .insert(settingsTable)
        .values({ key, value: next[key] })
        .onConflictDoUpdate({
          target: settingsTable.key,
          set: { value: next[key], updatedAt: sql`now()` },
        });
    }
    return { before, after: next, changed };
  }

  async invalidate(): Promise<void> {
    this.cache = null;
    await this.redis.publish(CHANNEL, '1');
  }
}
