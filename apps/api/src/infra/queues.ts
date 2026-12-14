import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { APP_CONFIG, type AppConfig } from '../config/config';

/** Очередь фоновых задач worker (BE-01, AN-02, AN-03) и очередь озвучки (CNT-04). */
export const JOBS_QUEUE = 'jobs';
export const TTS_QUEUE = 'tts';

export const JOB_NAMES = [
  'aggregate_hourly',
  'aggregate_nightly',
  'churn_nightly',
  'churn_recompute',
  'leaderboard_top',
  'leaderboard_snapshot',
  'leaderboard_reconcile',
  'events_partitions',
  'expire_attempts',
  'analytics_reconcile',
] as const;
export type JobName = (typeof JOB_NAMES)[number];

export interface TtsJob {
  kind: 'word' | 'example';
  id: number;
  text: string;
  /** Импорт, по которому ведётся учёт озвучки (audio_pending → audio_done). */
  importId?: number;
}

export function redisConnection(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

export const safeJobId = (id: string): string => id.replace(/:/g, '-');

@Injectable()
export class Queues implements OnModuleDestroy {
  readonly jobs: Queue;
  readonly tts: Queue<TtsJob>;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const connection = redisConnection(config.REDIS_URL);
    const defaultJobOptions = {
      removeOnComplete: 1000,
      removeOnFail: 5000,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    };
    this.jobs = new Queue(JOBS_QUEUE, { connection, defaultJobOptions });
    this.tts = new Queue<TtsJob>(TTS_QUEUE, { connection, defaultJobOptions });
  }

  /**
   * Задача без дублей: одинаковый jobId не ставится повторно, пока предыдущая не завершена.
   * BullMQ запрещает «:» в собственных jobId — заменяем его на «-».
   */
  async enqueue(name: JobName, data: Record<string, unknown> = {}, jobId?: string): Promise<void> {
    await this.jobs.add(name, data, jobId ? { jobId: safeJobId(jobId) } : {});
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.jobs.close(), this.tts.close()]);
  }
}
