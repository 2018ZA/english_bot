import type { Logger } from 'pino';
import type { Pool } from 'pg';
import type { Db } from '../infra/database';
import type { JobName } from '../infra/queues';
import type { Metrics } from '../infra/metrics';
import { MOSCOW_TZ, addDays, localDate, startOfLocalDay } from '../domain/time';
import type { LeaderboardService } from '../modules/leaderboard/leaderboard.service';
import { PERIODS } from '../modules/leaderboard/leaderboard.service';
import type { SettingsService } from '../modules/settings/settings.service';
import { aggregateHourly, closeIdleSessions, markJobSuccess } from './aggregates';
import { syncLifecycle } from './lifecycle';
import { ensureEventPartitions, expireAttempts } from './maintenance';
import type { AnalyticsService } from '../modules/admin/analytics.service';
import { reconcile } from '../modules/admin/reconciliation';

/** Сколько расхождений сверки писать в журнал и job_state. */
const RECONCILE_SAMPLE = 20;

/** Расписание фоновых задач. Ночные — в поясе отчёта, снимки рейтинга — по Москве (BE-15). */
export interface ScheduleEntry {
  name: JobName;
  pattern: string;
  tz?: string;
  data?: Record<string, unknown>;
  id?: string;
}

export function schedule(reportTz: string, opts: { reconcile?: boolean } = {}): ScheduleEntry[] {
  return [
    { name: 'aggregate_hourly', pattern: '*/5 * * * *' },
    { name: 'expire_attempts', pattern: '*/15 * * * *' },
    { name: 'leaderboard_top', pattern: '* * * * *' },
    { name: 'aggregate_nightly', pattern: '0 3 * * *', tz: reportTz },
    { name: 'churn_nightly', pattern: '30 3 * * *', tz: reportTz },
    { name: 'leaderboard_reconcile', pattern: '15 4 * * *', tz: MOSCOW_TZ },
    {
      name: 'leaderboard_snapshot',
      id: 'leaderboard_snapshot_week',
      pattern: '1 0 * * 1',
      tz: MOSCOW_TZ,
      data: { period: 'week' },
    },
    {
      name: 'leaderboard_snapshot',
      id: 'leaderboard_snapshot_month',
      pattern: '1 0 1 * *',
      tz: MOSCOW_TZ,
      data: { period: 'month' },
    },
    { name: 'events_partitions', pattern: '0 2 20 * *' },
    // Сверка AN-09: понедельник, после ночных агрегатов и оттока.
    ...(opts.reconcile
      ? [{ name: 'analytics_reconcile' as const, pattern: '0 5 * * 1', tz: reportTz }]
      : []),
  ];
}

/** Обработчики фоновых задач (AN-02, AN-03, BE-10, BE-15). Все идемпотентны. */
export class JobRunner {
  constructor(
    private readonly pool: Pool,
    private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly leaderboard: LeaderboardService,
    private readonly metrics: Metrics,
    private readonly logger: Logger,
    private readonly analytics?: AnalyticsService,
  ) {}

  async run(
    name: JobName,
    data: Record<string, unknown> = {},
    now = new Date(),
  ): Promise<Record<string, unknown>> {
    const timer = this.metrics.jobDuration.startTimer({ job: name });
    try {
      const result = await this.dispatch(name, data, now);
      this.metrics.jobRuns.inc({ job: name, result: 'ok' });
      this.logger.info({ job: name, result }, 'job done');
      return result;
    } catch (error) {
      this.metrics.jobRuns.inc({ job: name, result: 'error' });
      this.logger.error({ job: name, err: error }, 'job failed');
      throw error;
    } finally {
      timer();
    }
  }

  private async dispatch(
    name: JobName,
    data: Record<string, unknown>,
    now: Date,
  ): Promise<Record<string, unknown>> {
    switch (name) {
      case 'aggregate_hourly': {
        // Текущий и предыдущий час (AN-02).
        const rows = await aggregateHourly(this.pool, new Date(now.getTime() - 3600_000), now);
        const closed = await closeIdleSessions(this.pool, now);
        await markJobSuccess(this.pool, 'aggregate_hourly', now, { rows, closed });
        return { rows, closed };
      }
      case 'aggregate_nightly': {
        // Прошедшие сутки в поясе отчёта целиком, с запасом в сутки на поздние события клиента.
        const tz = (await this.settings.get()).report_timezone;
        const yesterday = addDays(localDate(now, tz), -1);
        const from = startOfLocalDay(addDays(yesterday, -1), tz);
        const rows = await aggregateHourly(this.pool, from, now);
        const closed = await closeIdleSessions(this.pool, now);
        await markJobSuccess(this.pool, 'aggregate_hourly', now, { rows, closed });
        await markJobSuccess(this.pool, 'aggregate_nightly', now, {
          from: from.toISOString(),
          rows,
        });
        return { rows, closed };
      }
      case 'churn_nightly':
      case 'churn_recompute': {
        const s = await this.settings.load(this.db);
        // Переходы датируются только полностью прошедшими днями.
        const today = addDays(localDate(now, s.report_timezone), -1);
        const result = await syncLifecycle(this.pool, {
          thresholdDays: s.churn_threshold_days,
          timezone: s.report_timezone,
          today,
          singleTransaction: name === 'churn_recompute',
        });
        await markJobSuccess(this.pool, name, now, {
          ...result,
          threshold: s.churn_threshold_days,
        });
        return { ...result };
      }
      case 'leaderboard_top': {
        for (const period of PERIODS) await this.leaderboard.rebuildTop(period, now);
        return {};
      }
      case 'leaderboard_snapshot': {
        const period = data.period === 'month' ? 'month' : 'week';
        // Задача стартует в 00:01 по Москве: закрытый период — тот, что шёл минуту назад.
        const closedAt = new Date(now.getTime() - 5 * 60_000);
        const rows = await this.leaderboard.snapshot(period, closedAt);
        await markJobSuccess(this.pool, `leaderboard_snapshot_${period}`, now, { rows });
        return { period, rows };
      }
      case 'leaderboard_reconcile': {
        const mismatches = await this.leaderboard.reconcile(now);
        if (mismatches > 0) this.logger.warn({ mismatches }, 'leaderboard mismatches fixed');
        await markJobSuccess(this.pool, name, now, { mismatches });
        return { mismatches };
      }
      case 'events_partitions': {
        const result = await ensureEventPartitions(this.pool, now);
        if (result.skipped.length > 0) this.logger.warn(result, 'events partitions skipped');
        return result;
      }
      case 'expire_attempts': {
        return { expired: await expireAttempts(this.pool, now) };
      }
      case 'analytics_reconcile': {
        if (!this.analytics) throw new Error('analytics_reconcile: AnalyticsService не передан');
        const s = await this.settings.get();
        // По умолчанию — 28 дней, закончившихся позавчера: поздние клиентские события (до 24 ч)
        // и ночные агрегаты уже учтены.
        const to =
          typeof data.to === 'string' ? data.to : addDays(localDate(now, s.report_timezone), -2);
        const from = typeof data.from === 'string' ? data.from : addDays(to, -27);
        const results = await reconcile(this.pool, this.analytics, {
          from,
          to,
          timezone: s.report_timezone,
          churnThresholdDays: s.churn_threshold_days,
          now,
        });
        const failed = results.filter((r) => r.status === 'failed');
        for (const r of failed.slice(0, RECONCILE_SAMPLE)) {
          this.logger.warn(r, 'analytics reconciliation mismatch');
        }
        const summary = { from, to, checks: results.length, failed: failed.length };
        await markJobSuccess(this.pool, name, now, {
          ...summary,
          sample: failed.slice(0, RECONCILE_SAMPLE),
        });
        return summary;
      }
    }
  }
}
