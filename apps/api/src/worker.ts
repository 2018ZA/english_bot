import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import * as Sentry from '@sentry/node';
import { type Job, Worker } from 'bullmq';
import type { Pool } from 'pg';
import { type AppConfig, ConfigError, loadConfig } from './config/config';
import { CoreModule } from './core.module';
import { DB, DB_POOL, type Db } from './infra/database';
import { InfraModule } from './infra/infra.module';
import { LOGGER, type Logger } from './infra/logger';
import { Metrics, startMetricsServer } from './infra/metrics';
import {
  JOBS_QUEUE,
  type JobName,
  JOB_NAMES,
  Queues,
  TTS_QUEUE,
  type TtsJob,
  redisConnection,
} from './infra/queues';
import { AnalyticsService } from './modules/admin/analytics.service';
import { LeaderboardService } from './modules/leaderboard/leaderboard.service';
import { SettingsService } from './modules/settings/settings.service';
import { installShutdown } from './infra/shutdown';
import { JobRunner, schedule } from './worker/jobs';
import { createTtsProcessor } from './worker/tts';

@Module({ imports: [InfraModule, CoreModule], providers: [AnalyticsService] })
class WorkerModule {}

/** Регистрирует повторяющиеся задачи; повторный вызов обновляет расписание (например, при смене пояса). */
export async function upsertSchedules(
  queues: Queues,
  reportTz: string,
  opts: { reconcile?: boolean } = {},
): Promise<void> {
  const entries = schedule(reportTz, opts);
  // Выключенная задача снимается с расписания, если была включена раньше.
  if (!entries.some((e) => e.name === 'analytics_reconcile')) {
    await queues.jobs.removeJobScheduler('analytics_reconcile');
  }
  for (const entry of entries) {
    await queues.jobs.upsertJobScheduler(
      entry.id ?? entry.name,
      { pattern: entry.pattern, tz: entry.tz },
      { name: entry.name, data: entry.data ?? {} },
    );
  }
}

async function bootstrap(): Promise<void> {
  let config: AppConfig;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
  if (config.SENTRY_DSN) {
    Sentry.init({
      dsn: config.SENTRY_DSN,
      environment: config.NODE_ENV,
      release: config.APP_VERSION,
      sendDefaultPii: false,
    });
  }

  const app = await NestFactory.createApplicationContext(WorkerModule, {
    logger: ['error', 'warn'],
  });
  const logger = app.get<Logger>(LOGGER).child({ component: 'worker' });
  const pool = app.get<Pool>(DB_POOL);
  const db = app.get<Db>(DB);
  const metrics = app.get(Metrics);
  const settings = app.get(SettingsService);
  const queues = app.get(Queues);
  const runner = new JobRunner(
    pool,
    db,
    settings,
    app.get(LeaderboardService),
    metrics,
    logger,
    app.get(AnalyticsService),
  );
  const scheduleOpts = { reconcile: config.ANALYTICS_RECONCILE };
  const tts = createTtsProcessor(pool, config, metrics);
  const connection = redisConnection(config.REDIS_URL);

  let currentTz = (await settings.get()).report_timezone;
  await upsertSchedules(queues, currentTz, scheduleOpts);
  // Партиции и агрегаты — сразу при старте, не дожидаясь расписания.
  await queues.enqueue('events_partitions', {}, `events_partitions:start:${Date.now()}`);

  const jobsWorker = new Worker(
    JOBS_QUEUE,
    async (job: Job) => {
      if (!(JOB_NAMES as readonly string[]).includes(job.name))
        throw new Error(`Неизвестная задача ${job.name}`);
      const result = await runner.run(job.name as JobName, job.data as Record<string, unknown>);
      // Смена пояса отчёта меняет время ночных задач: перерегистрируем расписание.
      if (job.name === 'churn_recompute') {
        const tz = (await settings.load(db)).report_timezone;
        if (tz !== currentTz) {
          currentTz = tz;
          await upsertSchedules(queues, tz, scheduleOpts);
        }
      }
      return result;
    },
    { connection, concurrency: 1 },
  );

  const ttsWorker = new Worker<TtsJob>(TTS_QUEUE, async (job) => tts.process(job.data), {
    connection,
    concurrency: 4,
    limiter: { max: config.TTS_RATE_PER_MIN, duration: 60_000 },
  });
  ttsWorker.on(
    'completed',
    (job) => void tts.settle(job.data, null).catch((err) => logger.error({ err }, 'tts settle')),
  );
  ttsWorker.on('failed', (job, err) => {
    if (!job) return;
    const final = job.attemptsMade >= (job.opts.attempts ?? 1);
    logger.warn(
      { kind: job.data.kind, id: job.data.id, attempt: job.attemptsMade, err: err.message },
      'tts failed',
    );
    if (final)
      void tts
        .settle(job.data, err.message.slice(0, 200))
        .catch((e) => logger.error({ err: e }, 'tts settle'));
  });
  jobsWorker.on('failed', (job, err) => {
    Sentry.captureException(err, { tags: { job: job?.name } });
  });

  metrics.trackQueues([queues.jobs, queues.tts]);
  metrics.trackJobState(pool, { reconcile: config.ANALYTICS_RECONCILE });
  const metricsServer = startMetricsServer(metrics, config.METRICS_PORT);
  logger.info({ tz: currentTz, tts: config.TTS_PROVIDER }, 'worker запущен');

  // Сначала воркеры BullMQ дорабатывают текущие задачи, и только потом закрываются БД и Redis.
  installShutdown({
    logger,
    steps: [
      { name: 'bullmq', run: () => Promise.all([jobsWorker.close(), ttsWorker.close()]) },
      { name: 'metrics', run: () => new Promise((resolve) => metricsServer.close(resolve)) },
      { name: 'app', run: () => app.close() },
      { name: 'sentry', run: () => Sentry.close(2000) },
    ],
  });
}

if (require.main === module) {
  void bootstrap();
}
