import http from 'node:http';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/** Метрики Prometheus (INF-04). Отдаются на отдельном порту, наружу не публикуются. */
export class Metrics {
  readonly registry = new Registry();
  readonly httpDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Длительность HTTP-запросов',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 2, 5],
    registers: [this.registry],
  });
  readonly httpErrors = new Counter({
    name: 'http_errors_total',
    help: 'Ответы с кодом 5xx',
    labelNames: ['route'] as const,
    registers: [this.registry],
  });
  readonly jobRuns = new Counter({
    name: 'job_runs_total',
    help: 'Запуски фоновых задач',
    labelNames: ['job', 'result'] as const,
    registers: [this.registry],
  });
  readonly rateLimited = new Counter({
    name: 'rate_limited_total',
    help: 'Запросы, отклонённые лимитом',
    labelNames: ['bucket'] as const,
    registers: [this.registry],
  });

  readonly ttsCharacters = new Counter({
    name: 'tts_characters_total',
    help: 'Символы, отправленные в TTS (CNT-04)',
    labelNames: ['voice'] as const,
    registers: [this.registry],
  });
  readonly jobDuration = new Histogram({
    name: 'job_duration_seconds',
    help: 'Длительность фоновых задач',
    labelNames: ['job'] as const,
    buckets: [0.1, 0.5, 1, 5, 15, 60, 300],
    registers: [this.registry],
  });

  constructor(withDefaults = true) {
    if (withDefaults) collectDefaultMetrics({ register: this.registry });
  }

  /**
   * Длина очередей BullMQ по состояниям (INF-04): считается при каждом опросе Prometheus.
   * `failed` — упавшие после всех повторов задачи, на них настроен алерт.
   */
  trackQueues(queues: QueueLike[]): void {
    new Gauge({
      name: 'bullmq_queue_jobs',
      help: 'Задачи в очередях BullMQ по состояниям',
      labelNames: ['queue', 'state'] as const,
      registers: [this.registry],
      async collect() {
        this.reset();
        for (const queue of queues) {
          const counts = await queue.getJobCounts(...QUEUE_STATES);
          for (const state of QUEUE_STATES) {
            this.set({ queue: queue.name, state }, counts[state] ?? 0);
          }
        }
      },
    });
  }

  /**
   * Состояние фоновых задач из job_state (INF-04, AN-09): время последнего успеха и итог сверки.
   * Читается из БД при опросе, поэтому переживает перезапуск worker. Метрики сверки
   * публикуются, только если она включена: иначе старая запись дала бы алерт о давности.
   */
  trackJobState(db: QueryLike, opts: { reconcile: boolean }): void {
    new Gauge({
      name: 'job_last_success_timestamp_seconds',
      help: 'Время последнего успешного выполнения фоновой задачи',
      // Не «job»: эта метка занята целью Prometheus и была бы переименована в exported_job.
      labelNames: ['job_name'] as const,
      registers: [this.registry],
      async collect() {
        const { rows } = await db.query<{ name: string; at: number }>(
          'SELECT name, EXTRACT(EPOCH FROM last_success_at)::float8 AS at FROM job_state',
        );
        this.reset();
        for (const r of rows) {
          if (r.name === 'analytics_reconcile' && !opts.reconcile) continue;
          this.set({ job_name: r.name }, Number(r.at));
        }
      },
    });
    if (!opts.reconcile) return;
    new Gauge({
      name: 'analytics_reconciliation_failed_checks',
      help: 'Расхождения отчётов с контрольными SQL на последней сверке (AN-09)',
      registers: [this.registry],
      async collect() {
        const { rows } = await db.query<{ failed: string | null }>(
          "SELECT details->>'failed' AS failed FROM job_state WHERE name = 'analytics_reconcile'",
        );
        this.set(Number(rows[0]?.failed ?? 0));
      },
    });
  }
}

export interface QueryLike {
  query<R extends Record<string, unknown>>(sql: string): Promise<{ rows: R[] }>;
}

export const QUEUE_STATES = ['waiting', 'active', 'delayed', 'failed', 'completed'] as const;

export interface QueueLike {
  name: string;
  getJobCounts(...states: string[]): Promise<Record<string, number>>;
}

/** Метрики Prometheus на отдельном порту, наружу не публикуются (INF-04). */
export function startMetricsServer(metrics: Metrics, port: number): http.Server {
  return http
    .createServer((req, res) => {
      if (req.url !== '/metrics') {
        res.writeHead(404).end();
        return;
      }
      metrics.registry
        .metrics()
        .then((body) =>
          res.writeHead(200, { 'Content-Type': metrics.registry.contentType }).end(body),
        )
        .catch(() => res.writeHead(500).end());
    })
    .listen(port);
}
