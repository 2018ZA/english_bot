import { Redis } from 'ioredis';

export const REDIS = Symbol('REDIS');

export function createRedis(url: string, opts: { lazyConnect?: boolean } = {}): Redis {
  return new Redis(url, {
    lazyConnect: opts.lazyConnect ?? false,
    // Запросы не копятся бесконечно при недоступном Redis: /health должен отвечать быстро.
    maxRetriesPerRequest: 2,
    enableOfflineQueue: true,
  });
}

export type { Redis };
